"""An eight-site synthetic control for OpenDGM 0.5.2. No patient data."""
import argparse
from importlib.metadata import version

import numpy as np
from opendgm.algorithm import CycleSearch, DirectedGraphMapping
from opendgm.topo import Complex


def run(delay_ms):
    # Regular octagon with 10 mm between adjacent sites and 18.48 mm to the next.
    angle = np.arange(8) * np.pi / 4
    radius = 10 / (2 * np.sin(np.pi / 8))
    xyz = radius * np.column_stack((np.cos(angle), np.sin(angle), np.zeros(8)))
    period_ms = 160
    times = np.arange(8, dtype=float) * 20
    times[3] += delay_ms
    phases = 2 * np.pi * times / period_ms - np.pi

    # Give the library phases in radians. The 12 mm cutoff excludes diagonals.
    mesh = Complex.from_sampled_points(xyz, phases, r=0, max_edge_length=12)
    mesh.run(DirectedGraphMapping(period=period_ms, cv_min=0.2, cv_max=2.0))
    mesh.run(CycleSearch())

    # Sampling can reorder nodes. Restore the original IDs from the coordinates.
    sampled = mesh.dataset["points"].values
    ids = np.linalg.norm(sampled[:, None] - xyz, axis=2).argmin(axis=1)
    assert np.allclose(xyz[ids], sampled) and np.unique(ids).size == 8
    graph = mesh.subcomplex("dgraph")
    # Query the signed incidence in the same direction used by CycleSearch.
    adjacency = Complex.to_directed_csgraph(graph.incidence[0].T)
    src, dst = adjacency.nonzero()
    edges = sorted(zip(ids[src].tolist(), ids[dst].tolist()))
    lengths = mesh.subcomplex("dcycles").data[0]["component_size"].tolist()
    print(f"delay={delay_ms} ms | edges={len(edges)} | cycle lengths={lengths}")
    print("  " + "  ".join(f"{a}->{b}" for a, b in edges))
    return edges, lengths


def compare(delays):
    """Compare the browser's nominal delays with the library's measured graph."""
    ring = [(i, (i + 1) % 8) for i in range(8)]
    broken = [edge for edge in ring if edge != (3, 4)]
    rows = []
    for delay in delays:
        edges, lengths = run(delay)
        # In this example only the 3 -> 4 edge can exceed the cutoff.
        ratio = 10 / (20 - delay)
        direct = int(0.2 <= ratio <= 2.0)
        observed = int((3, 4) in edges)
        if edges != (ring if observed else broken) or lengths != ([8] if observed else []):
            raise ValueError(f"Unexpected graph at {delay} ms: {edges}, {lengths}")
        rows.append((delay, ratio, direct, len(lengths)))
    print("delay_ms   nominal_mm/ms   nominal_cycles   OpenDGM_cycles")
    for delay, ratio, direct, measured in rows:
        print(f"{delay:8d}   {ratio:13.6f}   {direct:14d}   {measured:14d}")
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sweep", action="store_true",
                        help="Compare all 17 delays in the interactive ring experiment.")
    args = parser.parse_args()
    print("OpenDGM", version("opendgm"))
    results = compare(range(17) if args.sweep else (0, 16))
    assert results[0][3] == 1 and results[-1][3] == 0
