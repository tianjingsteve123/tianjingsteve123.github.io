"""Read a trusted, completed Nsight export offline. Write one JSON report to stdout.

  python3 trace_read.py run.sqlite --device 0 --kernel 'gemm|matmul'
  python3 trace_read.py run.sqlite --window-ns 10000 20000 --context 2
  ncu --import run.ncu-rep --page raw --csv --print-units base > counters.csv
  python3 trace_read.py counters.csv

SQLite: use nsys export --type=sqlite. Select one GPU, process and CUDA context.
The time window includes START and excludes STOP. The compute filter matches
short names. NCCL is classified separately by name. Overlap measures wall time
shared by the selected kernels. It cannot tell how long a kernel stalled.

CSV: collect dram__bytes_read.sum, dram__bytes_write.sum and gpu__time_duration.sum.
Use a decimal point and optional quoted thousands groups such as "1,024".
Rates are per kernel in decimal GB/s. Profiling replay can affect timing.
"""
import argparse
from contextlib import closing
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
    """Merge concurrent streams before counting each nanosecond once."""
    compute, comm = union(compute), union(comm)

    def total(events):
        return sum(end - start for start, end in events)

    nccl, work = total(comm), total(compute)
    shared = nccl + work - total(union(compute + comm))
    return {"compute_ns": work, "nccl_ns": nccl, "intersection_ns": shared,
            "nccl_outside_compute_ns": nccl - shared,
            "fraction_of_nccl": shared / nccl if nccl else None,
            "fraction_of_compute": shared / work if work else None}


def systems(path, dev, pattern, window=None, *, global_pid=None, context_id=None):
    if window is not None and (len(window) != 2 or window[0] >= window[1]):
        raise ValueError("--window-ns requires START < STOP")
    matcher = re.compile(pattern, re.I)
    uri = path.resolve().as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        devices = db.execute("SELECT name FROM TARGET_INFO_GPU WHERE id=?", (dev,)).fetchall()
        if len(devices) != 1:
            raise ValueError(f"Expected one GPU matching --device {dev}")
        # An unresolved name would silently drop a kernel with an inner join.
        rows = db.execute("""
            SELECT k.globalPid,k.contextId,k.start,k.end,k.streamId,s.value
            FROM CUPTI_ACTIVITY_KIND_KERNEL k LEFT JOIN StringIds s ON s.id=k.shortName
            WHERE k.deviceId=? AND (? IS NULL OR k.globalPid=?)
                  AND (? IS NULL OR k.contextId=?)
            ORDER BY k.start,k.end,k.streamId""",
            (dev, global_pid, global_pid, context_id, context_id))
        work, comm, kernels, contexts = [], [], [], set()
        for pid, context, start, end, stream, name in rows:
            if not isinstance(start, int) or not isinstance(end, int) or end <= start:
                raise ValueError("Expected kernel timestamps in integer ns with start < end")
            if window is not None:
                start, end = max(start, window[0]), min(end, window[1])
                if start >= end:
                    continue
            if not isinstance(name, str) or not name.strip():
                raise ValueError(f"Missing kernel short name at {start} ns. Check StringIds")
            is_nccl = "nccl" in name.lower()
            if not is_nccl and not matcher.search(name):
                continue
            if pid is None or context is None:
                raise ValueError("Missing globalPid or contextId in selected kernels")
            contexts.add((pid, context))
            if len(contexts) > 1:
                raise ValueError("Multiple processes or contexts. Select --global-pid and --context")
            (comm if is_nccl else work).append((start, end))
            if len(kernels) < 32:
                kernels.append([start, end, stream, "NCCL" if is_nccl else "work"])
        if not work:
            raise ValueError("No compute kernels matched. Check device, filters and time window")
        report = {"kind": "systems", "device": devices[0][0], "device_id": dev,
                  "span_ns": window, "work_count": len(work), "nccl_count": len(comm),
                  "first_intervals_ns": kernels, **coverage(work, comm)}
        if global_pid is not None:
            report["global_pid"] = global_pid
        if context_id is not None:
            report["context_id"] = context_id
        return report


def _counter(value, field, line):
    value = value.strip()
    if re.fullmatch(r"[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?", value):
        value = value.replace(",", "")
    try:
        number = float(value)
    except ValueError:
        raise ValueError(f"CSV line {line}: expected a number in {field}") from None
    if not math.isfinite(number) or number < 0:
        raise ValueError(f"CSV line {line}: expected finite nonnegative {field}")
    return number


def counters(path):
    """NCU --page raw --csv --print-units base. One row represents one kernel."""
    fields = ("dram__bytes_read.sum", "dram__bytes_write.sum", "gpu__time_duration.sum")
    with path.open(encoding="utf-8-sig", newline="") as fp:
        rows = csv.DictReader(fp, strict=True)
        columns = rows.fieldnames or []
        if len(columns) != len(set(columns)):
            raise ValueError("Duplicate CSV columns")
        missing = [k for k in ("ID", "Kernel Name", *fields) if k not in columns]
        if missing:
            raise ValueError("Missing CSV columns: " + ", ".join(missing))
        units = next(rows, {})
        if not all(units.get(k) in ("byte", "bytes") for k in fields[:2]) or units.get(fields[2]) not in ("nsecond", "ns"):
            raise ValueError("Expected byte, byte and nsecond units. Export with --print-units base")
        results = []
        for row in rows:
            if None in row or None in row.values():
                raise ValueError(f"CSV line {rows.line_num}: wrong number of fields")
            if not row["ID"].strip() or not row["Kernel Name"].strip():
                raise ValueError(f"CSV line {rows.line_num}: missing ID or Kernel Name")
            read, written, ns = (_counter(row[k], k, rows.line_num) for k in fields)
            if not ns:
                raise ValueError(f"CSV line {rows.line_num}: duration must be positive")
            rate = (read + written) / ns
            if not math.isfinite(rate):
                raise ValueError(f"CSV line {rows.line_num}: nonfinite DRAM rate")
            results.append({"id": row["ID"], "kernel": row["Kernel Name"][:100],
                            "read_B": read, "write_B": written, "duration_ns": ns,
                            "dram_GBps": rate})
        if not results:
            raise ValueError("No measured rows")
        return {"kind": "compute", "kernels": results}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for part in iter(lambda: f.read(1048576), b""):
            h.update(part)
    return h.hexdigest()


def main():
    cli = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument("source", type=Path, help="NCU .csv or Nsight Systems SQLite file")
    cli.add_argument("--device", type=int, help="SQLite GPU ID (default 0)")
    cli.add_argument("--kernel", help="SQLite compute regex (default gemm|matmul|attention|fmha)")
    cli.add_argument("--window-ns", type=int, nargs=2, metavar=("START", "STOP"),
                     help="Absolute SQLite timestamps in ns")
    cli.add_argument("--global-pid", type=int, help="SQLite globalPid value, as stored by Nsight")
    cli.add_argument("--context", type=int, help="SQLite CUDA contextId")
    args = cli.parse_args()
    try:
        if args.source.suffix.lower() == ".csv":
            if any(v is not None for k, v in vars(args).items() if k != "source"):
                cli.error("SQLite filters cannot be applied to an NCU CSV")
            report = counters(args.source)
        else:
            pattern = args.kernel if args.kernel is not None else "gemm|matmul|attention|fmha"
            report = systems(args.source, args.device or 0, pattern, args.window_ns,
                             global_pid=args.global_pid, context_id=args.context)
            report["compute_filter"] = pattern
        report["export_sha256"] = digest(args.source)
        print(json.dumps(report, indent=2, allow_nan=False))
    except OSError as exc:
        cli.error(exc.strerror or "Cannot read export")
    except re.error as exc:
        cli.error(f"Invalid --kernel expression: {exc}")
    except sqlite3.Error as exc:
        cli.error(f"Cannot read Nsight Systems SQLite export: {exc}")
    except (csv.Error, ValueError, OverflowError) as exc:
        cli.error(str(exc))


if __name__ == "__main__":
    main()
