"""Protect chronological context selection, source matching and archive retention."""
from copy import deepcopy
from pathlib import Path
import json
import tempfile
import unittest

import deal_context


def context(week, start, through, marker):
    items, highlights = {}, {}
    for topic in deal_context.TOPICS:
        ref = {"label": marker + " evidence", "url": f"https://issuer.example/{marker}-{topic}"}
        items[topic] = [{"date": through, "publisher": "Issuer", "title": marker + " " + topic,
                         "summary": marker + " full story", "references": [ref]}]
        highlights[topic] = {"title": marker + " lead " + topic, "summary": marker + " lead summary",
                             "takeaway": marker + " complete takeaway", "references": [ref]}
    return {"date": week, "coverage_from": start, "through": through, "summary": marker + " summary",
            "items": items, "highlights": highlights}


class ContextArchiveTests(unittest.TestCase):
    def setUp(self):
        self.older = context("2026-12-07", "2026-12-07", "2026-12-13", "EARLIER")
        self.newer = context("2026-12-14", "2026-12-13", "2026-12-18", "LATER")
        self.contexts = [self.newer, self.older]
        self.daily = [{"date": "2026-12-19", "cases": [{
            "id": "source-matched-deal", "event_date": "2026-12-18", "parties": "Matched company",
            "references": [["Issuer", "https://issuer.example/LATER-investment"]]}]}]

    def test_coverage_end_controls_selection_not_archive_week(self):
        rendered = deal_context.render(self.contexts, "2026-12-17", self.daily)
        self.assertIn("EARLIER full story", rendered)
        self.assertNotIn("LATER full story", rendered)
        self.assertNotIn("LATER complete takeaway", rendered)
        self.assertIn('/deals/context/2026-12-14/#pipeline', rendered)
        self.assertIn('datetime="2026-12-13"', rendered)
        self.assertIn('id="pipeline"', rendered)
        self.assertIn('id="investment"', rendered)

    def test_crosslinks_require_exact_source_and_available_daily_date(self):
        self.assertNotIn('source-matched-deal', deal_context.render(self.contexts, "2026-12-18", self.daily))
        rendered = deal_context.render(self.contexts, "2026-12-19", self.daily)
        self.assertIn('/deals/2026-12-19/#source-matched-deal', rendered)
        self.assertIn('not added to the daily transaction count', rendered)
        different_source = deepcopy(self.daily)
        different_source[0]["cases"][0]["references"][0][1] += "?different-record=1"
        self.assertNotIn('source-matched-deal', deal_context.render(self.contexts, "2026-12-19", different_source))

    def test_daily_snapshot_survives_later_updates_to_the_same_context_week(self):
        frozen = [deepcopy(self.newer)]
        self.newer["through"] = "2026-12-19"
        self.newer["summary"] = "LATER REVISION"
        self.newer["items"]["pipeline"][0]["summary"] = "LATER REVISED STORY"
        rendered = deal_context.render(self.contexts, "2026-12-18", self.daily, frozen)
        self.assertIn("LATER full story", rendered)
        self.assertNotIn("EARLIER full story", rendered)
        self.assertNotIn("LATER REVISION", rendered)
        self.assertNotIn("LATER REVISED STORY", rendered)
        self.assertNotIn("LATER full story", deal_context.render(self.contexts, "2026-12-18", self.daily, []))

    def test_snapshot_must_be_explicit_local_and_available_at_the_daily_cutoff(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / "revision-1.json").write_text(json.dumps(self.newer))
            issue = {"date": "2026-12-18", "context_snapshot": "revision-1"}
            self.assertEqual(deal_context.load_snapshot(issue, folder), [self.newer])
            issue["date"] = "2026-12-17"
            with self.assertRaisesRegex(ValueError, "future"):
                deal_context.load_snapshot(issue, folder)
            issue["context_snapshot"] = "../revision-1"
            with self.assertRaisesRegex(ValueError, "identifier"):
                deal_context.load_snapshot(issue, folder)
            issue["context_snapshot"] = None
            self.assertEqual(deal_context.load_snapshot(issue, folder), [])
            del issue["context_snapshot"]
            with self.assertRaisesRegex(ValueError, "explicit"):
                deal_context.load_snapshot(issue, folder)

    def test_standalone_archives_keep_all_original_text_and_references(self):
        original = deepcopy(self.contexts)
        pages = {}
        deal_context.publish(self.contexts, Path("site"),
                             lambda title, desc, canonical, body, **kwargs: body,
                             lambda path, body: pages.__setitem__(str(path), body), self.daily)
        self.assertEqual(len(pages), 2)
        for issue in self.contexts:
            rendered = pages[f'site/deals/context/{issue["date"]}/index.html']
            self.assertIn(issue["summary"], rendered)
            for topic in deal_context.TOPICS:
                lead = issue["highlights"][topic]
                for key in ("title", "summary", "takeaway"):
                    self.assertIn(lead[key], rendered)
                for story in issue["items"][topic]:
                    self.assertIn(story["title"], rendered)
                    self.assertIn(story["summary"], rendered)
                    self.assertIn(story["references"][0]["url"], rendered)
        self.assertNotIn("LATER full story", pages['site/deals/context/2026-12-07/index.html'])
        self.assertIn('source-matched-deal', pages['site/deals/context/2026-12-14/index.html'])
        self.assertEqual(self.contexts, original)

    def test_no_completed_context_does_not_leak_the_first_future_story(self):
        rendered = deal_context.render(self.contexts, "2026-12-06", self.daily)
        self.assertNotIn("EARLIER full story", rendered)
        self.assertNotIn("LATER full story", rendered)
        self.assertIn("No archived context coverage was complete", rendered)
        self.assertIn('/deals/context/2026-12-07/#investment', rendered)

    def test_public_text_is_escaped_and_unsafe_reference_schemes_rejected(self):
        self.newer["items"]["pipeline"][0]["summary"] = '<script>alert("unsafe")</script>'
        rendered = deal_context.render(self.contexts, "2026-12-19", self.daily)
        self.assertIn('&lt;script&gt;', rendered)
        self.assertNotIn('<script>', rendered)
        self.newer["items"]["pipeline"][0]["references"][0]["url"] = "javascript:alert(1)"
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            deal_context.render(self.contexts, "2026-12-19", self.daily)


if __name__ == "__main__":
    unittest.main()
