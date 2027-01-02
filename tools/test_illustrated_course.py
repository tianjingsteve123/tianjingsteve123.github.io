"""Guard publication against partial staging, stale figures and stale aliases."""
from copy import deepcopy
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import illustrated_course as course
import render_biology_weekly as weekly


class AtlasHomepageTests(unittest.TestCase):
    def test_home_link_names_include_both_responsive_labels(self):
        for section in ("weekly", "courses", "deals"):
            home = weekly.header(section).split('class="author"', 1)[1].split('</a>', 1)[0]
            name = home.split('aria-label="', 1)[1].split('"', 1)[0]
            self.assertIn("TZ", name)
            self.assertIn("Tianjing Zhang", name)

    def test_technology_opens_the_briefing_and_only_courses_shows_the_gallery(self):
        issues = [weekly.read(path) for path in sorted((weekly.DATA / "issues").glob("*.json"))]
        days = weekly.technology_days(issues)
        for page, title in (
            (weekly.render_daily(days, max(days), current=True), "Technology Daily"),
            (weekly.render_daily(days, min(days)), "Technology Daily"),
            (weekly.render_archive(issues[-1]), "Technology"),
        ):
            self.assertIn(f'<h1>{title}</h1>', page)
            self.assertNotIn('class="course-gallery"', page)
            self.assertNotIn(weekly.gallery_styles(), page)
            self.assertIn('href="/digital-biology/courses/"', page)
            self.assertIn('id="weekly"', page)
            if 'id="technology-evidence"' in page:
                self.assertLess(page.index('id="aidd"'), page.index('id="technology-evidence"'))
        listing = weekly.courses()
        self.assertIn('href="/digital-biology/course/">Open the lesson library', listing)
        self.assertNotIn('current.html', listing)
        self.assertLess(listing.index('class="course-gallery"'), listing.index('id="current-course"'))
        gallery = listing.split('<div class="course-trio">', 1)[1].split('</section>', 1)[0]
        cards = gallery.split('<article ')[1:]
        self.assertEqual(len(cards), 3)
        for slug, card in zip(('central-dogma', 'receptor-ligand', 'techbio-economics'), cards):
            url = f'/digital-biology/course/{slug}/'
            self.assertIn(f'data-figure="{slug}"', card)
            self.assertIn(f'<a class="btn" href="{url}">', card)
            if slug != 'central-dogma':
                self.assertIn(f'class="course-art" href="{url}#interactive-lab"', card)
            self.assertIn(f'class="secondary" href="{url}#', card)
            self.assertIn('class="course-title"', card)
        self.assertIn('#network/protein', gallery)
        self.assertIn(weekly.gallery_styles(), listing)
        self.assertIn('#structure/4-66', listing)
        self.assertIn('#benchmarks/openbench', listing)

    def test_comparison_links_show_the_correct_denominators(self):
        lead = {
            'title': '2.36× with a fixed restraint', 'summary': '1.37× with a moving restraint',
            'homepage_ratios': {'rows': {'cupotential-fixed': 'Fixed', 'cupotential-moving': 'Moving'},
                                'series': ['OpenMM', 'cuPotential']},
        }
        metrics = [
            {'id': ident, 'unit': 'ns/day', 'title': title,
             'series': [{'label': 'OpenMM', 'value': baseline}, {'label': 'cuPotential', 'value': measured}]}
            for ident, title, baseline, measured in (
                ('cupotential-fixed', '2.36×', 99.18, 233.98),
                ('cupotential-moving', '1.37×', 97.6, 133.5),
            )
        ]
        output = weekly.comparison(lead, metrics)
        self.assertIn('href="#tw-metric-cupotential-fixed"', output)
        self.assertIn('233.98 ÷ 99.18', output)
        self.assertIn('1.37×', output)
        self.assertEqual(weekly.comparison(lead, []), '')
        self.assertEqual(weekly.comparison({}, metrics), '')
        reversed_series = deepcopy(metrics)
        next(item for item in reversed_series if item['id'] == 'cupotential-fixed')['series'].reverse()
        self.assertEqual(weekly.comparison(lead, reversed_series), '')
        next(item for item in metrics if item['id'] == 'cupotential-moving')['unit'] = 'ms'
        self.assertEqual(weekly.comparison(lead, metrics), '')

    def test_current_research_routes_do_not_enter_dated_archives(self):
        issues = [weekly.read(path) for path in sorted((weekly.DATA / 'issues').glob('*.json'))]
        days = weekly.technology_days(issues)
        current = weekly.render_daily(days, max(days), current=True)
        self.assertIn('id="weekly"', current)
        self.assertIn('id="daily"', current)
        self.assertIn('href="#research-reading"', current)
        self.assertIn('id="research-reading"', current)
        self.assertIn('/digital-biology/deals/framework/#ai-lifecycle', current)
        self.assertIn('/digital-biology/course/receptor-ligand/#match-the-measurement', current)
        for archived in ([weekly.render_daily(days, day) for day in days]
                         + [weekly.render_archive(issue) for issue in issues]):
            self.assertNotIn('id="research-reading"', archived)
            self.assertNotIn('href="#research-reading"', archived)

    def test_chapter_covers_keep_the_existing_lesson_body_and_figure_counts(self):
        manifest = weekly.read(weekly.DATA / 'illustrated-course.json')
        for chapter in manifest['chapters']:
            slug = chapter['slug']
            published = (weekly.SITE / 'course' / slug / 'index.html').read_bytes()
            self.assertEqual(course.digest(published), chapter['public_sha256'])
            header, body = published.decode().split('</header>', 1)
            self.assertIn(course.chapter_image(slug), header)
            self.assertIn(course.gallery_styles(), header)
            self.assertEqual(body.count('class="course-section-figure"'), chapter['section_count'])
            self.assertIn('id="interactive-lab"', body)


class IllustratedCoursePublicationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        base = Path(self.temporary.name)
        self.repo = base / "repo"
        self.site = self.repo / "site/digital-biology"
        self.destination = self.site / "course"
        self.source = base / "source"
        self.export = base / "export"
        self.assets = self.source / "course/assets/research/section-figures"
        self.assets.mkdir(parents=True)
        (self.destination / "lessons").mkdir(parents=True)
        (self.export / "lessons").mkdir(parents=True)
        (self.repo / "editorial/digital-biology").mkdir(parents=True)
        self.patches = [patch.object(course, "ROOT", self.repo), patch.object(course, "SITE", self.site)]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)

        entries = []
        for index, (slug, filename, field, _, _) in enumerate(course.CHAPTERS):
            identity = "receptor-03" if index == 0 else "economics-01"
            fragment = (f'<figure class="course-section-figure" data-figure-id="{identity}">'
                        '<svg viewBox="0 0 320 200"><text x="10" y="20">'
                        f'{identity}</text></svg></figure>')
            data = fragment.encode("utf-8")
            (self.assets / (identity + ".html")).write_bytes(data)
            entries.append({"id": identity, "file": identity + ".html", "field": field,
                            "sha256": course.digest(data)})
            chapter = '<html><head></head><body><header>Course</header>' + fragment + '</body></html>'
            (self.source / "course" / filename).write_text(chapter)
            (self.destination / slug).mkdir()
            (self.destination / slug / "index.html").write_text("Previously staged chapter")
        (self.assets / "manifest.json").write_text(json.dumps({"figures": entries}))

        self.old_body = b"<!doctype html><html><body>Approved earlier lesson</body></html>"
        self.old = self.lesson("2026-12-18", self.old_body)
        (self.destination / self.old["href"]).write_bytes(self.old_body)
        (self.export / self.old["href"]).write_bytes(self.old_body)
        self.manifest = {"schema_version": "digital-bio-public-course.v1",
                         "current": self.old, "lessons": [self.old]}
        (self.destination / "current.json").write_text(json.dumps(self.manifest))
        (self.destination / "index.html").write_text("Previously staged catalog")
        (self.destination / "lessons/current.html").write_bytes(self.old_body)
        (self.export / "index.html").write_text("<html><body>Catalog</body></html>")
        self.write_export(self.manifest, self.old_body)

    def lesson(self, date, body):
        sha = course.digest(body)
        return {"date": date, "object_id": "test-object", "title": "Approved lesson",
                "approval_status": "approved", "content_sha256": sha,
                "href": f"lessons/{date}-{sha[:16]}.html"}

    def write_export(self, manifest, alias):
        (self.export / "current.json").write_text(json.dumps(manifest))
        (self.export / "lessons/current.html").write_bytes(alias)

    def snapshot(self):
        return {str(path.relative_to(self.repo)): path.read_bytes() if path.is_file() else None
                for path in self.repo.rglob("*")}

    def test_history_rejection_leaves_all_staged_artifacts_unchanged(self):
        changed = deepcopy(self.manifest)
        changed["lessons"][0]["title"] = "Rewritten historical title"
        self.write_export(changed, self.old_body)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "replace published course history"):
            course.sync(self.source, self.export)
        self.assertEqual(self.snapshot(), before)

    def test_chapters_only_preserves_catalog_and_every_approved_lesson(self):
        history_paths = [self.destination / 'current.json', self.destination / 'index.html',
                         *list((self.destination / 'lessons').glob('*'))]
        before = {path: path.read_bytes() for path in history_paths}
        report = course.sync(self.source, chapters_only=True)
        self.assertEqual(report['chapters'], 2)
        self.assertEqual({path: path.read_bytes() for path in history_paths}, before)
        for slug, *_ in course.CHAPTERS:
            html = (self.destination / slug / 'index.html').read_text()
            self.assertIn('class="public-research-bridge"', html)
            self.assertIn('/digital-biology/deals/framework/#valuation-evidence', html)

    def test_same_count_stale_figure_rejection_does_not_stage_first_chapter(self):
        filename = course.CHAPTERS[1][1]
        path = self.source / "course" / filename
        original = path.read_text()
        stale = original.replace('>economics-01</text>', '>outdated content</text>')
        self.assertNotEqual(stale, original)
        self.assertEqual(stale.count('class="course-section-figure"'), 1)
        path.write_text(stale)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "stale or missing figure"):
            course.sync(self.source, self.export)
        self.assertEqual(self.snapshot(), before)

    def test_new_approved_current_updates_alias_and_preserves_history(self):
        body = b"<!doctype html><html><body>Approved new lesson</body></html>"
        new = self.lesson("2026-12-19", body)
        (self.export / new["href"]).write_bytes(body)
        manifest = {"schema_version": "digital-bio-public-course.v1",
                    "current": new, "lessons": [new, self.old]}
        self.write_export(manifest, body)
        report = course.sync(self.source, self.export)
        self.assertEqual(report["lesson_history"], 2)
        self.assertEqual((self.destination / "lessons/current.html").read_bytes(), body)
        self.assertEqual((self.destination / new["href"]).read_bytes(), body)
        self.assertEqual((self.destination / self.old["href"]).read_bytes(), self.old_body)
        self.assertEqual(json.loads((self.destination / "current.json").read_text()), manifest)

    def test_stale_current_alias_rejects_candidate_without_writes(self):
        body = b"<!doctype html><html><body>Approved next lesson</body></html>"
        new = self.lesson("2026-12-19", body)
        (self.export / new["href"]).write_bytes(body)
        manifest = {"schema_version": "digital-bio-public-course.v1",
                    "current": new, "lessons": [new, self.old]}
        self.write_export(manifest, self.old_body)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "alias does not match"):
            course.sync(self.source, self.export)
        self.assertEqual(self.snapshot(), before)

    def test_existing_catalog_bookmark_contract_is_preserved(self):
        self.write_export(self.manifest, course.CATALOG_BOOKMARK)
        course.sync(self.source, self.export)
        self.assertEqual((self.destination / "lessons/current.html").read_bytes(), course.CATALOG_BOOKMARK)
        self.assertEqual((self.destination / self.old["href"]).read_bytes(), self.old_body)
        self.assertEqual(json.loads((self.destination / "current.json").read_text()), self.manifest)

    def test_malformed_or_foreign_bookmark_rejects_without_writes(self):
        aliases = (
            course.CATALOG_BOOKMARK.replace(b"../", b"https://foreign.invalid/"),
            course.CATALOG_BOOKMARK.replace(b'content="0;url=../"', b'content="broken"'),
            b"<html><body>Unapproved arbitrary alias</body></html>",
        )
        for alias in aliases:
            with self.subTest(alias=alias):
                self.write_export(self.manifest, alias)
                before = self.snapshot()
                with self.assertRaisesRegex(ValueError, "alias does not match"):
                    course.sync(self.source, self.export)
                self.assertEqual(self.snapshot(), before)


class AtlasPublicationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name)
        self.source = base / "source"
        (self.source / "course").mkdir(parents=True)
        self.site = base / "site/digital-biology"
        self.destination = self.site / "course"
        (self.destination / "lessons").mkdir(parents=True)
        # Deliberately not a valid daily manifest: an atlas-only update never reads it.
        (self.destination / "current.json").write_bytes(b"Existing daily pointer")
        (self.destination / "lessons/prior.html").write_bytes(b"Immutable approved lesson")
        (self.destination / "index.html").write_bytes(b"Existing course library")
        patcher = patch.object(course, "SITE", self.site)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.path = self.source / "course" / course.ATLAS_SOURCE
        self.target = self.destination / course.ATLAS_SLUG / "index.html"
        self.page = ('<!doctype html><html lang="en"><head><title>From DNA to drug action</title>'
                     f'<link rel="canonical" href="{course.ORIGIN}{course.BASE}{course.ATLAS_SLUG}/">'
                     '</head><body><script id="atlas-data" type="application/json">'
                     + json.dumps({"views": list(course.ATLAS_VIEWS)}) + '</script></body></html>\n')

    def files(self):
        return {str(path.relative_to(self.site)): path.read_bytes()
                for path in self.site.rglob("*") if path.is_file()}

    def test_atlas_only_cli_copies_exact_bytes_without_export_or_history_changes(self):
        self.path.write_text(self.page, encoding="utf-8")
        before = self.files()
        output = StringIO()
        with redirect_stdout(output), patch.object(course, "sync", side_effect=AssertionError("Full sync called")):
            course.main(["--course-root", str(self.source), "--atlas-only"])
        report = json.loads(output.getvalue())
        self.assertEqual(self.target.read_bytes(), self.path.read_bytes())
        self.assertEqual(report["sha256"], course.digest(self.path.read_bytes()))
        after = self.files()
        self.assertEqual(set(after) - set(before), {"course/central-dogma/index.html"})
        self.assertEqual({name: after[name] for name in before}, before)

    def test_invalid_public_contract_preserves_previously_staged_atlas(self):
        self.target.parent.mkdir()
        self.target.write_bytes(b"Previously reviewed atlas")
        variants = {
            "wrong canonical": self.page.replace(course.ORIGIN, "https://other.example"),
            "duplicate canonical": self.page.replace('</head>', f'<link rel="canonical" href="{course.ORIGIN}{course.BASE}{course.ATLAS_SLUG}/"></head>'),
            "missing data": self.page.replace('id="atlas-data"', 'id="other-data"'),
            "wrong data type": self.page.replace('type="application/json"', 'type="text/plain"'),
            "malformed data": self.page.replace('{"views":', '{"views"'),
            "missing view": self.page.replace(', "benchmarks"', ''),
            "duplicate view": self.page.replace('"benchmarks"', '"network"'),
            "non-string view": self.page.replace('"network"', '{"id":"network"}'),
            "local path": self.page.replace('</body>', '<p>/Users/private/report.md</p></body>'),
            "encoded local path": self.page.replace('</body>', '<p>&#47;Users/private/report.md</p></body>'),
        }
        before = self.files()
        for name, text in variants.items():
            with self.subTest(name=name):
                self.path.write_text(text)
                with self.assertRaises(ValueError):
                    course.stage_atlas(self.source)
                self.assertEqual(self.files(), before)


if __name__ == "__main__":
    unittest.main()
