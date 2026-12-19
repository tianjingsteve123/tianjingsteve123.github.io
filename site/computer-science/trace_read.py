"""Offline, standard-library reader for an Nsight Systems SQLite export or NCU raw CSV.

One device, process and context at a time. Temporal overlap is not a stall estimate.
Only use trusted local exports. No hostnames, paths or kernel arguments are emitted.
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3


def union(intervals):
    result = []
    for left, right in sorted(intervals):
        if right <= left:
            raise ValueError("Nonpositive kernel duration")
        if result and left <= result[-1][1]:
            result[-1][1] = max(right, result[-1][1])
        else:
            result.append([left, right])
    return result


def coverage(compute, comm):
    """Use unions, since two concurrent streams do not create extra wall time."""
    compute, comm = union(compute), union(comm)
    def total(events):
        return sum(end-start for start, end in events)
    nccl, work = total(comm), total(compute)
    shared = nccl + work - total(union(compute + comm))
    return {"compute_ns": work, "nccl_ns": nccl, "intersection_ns": shared,
            "nccl_outside_compute_ns": nccl-shared,
            "fraction_of_nccl": shared/nccl if nccl else None,
            "fraction_of_compute": shared/work if work else None}


def systems(path, dev, pattern, window=None):
    matcher = re.compile(pattern, re.I)
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro&immutable=1", uri=True) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        devices = db.execute("SELECT name FROM TARGET_INFO_GPU WHERE id=?", (dev,)).fetchall()
        if len(devices) != 1:
            raise ValueError("Select a single device")
        rows = db.execute("""
            SELECT k.globalPid,k.contextId,k.start,k.end,k.streamId,s.value
            FROM CUPTI_ACTIVITY_KIND_KERNEL k JOIN StringIds s ON s.id=k.shortName
            WHERE k.deviceId=? ORDER BY k.start,k.end""", (dev,))
        work, comm, kernels, contexts = [], [], [], set()
        for pid, context, start, end, stream, name in rows:
            if window:
                start, end = max(start, window[0]), min(end, window[1])
                if start >= end:
                    continue
            is_nccl = "nccl" in name.lower()
            if not is_nccl and not matcher.search(name):
                continue
            contexts.add((pid, context))
            (comm if is_nccl else work).append((start, end))
            if len(kernels) < 32:
                kernels.append([start, end, stream, "NCCL" if is_nccl else "work"])
        if len(contexts) != 1 or not work:
            raise ValueError("Expected selected compute kernels from one process and context")
        return {"kind": "systems", "device": devices[0][0], "device_id": dev,
                "span_ns": window, "work_count": len(work), "nccl_count": len(comm),
                "first_intervals_ns": kernels, **coverage(work, comm)}


def counters(path):
    """NCU --page raw --csv --print-units base. One row is one kernel, never a run."""
    fields = ("dram__bytes_read.sum", "dram__bytes_write.sum", "gpu__time_duration.sum")
    with path.open(encoding="utf-8-sig", newline="") as fp:
        rows = csv.DictReader(fp)
        if not rows.fieldnames or len(rows.fieldnames) != len(set(rows.fieldnames)):
            raise ValueError("Invalid or duplicate columns")
        units = next(rows, {})
        if not all(units.get(k) in ("byte", "bytes") for k in fields[:2]) or units.get(fields[2]) not in ("nsecond", "ns"):
            raise ValueError("Require byte, byte and nsecond units in the raw header")
        results = []
        for row in rows:
            values = [float(row[k]) for k in fields]
            read, written, ns = values
            if not all(math.isfinite(x) and x >= 0 for x in values) or not ns:
                raise ValueError("Invalid counter")
            if not row.get("Kernel Name") or not row.get("ID") or not math.isfinite((read+written)/ns):
                raise ValueError("Missing kernel identity or invalid rate")
            results.append({"id":row["ID"], "kernel":row["Kernel Name"][:100],
                            "read_B":read, "write_B":written, "duration_ns":ns,
                            "dram_GBps":(read+written)/ns})
        if not results:
            raise ValueError("No measured rows")
        return {"kind":"compute", "kernels":results}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for part in iter(lambda:f.read(1048576), b""):
            h.update(part)
    return h.hexdigest()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--device", type=int, default=0)
    cli.add_argument("--kernel", default="gemm|matmul|attention|fmha",
                     help="Compute kernel name regex for SQLite; NCCL is detected separately")
    cli.add_argument("--window-ns", type=int, nargs=2, help="Absolute SQLite start and stop timestamps")
    args = cli.parse_args()
    if args.source.suffix == ".csv":
        report = counters(args.source)
    else:
        report = systems(args.source, args.device, args.kernel, args.window_ns)
        report["compute_filter"] = args.kernel
    report["export_sha256"] = digest(args.source)
    print(json.dumps(report, indent=2, allow_nan=False))
