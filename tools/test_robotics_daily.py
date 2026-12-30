"""Validate Robotics Daily independently of the other publications."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_computer_science import check, community_issue


class RoboticsDailyTests(unittest.TestCase):
    def setUp(self):
        self.story = dict(id="cube-lift", title="Does the cube stay up?", status="Example",
                          body="One arm drops the cube.", implication="Score the final position.",
                          refs=[["LeRobot", "https://huggingface.co/docs/lerobot/hilserl"]])
        self.group = dict(project="Robot RL", articles=[self.story])
        self.issue = dict(date="2026-12-30", cutoff="2026-12-30 11:30",
                          lead="A test of the reward.", communities=[self.group])

    def test_independent_index_and_optional_source_date(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "robotics").mkdir()
            (root / "robotics-issues.json").write_text(json.dumps([self.issue["date"]]))
            (root / "robotics/2026-12-30.json").write_text(json.dumps(self.issue))
            self.assertEqual(check(root, robotics=True), 1)
            (root / "robotics/2026-12-31.json").write_text("{}")
            with self.assertRaisesRegex(ValueError, "files differ"):
                check(root, robotics=True)

    def test_topics_and_ids(self):
        for topic in ("Fine-tuning", "Robot RL", "Lab automation"):
            self.group["project"] = topic
            community_issue(self.issue, robotics=True)
        self.group["project"] = "PyTorch"
        with self.assertRaisesRegex(ValueError, "Unknown or repeated"):
            community_issue(self.issue, robotics=True)
        self.group["project"] = "Robot RL"
        self.issue["communities"].append(dict(project="Fine-tuning", articles=[self.story]))
        with self.assertRaisesRegex(ValueError, "repeated ID"):
            community_issue(self.issue, robotics=True)

    def test_empty_groups_missing_or_unsafe_sources_and_future_dates(self):
        self.group["articles"] = []
        with self.assertRaisesRegex(ValueError, "Omit"):
            community_issue(self.issue, robotics=True)
        for change in (dict(refs=[]), dict(refs=[["Link", "http://example.org"]]),
                       dict(sourceDate="2026-12-31")):
            self.group["articles"] = [dict(self.story, **change)]
            with self.subTest(change=change), self.assertRaises(ValueError):
                community_issue(self.issue, robotics=True)
