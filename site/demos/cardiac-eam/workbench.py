"""Rebuild the two 3D viewers' Pt1 data with Python 3.9+.

Run python3 workbench.py --export case.json from the unpacked examples.
Use the bundled checksums.txt and starter.py. No external dependencies.
Source: Orrù et al., ARGO v1.0.0 (https://doi.org/10.13026/8gh2-e660).
The data and adaptations are CC BY-NC-SA 4.0. Teaching and research only.
"""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import heapq
import json
import math
from pathlib import Path
from statistics import median
import struct
import starter


def setup():
    # Pt1 subset of https://physionet.org/files/argo/1.0.0/SHA256SUMS.txt
    manifest = Path(__file__).with_name("checksums.txt").read_bytes()
    digest = "3a164a92a359adf829d4333643cf2f0cb05cf2d59e042de96b83a9d03a039213"
    if sha256(manifest).hexdigest() != digest:
        raise ValueError("Unexpected ARGO manifest")
    for line in manifest.decode().splitlines():
        checksum, name = line.split()
        starter.SHA256[name] = checksum


def signal(pid, vertex):
    """Read only the validated Pt1 record layout. Use wfdb for other data."""
    key = f"P{pid}"
    header = starter.read(key + ".hea").decode().splitlines()
    assert header[0].split() == [key, "15", "1000", "2500"]
    fields = [h.split() for h in header[1:16]]
    assert fields[4][-1] == "II"
    samples = list(struct.iter_unpack("<15i", starter.read(key + ".dat")))
    assert len(samples) == 2500
    for h, channel in zip(fields, zip(*samples)):
        assert h[1] == "32" and h[2].endswith("(0)/mV")
        assert channel[0] == int(h[5]) and (sum(channel) - int(h[6])) % 65536 == 0

    def extract(channel):
        gain = float(fields[channel][2].split("(")[0])
        return [round(row[channel] / gain, 6) for row in samples[1900:2201]]

    ann = starter.read(key + ".annotation_consensus")
    assert ann[:4] == bytes.fromhex("00ec0000") and ann[8:10] == b"\x01\xfc"
    start = int.from_bytes(ann[4:6], "little")
    label = chr(ann[10])
    bounds = None
    if label == "A":
        assert len(ann) == 20 and ann[7] == 0x9c and ann[13] == 0xa0
        bounds = [start, start + (int.from_bytes(ann[12:14], "little") & 1023)]
        assert 0 <= start < bounds[1] < 2500
    else:
        assert label in ("P", "U") and len(ann) == 14 and start >= 2500
    trace = extract(0)
    return dict(pid=pid, vertex=vertex, label=label, bounds=bounds, trace=trace,
                channel=fields[0][-1], uni=extract(1), lead=extract(4),
                uniName=fields[1][-1], pp=round(max(trace) - min(trace), 3))


def mesh_paths(data):
    """Keep the shortest surface-edge path between distinct sites under 7 native units."""
    adj = defaultdict(dict)
    xyz = data["xyz"]
    sites = set(data["points"].values())
    lat = [row[1] for row in data["values"]]
    for a, b, c in data["faces"]:
        for u, v in ((a, b), (b, c), (c, a)):
            adj[u][v] = adj[v][u] = math.dist(xyz[u], xyz[v])
    edges, ties = [], 0
    for src in sorted(sites):
        settled = set()
        queue = [(0.0, src, [src])]
        while queue:
            d, u, path = heapq.heappop(queue)
            if u in settled:
                continue
            settled.add(u)
            if u in sites and u > src and lat[u] is not None and lat[src] is not None:
                delta = lat[u] - lat[src]
                if delta:
                    edges.append([d, abs(delta), path if delta > 0 else path[::-1]])
                else:
                    ties += 1
            for v, length in adj[u].items():
                if v not in settled and d + length < 7:
                    heapq.heappush(queue, (d + length, v, path + [v]))
    return edges, ties


def window_map(data, half_width=150):
    """Aggregate repeated bipolar voltages at each site before interpolation."""
    voltages = defaultdict(list)
    for s in data["signals"]:
        segment = s["trace"][150-half_width:151+half_width]
        voltages[s["vertex"]].append(max(segment) - min(segment))
    return {v: median(group) for v, group in voltages.items()}


def shift_test(data, offset):
    """Apply a synthetic positive X offset and find the nearest mesh vertex."""
    xyz = data["xyz"]
    changed = 0
    for v in sorted(set(data["points"].values())):
        x, y, z = xyz[v]
        shifted = (x + offset, y, z)
        best = min(range(len(xyz)), key=lambda k: math.dist(xyz[k], shifted))
        changed += best != v
    return changed


def build():
    setup()
    d = starter.build()
    d["signals"] = [signal(pid, v) for pid, v in sorted(d["points"].items())]
    d["edges"], d["ties"] = mesh_paths(d)
    print("Consensus", Counter(s["label"] for s in d["signals"]))
    print("Full window and short window, median mV at vertex 2737:",
          window_map(d)[2737], window_map(d, 40)[2737])
    print("Sites assigned to another vertex after +2 X units:", shift_test(d, 2))
    print("Pairs below 7, ties:", len(d["edges"]) + d["ties"], d["ties"])
    for lower in (0.08, 0.2, 0.5):
        kept = [path for dist, delta, path in d["edges"] if lower <= dist / delta <= 2]
        endpoints = {x for path in kept for x in (path[0], path[-1])}
        print("Lower bound, edges, connected sites:", lower, len(kept), len(endpoints))
        assert all(d["values"][p[0]][1] < d["values"][p[-1]][1] for p in kept)
    return d


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="Write a new compact JSON file")
    args = parser.parse_args()
    data = build()
    if args.export:
        with args.export.open("x", encoding="utf-8") as fp:
            json.dump(data, fp, allow_nan=False, separators=(",", ":"))
