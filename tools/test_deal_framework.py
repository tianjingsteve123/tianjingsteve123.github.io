"""Check evidence links and safe rendering for the durable public framework."""
from copy import deepcopy
from html import escape
import json
from pathlib import Path
import unittest

import deal_framework

DATA = Path(__file__).resolve().parents[1] / "editorial/digital-biology"


class DealFrameworkTests(unittest.TestCase):
    def setUp(self):
        self.framework = json.loads((DATA / "deal-analysis-framework.json").read_text())
        self.catalog = json.loads((DATA / "deal-sources.json").read_text())

    def test_unknown_case_evidence_cannot_publish(self):
        self.framework["comparables"]["rows"][0]["references"] = ["missing-source"]
        with self.assertRaisesRegex(ValueError, "known reference"):
            deal_framework.render(self.framework, self.catalog)

    def test_monitoring_set_requires_distinct_public_sources(self):
        repeated = deepcopy(self.catalog)
        repeated["peers"][1]["id"] = repeated["peers"][0]["id"]
        with self.assertRaisesRegex(ValueError, "distinct identity"):
            deal_framework.validate(self.framework, repeated)
        self.catalog["peers"][0]["url"] = "javascript:alert(1)"
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            deal_framework.validate(self.framework, self.catalog)

    def test_narrative_is_escaped_and_evidence_is_visible_without_script(self):
        self.framework["steps"][0]["analysis"] = '<script>alert("x")</script>'
        html = deal_framework.render(self.framework, self.catalog)
        self.assertIn("&lt;script&gt;", html)
        self.assertNotIn("<script>", html)
        for row in self.framework["comparables"]["rows"]:
            self.assertIn(escape(row["deal"]), html)
        for source in self.framework["references"]:
            self.assertIn(source["url"], html)
        self.assertIn('href="/digital-biology/deals/"', html)


if __name__ == "__main__":
    unittest.main()
