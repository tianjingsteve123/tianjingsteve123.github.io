"""Check the public cardiac viewer download as an offline, standalone example."""
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

DEMO = Path(__file__).resolve().parents[1] / "site/demos/cardiac-eam"

# The example normally downloads missing data. Fail before any network access.
OFFLINE_TESTS = """
import sys
import unittest

def offline(event, args):
    if event.startswith("socket.") or event == "urllib.Request":
        raise AssertionError("Unexpected network access: " + event)

sys.addaudithook(offline)
sys.path.insert(0, ".")
result = unittest.main(module="test_workbench", exit=False, verbosity=2).result
sys.exit(not (result.wasSuccessful() and result.testsRun >= 4 and not result.skipped))
"""


class CardiacExamplesTest(unittest.TestCase):
    def test_published_download(self):
        sources = {p.name for p in DEMO.iterdir() if p.suffix in {".py", ".md", ".txt"}}
        # starter.py verifies the five tables. checksums.txt covers the 157 record triples.
        tables = {"AblationPoints.txt", "ConnectivityList.txt", "MESHcoloring.txt",
                  "POS_POINTS.txt", "XYZmesh.txt", "README-ARGO.txt"}
        records = {}
        for line in (DEMO / "checksums.txt").read_text(encoding="ascii").splitlines():
            digest, name = line.split()
            self.assertRegex(name, r"^P[0-9]+\.(dat|hea|annotation_consensus)$")
            self.assertNotIn(name, records)
            records[name] = digest
        self.assertEqual(len(records), 157 * 3)

        with ZipFile(DEMO / "examples.zip") as archive, TemporaryDirectory() as folder:
            expected = sources | {"Pt1/" + name for name in tables | records.keys()}
            self.assertCountEqual(archive.namelist(), expected)
            for name in sources:
                self.assertEqual(archive.read(name), (DEMO / name).read_bytes(), name)
            for name, digest in records.items():
                self.assertEqual(sha256(archive.read("Pt1/" + name)).hexdigest(), digest, name)

            # Execute only after the packaged source matches the published files.
            archive.extractall(folder)
            run = subprocess.run(
                [sys.executable, "-I", "-S", "-B", "-c", OFFLINE_TESTS],
                cwd=folder, capture_output=True, text=True, timeout=60,
            )
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
