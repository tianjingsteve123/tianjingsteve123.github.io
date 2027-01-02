"""Test daily rollover without making network requests or writing to the checkout."""
from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from sync_workspace import PAGES, sync
from workspace_directory import COLLECTION
from technology_watch import render_metrics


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
        self.write("site/workspace-directory.css", "body{margin:0}")
        self.write("editorial/workspace-projects.html", "<div><h2>My GitHub projects</h2></div>")
        self.write(COLLECTION, {"title": "Research", "entries": []})
        self.write("editorial/workspace.json", {
            "title": "Workspace",
            "topics": [dict(id=key, title=title, links=[["Open", "/" + key + "/"]],
                            description="Study", eyebrow="Lab")
                       for key, title in [("cofold", "Models"), ("industry-research", "Research")]]
        })
        for page in PAGES:
            prefix = self.cover + self.slots if page == "index.html" else ""
            self.write("site/" + page, prefix + '<link href="/workspace-directory.css"><h1>Keep</h1>'
                       '<!-- workspace directory --><p>Old</p><!-- /workspace directory --><p>Keep</p>')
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
            rendered = (self.root / "site" / page).read_text()
            self.assertTrue(rendered.startswith(prefix + '<link href="/workspace-directory.css?v='))
            self.assertIn('<h1>Keep</h1><!-- workspace directory -->', rendered)
            self.assertTrue(rendered.endswith('<!-- /workspace directory --><p>Keep</p>'))
            self.assertEqual(rendered.count('data-workspace-topic='), 2)
            self.assertIn('<noscript><div><h3>My GitHub projects</h3></div></noscript>' if page == "index.html"
                          else '<div><h2>My GitHub projects</h2></div>', rendered)
            self.assertNotIn('data-daily-briefs', rendered)
            if page != "index.html":
                self.assertNotIn('<time ', rendered)

    def test_missing_directory_stops_both_writes(self):
        workspace = self.root / "site" / PAGES[1]
        workspace.write_text(workspace.read_text().replace('<!-- workspace directory -->', ''))
        with self.assertRaisesRegex(ValueError, "one workspace directory"):
            sync(self.root)
        self.assertIn(">Old<", (self.root / "site/index.html").read_text())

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

    def test_comparison_uses_separate_baselines_and_expires_with_the_story(self):
        home = self.root / "site/index.html"
        home.write_text(home.read_text() + "<!-- discovery chart --><!-- /discovery chart -->")
        lead = dict(title="A 2.00× gain", summary="A different workload gave 1.50×.",
                    homepage_ratios=dict(series=["Base", "New"], caption="New & improved",
                                         rows={"fixed": "Fixed", "moving": "Moving"}))
        metrics = [
            dict(id=key, title=ratio + " throughput", unit="samples/s", max_value=40, source_date="2026-12-23",
                 series=[dict(label="Base", value=base), dict(label="New", value=new)],
                 conditions=key, evidence="Reported", url="https://example.org/report")
            for key, ratio, base, new in [("fixed", "2.00×", 10, 20), ("moving", "1.50×", 20, 30)]
        ]
        path = "editorial/digital-biology/issues/2026-12-21.json"
        older = dict(metrics[0], id="earlier", source_date="2026-12-22")
        issue = dict(highlights={"aidd": lead}, technical_metrics=[older, *metrics])
        self.write(path, issue)
        published = ('<div data-lead-issue="2026-12-21"></div><a href="/digital-biology/daily/2026-12-23/" rel="bookmark">Day</a>'
                     '<h2 id="aidd-title">AI drug discovery</h2><h3>A 2.00× gain</h3>'
                     '<p>A different workload gave 1.50×.</p>' + render_metrics(metrics))
        self.write("site/digital-biology/index.html", published)
        sync(self.root)
        sync(self.root, check=True)
        self.assertIn('width="75.000"', home.read_text())
        self.assertIn("New &amp; improved", home.read_text())
        metrics[1]["series"][1]["value"] = 29
        self.write(path, issue)
        sync(self.root)
        self.assertNotIn('class="discovery-bars"', home.read_text())
        metrics[1]["series"][1]["value"] = 30
        self.write(path, issue)
        sync(self.root)
        self.assertIn('class="discovery-bars"', home.read_text())
        self.write("site/digital-biology/index.html", published.replace("A 2.00× gain", "New lead"))
        sync(self.root)
        self.assertIn(">New lead</span>", home.read_text())
        self.assertNotIn("1.50×", home.read_text())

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

    def test_chinese_preview_tracks_the_exact_story_then_yields_to_english(self):
        url = "/computer-science/#daily/2026-12-21/pr-123"
        self.cs.update(id="pr-123", title='新检查点 "A"')
        self.publish_cs(self.day)
        self.write("editorial/home-previews.json", {
            url: {"original": self.cs["title"], "english": "Checkpoint A & B"}
        })
        preview = sync(self.root)
        self.assertIn(f'href="{url}" hreflang="zh"', preview)
        self.assertIn('data-original-title="新检查点 &quot;A&quot;"', preview)
        self.assertIn(">Checkpoint A &amp; B (in Chinese)</a>", preview)
        self.cs.update(title="修订后的标题")
        self.publish_cs(self.day)
        self.assertIn(">vLLM · PR #123 (in Chinese)</a>", sync(self.root))
        self.cs.update(title="Updated report")
        self.publish_cs(self.day)
        preview = sync(self.root)
        self.assertIn(">Updated report</a>", preview)
        self.assertNotIn("in Chinese", preview)
        self.assertNotIn("data-original-title", preview)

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
