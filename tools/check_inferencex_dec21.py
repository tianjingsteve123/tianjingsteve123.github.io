"""Recompute the Dec 21 DeepSeek-V4.1-Flash comparison from two InferenceX responses.

    python3 tools/check_inferencex_dec21.py 448799.json 450081.json
    python3 tools/check_inferencex_dec21.py --fetch
"""
import argparse
from contextlib import closing
import gzip
from http.client import HTTPException, HTTPSConnection
import json
import math
from pathlib import Path

API = "/api/v1/benchmarks?model=DeepSeek-V4.1-Flash&runId={}&exactRun=true"
# GitHub run ID and published benchmark record IDs by concurrent session count.
RUNS = (
    ("45218564620", {256: "448801", 512: "448802", 1024: "448799"}),
    ("50246232215", {256: "450084", 512: "450085", 1024: "450081", 1280: "450082"}),
)
CONFIG = dict(model="dsv41flash", framework="vllm", hardware="mi355x", physical_chips=8,
              precision="fp4", parallelism="DEP8", scenario="agentic-traces",
              spec_method="mtp", spec_algorithm="dspark", is_multinode=False,
              disagg=False, offload_mode="off", kv_offloading="none")
METRICS = (
    ("p90_ttft", "p90 TTFT (s)", 1),
    ("p90_itl", "p90 ITL (ms)", 1000),
    ("p90_e2el", "p90 E2E (s)", 1),
    ("output_tput_per_gpu", "Output (tok/s/GPU)", 1),
)


def fetch(run_id):
    with closing(HTTPSConnection("inferencex.semianalysis.com", timeout=20)) as client:
        client.request("GET", API.format(run_id), headers={"Accept-Encoding": "gzip"})
        response = client.getresponse()
        if response.status != 200:
            raise ValueError(f"{run_id} returned HTTP {response.status}")
        data = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            data = gzip.decompress(data)
    return data


def read_run(run_id, expected, path):
    rows = json.loads(path.read_bytes() if path else fetch(run_id))
    if not isinstance(rows, list):
        raise ValueError(f"{run_id} expected a JSON array")
    points = {}
    for row in rows:
        if str(row["github_run_id"]) != run_id:
            raise ValueError(f"Expected run {run_id}, got {row['github_run_id']}")
        if not all(row.get(k) == v for k, v in CONFIG.items()):
            continue
        n, m = row["conc"], row["metrics"]
        if n in points:
            raise ValueError(f"{run_id} duplicate DEP8 row at concurrency {n}")
        if str(row["id"]) != expected.get(n):
            raise ValueError(f"{run_id} unexpected record {row['id']} at concurrency {n}")
        for key, _, _ in METRICS:
            if not math.isfinite(m[key]) or m[key] <= 0:
                raise ValueError(f"{run_id} invalid {key} at concurrency {n}")
        if not math.isclose(m["p90_intvty"], 1 / m["p90_itl"], rel_tol=1e-6):
            raise ValueError(f"{run_id} check ITL units at concurrency {n}")
        if not math.isclose(m["output_tput_tps"] / row["physical_chips"], m["output_tput_per_gpu"], abs_tol=1e-5):
            raise ValueError(f"{run_id} inconsistent output per GPU at concurrency {n}")
        points[n] = m
    missing = expected.keys() - points.keys()
    if missing:
        raise ValueError(f"{run_id} missing DEP8 rows at concurrency {sorted(missing)}")
    return points


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("files", nargs="*", type=Path, help="Baseline and new JSON files, in that order")
    parser.add_argument("--fetch", action="store_true", help="Read both public InferenceX URLs")
    args = parser.parse_args()
    if len(args.files) != (0 if args.fetch else 2):
        parser.error("Supply two JSON files or --fetch")
    try:
        old, new = [read_run(*run, path) for run, path in zip(RUNS, args.files or [None, None])]
    except (OSError, HTTPException, EOFError, ValueError, KeyError, TypeError) as exc:
        parser.error(str(exc))
    print("DeepSeek-V4.1-Flash FP4 | AgentX | vLLM | 8 x MI355X | DEP8 | MTP | no offload")
    print(f"Baseline {RUNS[0][0]} -> new {RUNS[1][0]}. Matched concurrency only.")
    for n in sorted(old.keys() & new.keys()):
        print(f"\n{n} sessions ({RUNS[0][1][n]} -> {RUNS[1][1][n]})")
        for key, label, scale in METRICS:
            a, b = old[n][key] * scale, new[n][key] * scale
            print(f"  {label:18} {a:10.3f} -> {b:10.3f}   {b / a - 1:+.2%}")
    print("\nExcluded unmatched concurrency:", sorted(old.keys() ^ new.keys()))


if __name__ == "__main__":
    main()
