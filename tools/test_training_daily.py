"""Keep the two Computer Science publications independent."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_computer_science import ROOT, check, community_issue


class TrainingDailyTests(unittest.TestCase):
    def setUp(self):
        self.issue = json.loads((ROOT / "training/2026-12-26.json").read_text())

    def test_independent_project_lists(self):
        community_issue(self.issue, training=True)
        with self.assertRaisesRegex(ValueError, "Unknown or repeated"):
            community_issue(self.issue)
        self.issue["communities"][0]["project"] = "vLLM"
        with self.assertRaisesRegex(ValueError, "Unknown or repeated"):
            community_issue(self.issue, training=True)

    def test_sources_must_match_the_project(self):
        groups = self.issue["communities"]
        groups[0]["articles"][0]["refs"] = groups[1]["articles"][0]["refs"]
        with self.assertRaisesRegex(ValueError, "primary"):
            community_issue(self.issue, training=True)

    def test_rank_example_inputs(self):
        group = next(g for g in self.issue["communities"] if g["project"] == "PyTorch")
        for values in ([1, 2], [1, 2, 3, "4"], [1, 2, 3, -1]):
            group["articles"][0]["rankValues"] = values
            with self.assertRaisesRegex(ValueError, "rankValues"):
                community_issue(self.issue, training=True)

    def test_new_training_date_does_not_require_an_inference_issue(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "training").mkdir()
            dates = ["2026-12-27", "2026-12-26"]
            (root / "training-issues.json").write_text(json.dumps(dates))
            for stamp in dates:
                issue = deepcopy(self.issue)
                issue.update(date=stamp, cutoff=stamp+" 12:18")
                (root / f"training/{stamp}.json").write_text(json.dumps(issue))
            self.assertEqual(check(root, training=True), 2)
            (root / "training-issues.json").write_text(json.dumps(dates[:1]))
            with self.assertRaisesRegex(ValueError, "files differ"):
                check(root, training=True)
