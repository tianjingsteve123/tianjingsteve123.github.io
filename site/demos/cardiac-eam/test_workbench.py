"""Regression checks for the ARGO Pt1 educational workbench."""
from collections import Counter
import math
import unittest
import workbench


class WorkbenchTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = workbench.build()
        cls.by_pid = {s["pid"]: s for s in cls.d["signals"]}

    def test_signals(self):
        self.assertEqual(len(self.by_pid), 157)
        self.assertEqual(set(self.by_pid), set(self.d["points"]))
        self.assertEqual(len(set(self.d["points"].values())), 132)
        self.assertEqual(Counter(s["label"] for s in self.d["signals"]), {"P": 54, "A": 85, "U": 18})
        for s in self.d["signals"]:
            for field in ("trace", "uni", "lead"):
                self.assertEqual(len(s[field]), 301)
            self.assertEqual(s["label"] == "A", s["bounds"] is not None)
            self.assertEqual(s["vertex"], self.d["points"][s["pid"]])
        self.assertEqual(self.by_pid[1003]["bounds"], [2010, 2094])

    def test_shared_site_and_window(self):
        repeat = [s for s in self.d["signals"] if s["vertex"] == 2737]
        self.assertEqual([s["pp"] for s in repeat], [.540, .549, .561])
        full = workbench.window_map(self.d)
        self.assertAlmostEqual(full[2737], .549)
        self.assertAlmostEqual(full[213], 1.389)
        self.assertAlmostEqual(workbench.window_map(self.d, 40)[213], .453)

    def test_surface(self):
        self.assertEqual(sum(t is None for _, t in self.d["values"]), 617)
        self.assertEqual([sum(d is not None and d <= limit for d in self.d["distances"])
                          for limit in (0, 10, 40)], [132, 1859, 4268])
        self.assertEqual(workbench.shift_test(self.d, 0), 0)
        self.assertEqual(workbench.shift_test(self.d, 2), 86)

    def test_path_and_direction(self):
        edges = self.d["edges"]
        self.assertEqual((len(edges), self.d["ties"]), (306, 8))
        xyz = self.d["xyz"]
        mesh = {tuple(sorted((a, b))) for tri in self.d["faces"]
                for a, b in zip(tri, tri[1:] + tri[:1])}
        for dist, delta, path in edges:
            segments = list(zip(path, path[1:]))
            self.assertTrue(all(tuple(sorted(pair)) in mesh for pair in segments))
            self.assertAlmostEqual(dist, sum(math.dist(xyz[a], xyz[b]) for a, b in segments))
            self.assertLess(dist, 7)
            self.assertGreater(delta, 0)
            self.assertAlmostEqual(delta, self.d["values"][path[-1]][1] - self.d["values"][path[0]][1])
        for lower, counts in ((.08, (257, 105)), (.2, (197, 100)), (.5, (102, 84))):
            kept = [p for d, dt, p in edges if lower <= d / dt <= 2]
            self.assertEqual((len(kept), len({x for p in kept for x in (p[0], p[-1])})), counts)


if __name__ == "__main__":
    unittest.main()
