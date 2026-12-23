"""Test daily rollover without making network requests or writing to the checkout."""
from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from sync_workspace import PAGES, sync


class DailyLinks(unittest.TestCase):
    def write(self, path, data):
        path = self.root / path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data if isinstance(data, str) else json.dumps(data), encoding="utf-8")

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.day = date(2026, 12, 21)
        self.cover = '<span id="discovery-title">What counts?</span>'
        self.slots = '<p data-home-brief="computing"></p><p data-home-brief="biology"></p>'
        self.write("site/digital-biology/index.html",
                   '<h2 id="aidd-title">AI drug discovery</h2>\n<h3>What counts?</h3>')
        for page in PAGES:
            prefix = self.cover + self.slots if page == "index.html" else ""
            self.write("site/" + page, prefix + '<h1>Keep</h1><p data-daily-briefs>Old</p><p>Keep</p>')
        self.deal = dict(id="biology", title="A & B", references=[["Source", "https://example.org/a"]])
        self.publish_bio(self.day)
        self.cs = dict(id="systems", title="Time < 1 s", refs=[["Source", "https://example.org/b"]])
        self.publish_cs(self.day)

    def publish_bio(self, day):
        self.write(f"editorial/digital-biology/deals/{day}.json", dict(date=str(day), cases=[self.deal]))
        self.write(f"site/digital-biology/deals/{day}/index.html", '<article id="biology"></article>')

    def publish_cs(self, day, articles=None):
        self.write("site/computer-science/issues.json", sorted({str(day), str(self.day)}, reverse=True))
        groups = [dict(project="SGLang", articles=[]), dict(project="vLLM", articles=[self.cs] if articles is None else articles)]
        self.write(f"site/computer-science/daily/{day}.json", dict(date=str(day), communities=groups))

    def test_static_links_and_idempotence(self):
        text = sync(self.root)
        self.assertEqual(sync(self.root, check=True), text)
        self.assertEqual(text.count("<time "), 1)
        self.assertIn("Time &lt; 1 s", text)
        self.assertIn("A &amp; B", text)
        stamp = '<time datetime="2026-12-21">Dec&nbsp;21</time>'
        preview = (
            f'<p data-home-brief="computing"><span>Inference Daily · {stamp}</span>'
            '<a href="/computer-science/#daily/2026-12-21/systems" '
            'aria-label="Computer Science · Time &lt; 1 s">Time &lt; 1 s</a></p>'
            f'<p data-home-brief="biology"><span>Deals · {stamp}</span>'
            '<a href="/digital-biology/deals/2026-12-21/#biology" '
            'aria-label="Digital Biology · A &amp; B">A &amp; B</a></p>'
        )
        for page in PAGES:
            prefix = self.cover + preview if page == "index.html" else ""
            self.assertEqual((self.root / "site" / page).read_text(),
                             prefix + f'<h1>Keep</h1><p data-daily-briefs>{text}</p><p>Keep</p>')

    def test_missing_home_slot_does_not_overwrite_other_work(self):
        home = self.root / "site/index.html"
        original = home.read_text().replace(self.slots, "")
        home.write_text(original)
        with self.assertRaisesRegex(ValueError, "computing brief"):
            sync(self.root)
        self.assertEqual(home.read_text(), original)

    def test_cover_follows_the_published_title_only(self):
        self.write("site/digital-biology/index.html",
                   '<h2 id="aidd-title">AI drug discovery</h2><h3>Q &amp; A &lt;2027&gt;</h3>')
        sync(self.root)
        self.assertIn('>Q &amp; A &lt;2027&gt;</span>', (self.root / "site/index.html").read_text())
        sync(self.root, check=True)
        self.write("site/digital-biology/index.html", "<h3>Unrelated story</h3>")
        with self.assertRaisesRegex(ValueError, "Missing published"):
            sync(self.root)

    def test_separate_dates_roll_forward_and_rejoin(self):
        tomorrow = date(2026, 12, 22)
        self.publish_cs(tomorrow)
        text = sync(self.root)
        self.assertIn("daily/2026-12-22/systems", text)
        self.assertIn("deals/2026-12-21/#biology", text)
        self.assertEqual(text.count("<time "), 2)
        self.publish_bio(tomorrow)
        self.assertEqual(sync(self.root).count("<time "), 1)
        self.publish_cs(tomorrow, [])
        self.assertIn("daily/2026-12-21/systems", sync(self.root))

    def test_trending_uses_observation_date_and_published_issue_route(self):
        path = "site/computer-science/daily/2026-12-21.json"
        issue = json.loads((self.root / path).read_text())
        issue["communities"].append(dict(project="Hugging Face", articles=[self.cs],
                                         trending={"observedAt": "2026-12-22T01:26:50+08:00"}))
        self.write(path, issue)
        text = sync(self.root)
        self.assertIn("daily/2026-12-21/hugging-face", text)
        self.assertIn("Hugging Face Trending · Time &lt; 1 s", text)
        self.assertIn("Dec&nbsp;22", text)
        self.assertIn("Dec&nbsp;21", text)
        home = (self.root / "site/index.html").read_text()
        self.assertIn('<p data-home-brief="computing"><span>Inference Daily · <time datetime="2026-12-22">Dec&nbsp;22</time></span><a href="/computer-science/#daily/2026-12-21/hugging-face"', home)
        self.assertIn('<p data-home-brief="biology"><span>Deals · <time datetime="2026-12-21">Dec&nbsp;21</time></span><a href="/digital-biology/deals/2026-12-21/#biology"', home)

    def test_drafts_and_unindexed_issues_do_not_leak(self):
        self.write("editorial/digital-biology/deals/2026-12-22.json", {})
        self.write("site/computer-science/daily/2026-12-22.json", {})
        self.assertNotIn("12-22", sync(self.root))

    def test_missing_evidence_or_target_stops_render_before_writes(self):
        for key, value in [("references", []), ("id", "elsewhere")]:
            with self.subTest(key=key):
                self.deal[key] = value
                self.publish_bio(self.day)
                with self.assertRaises(ValueError):
                    sync(self.root)
                self.assertIn(">Old<", (self.root / "site/index.html").read_text())


if __name__ == "__main__":
    unittest.main()
