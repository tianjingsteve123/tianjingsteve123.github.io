"""Offline tests for the downloadable reader. Run python3 -m unittest tools.test_trace_read."""
from contextlib import closing
import hashlib
import importlib.util
import json
from pathlib import Path
import random
import sqlite3
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "site/computer-science/trace_read.py"
spec = importlib.util.spec_from_file_location("trace_read", SCRIPT)
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class IntervalTests(unittest.TestCase):
    def test_merge_adjacent_and_reject_nonpositive(self):
        self.assertEqual(reader.union([(8, 12), (4, 8), (5, 6), (20, 22)]),
                         [[4, 12], [20, 22]])
        for end in (4, 5):
            with self.assertRaises(ValueError):
                reader.union([(5, end)])

    def test_random_intervals_against_integer_time_sets(self):
        rng = random.Random(826)

        def sample():
            return [tuple(sorted(rng.sample(range(50), 2))) for _ in range(rng.randrange(12))]

        def occupied(intervals):
            return {t for start, stop in intervals for t in range(start, stop)}

        for _ in range(1000):
            a, b = sample(), sample()
            work, nccl = occupied(a), occupied(b)
            overlap = len(work & nccl)
            self.assertEqual(reader.coverage(a, b), {
                "compute_ns": len(work), "nccl_ns": len(nccl),
                "intersection_ns": overlap, "nccl_outside_compute_ns": len(nccl - work),
                "fraction_of_nccl": overlap / len(nccl) if nccl else None,
                "fraction_of_compute": overlap / len(work) if work else None,
            }, (a, b))


class ExportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "synthetic export.sqlite"

    def cli(self, *args):
        return subprocess.run([sys.executable, "-B", str(SCRIPT), str(self.path), *args],
                              capture_output=True, text=True, timeout=10)

    def expect_error(self, message, *args):
        result = self.cli(*args)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn(message, result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        self.assertEqual(result.stdout, "")


class SQLiteTests(ExportTests):
    def setUp(self):
        super().setUp()
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript("""
                CREATE TABLE TARGET_INFO_GPU (id INTEGER, name TEXT);
                INSERT INTO TARGET_INFO_GPU VALUES (0,'Test GPU'),(1,'Other GPU');
                CREATE TABLE StringIds (id INTEGER, value TEXT);
                INSERT INTO StringIds VALUES (1,'GEMM'),(2,'ncclAllReduce'),(3,'ignored');
                CREATE TABLE CUPTI_ACTIVITY_KIND_KERNEL (
                    deviceId INTEGER, globalPid INTEGER, contextId INTEGER,
                    start INTEGER, end INTEGER, streamId INTEGER, shortName INTEGER);
                INSERT INTO CUPTI_ACTIVITY_KIND_KERNEL VALUES
                    (0,101,7,0,10,1,1), (0,101,7,6,12,2,1), (0,101,7,8,18,3,2),
                    (0,101,7,13,16,4,2), (0,102,8,0,99,1,3), (1,103,9,1,3,4,1);
            """)

    def insert(self, row):
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("INSERT INTO CUPTI_ACTIVITY_KIND_KERNEL VALUES (?,?,?,?,?,?,?)", row)
            db.commit()

    def test_single_context_filter_clip_and_merge(self):
        report = reader.systems(self.path, 0, "gemm", [5, 15])
        self.assertEqual(report["first_intervals_ns"], [
            [5, 10, 1, "work"], [6, 12, 2, "work"], [8, 15, 3, "NCCL"], [13, 15, 4, "NCCL"]])
        for key, expected in {"compute_ns": 7, "nccl_ns": 7, "intersection_ns": 4,
                              "nccl_outside_compute_ns": 3, "fraction_of_nccl": 4 / 7}.items():
            self.assertEqual(report[key], expected)
        self.assertEqual(reader.systems(self.path, 0, "gemm", [0, 8])["nccl_count"], 0)

    def test_process_and_context_are_both_required_to_disambiguate(self):
        self.insert((0, 101, 8, 0, 10, 1, 1))
        self.insert((0, 102, 7, 1, 9, 2, 2))
        for selection in ({}, {"global_pid": 101}, {"context_id": 7}):
            with self.assertRaisesRegex(ValueError, "Multiple processes or contexts"):
                reader.systems(self.path, 0, "gemm", **selection)
        result = self.cli("--global-pid", "101", "--context", "7")
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual((report["global_pid"], report["context_id"], report["compute_ns"]), (101, 7, 12))

    def test_old_cli_no_nccl_and_hash(self):
        original = self.path.read_bytes()
        result = self.cli("--device", "1", "--kernel", "gemm", "--window-ns", "1", "3")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "kind": "systems", "device": "Other GPU", "device_id": 1,
            "span_ns": [1, 3], "work_count": 1, "nccl_count": 0,
            "first_intervals_ns": [[1, 3, 4, "work"]], "compute_ns": 2, "nccl_ns": 0,
            "intersection_ns": 0, "nccl_outside_compute_ns": 0, "fraction_of_nccl": None,
            "fraction_of_compute": 0, "compute_filter": "gemm",
            "export_sha256": hashlib.sha256(original).hexdigest(),
        })
        self.assertEqual(original, self.path.read_bytes())

    def test_selection_errors(self):
        self.expect_error("START < STOP", "--window-ns", "9", "9")
        self.expect_error("Invalid --kernel", "--kernel", "[")
        self.expect_error("No compute kernels", "--kernel", "absent")
        self.expect_error("--device 2", "--device", "2")

    def test_bad_export_is_not_created_or_overwritten(self):
        self.path.unlink()
        self.expect_error("SQLite export")
        self.assertFalse(self.path.exists())
        self.path.write_bytes(b"not a database")
        self.expect_error("SQLite export")

    def test_missing_name_cannot_disappear_from_a_join(self):
        self.insert((0, 101, 7, 1, 2, 3, 99))
        with self.assertRaisesRegex(ValueError, "StringIds"):
            reader.systems(self.path, 0, "gemm")

    def test_malformed_interval_cannot_disappear_during_clipping(self):
        self.insert((0, 101, 7, 7, 6, 3, 1))
        with self.assertRaisesRegex(ValueError, "start < end"):
            reader.systems(self.path, 0, "gemm", [0, 15])


class CounterTests(ExportTests):
    header = "ID,Kernel Name,dram__bytes_read.sum,dram__bytes_write.sum,gpu__time_duration.sum\n"
    units = ",,byte,bytes,nsecond\n"

    def setUp(self):
        super().setUp()
        self.path = self.path.with_suffix(".CSV")

    def test_cli_bom_quoted_names_and_thousands(self):
        self.path.write_text(self.header + self.units + '0,"a,b","1,024",512,3\n1,k,0,0,20\n',
                             encoding="utf-8-sig")
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["kernels"][0], {"id": "0", "kernel": "a,b", "read_B": 1024,
                                                "write_B": 512, "duration_ns": 3, "dram_GBps": 512})
        self.assertEqual(report["kernels"][1]["dram_GBps"], 0)
        self.expect_error("SQLite filters", "--device", "1")

    def test_header_and_units(self):
        for text, msg in [
            (self.header.replace("ID", "Kernel Name"), "Duplicate"),
            (self.header.replace("ID,", ""), "Missing CSV columns"),
            (self.header + ",,byte,byte,usecond\n", "print-units base"),
            (self.header + ",,Kbyte,byte,ns\n", "print-units base"),
            (self.header + self.units, "No measured rows"),
        ]:
            with self.subTest(text=text), self.assertRaisesRegex(ValueError, msg):
                self.path.write_text(text)
                reader.counters(self.path)

    def test_bad_rows_are_located(self):
        for row in ["1,x,1,2", "1,x,1,2,3,4", " ,x,0,1,2", "1, ,0,1,2",
                    "1,x,NaN,1,2", "1,x,-1,1,2", "1,x,0,inf,2", "1,x,0,1,0",
                    "1,x,0,1,", '1,x,"1,23",1,2', "1,x,1e308,1e308,1"]:
            with self.subTest(row=row), self.assertRaisesRegex(ValueError, "CSV line 4"):
                self.path.write_text(self.header + self.units + "0,good,1,2,3\n" + row)
                reader.counters(self.path)

    def test_cli_never_emits_a_partial_report(self):
        self.path.write_text(self.header + self.units + "0,good,1,2,3\n1,x,n/a,1,2\n")
        self.expect_error("CSV line 4: expected a number in dram__bytes_read.sum")


if __name__ == "__main__":
    unittest.main()
