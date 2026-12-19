"""An eight-site synthetic control for OpenDGM 0.5.2. No patient data."""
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


if __name__ == "__main__":
    print("OpenDGM", version("opendgm"))
    ring = [(i, (i + 1) % 8) for i in range(8)]
    complete = run(0)
    delayed = run(16)
    assert complete == (ring, [8])
    assert delayed == ([edge for edge in ring if edge != (3, 4)], [])
