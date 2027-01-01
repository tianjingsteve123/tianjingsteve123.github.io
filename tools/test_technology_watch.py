"""Protect source facts, evidence boundaries and technical-only issue rendering."""
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import date, timedelta
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest

import render_biology_weekly as weekly
import technology_watch


DATA = Path(__file__).resolve().parents[1] / "editorial/digital-biology"
SOURCE_FIELDS = ("name", "type", "status", "version", "evidence", "focus", "change", "reproduction_value")
UNSAFE_URLS = (
    "not-a-url", "/relative/source", "//example.org/source",
    "javascript:alert(1)", "http://example.org/source", "https:///missing-host",
    "https://user:secret@example.org/source", "https://[broken/source",
    "https://example.org:bad/source", "https://bad host.example/source",
)


@dataclass
class Node:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)

    @property
    def text(self):
        return "".join(child.text if isinstance(child, Node) else child for child in self.children)

    def walk(self):
        yield self
        for child in self.children:
            if isinstance(child, Node):
                yield from child.walk()

    def find_all(self, tag=None, **attrs):
        return [node for node in self.walk()
                if (tag is None or node.tag == tag)
                and all(node.attrs.get(key) == value for key, value in attrs.items())]

    def by_id(self, value):
        nodes = self.find_all(id=value)
        if len(nodes) != 1:
            raise AssertionError(f"Expected one element with id {value!r}, found {len(nodes)}")
        return nodes[0]


class Document(HTMLParser):
    """Inspect the rendered HTML without running enhancement scripts."""
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = Node("document")
        self.stack = [self.root]
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        node = Node(tag, dict(attrs))
        self.stack[-1].children.append(node)
        if tag not in self.VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.handle_endtag(tag)

    def handle_data(self, data):
        self.stack[-1].children.append(data)


class TechnologyWatchTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((DATA / "technology-watchlist.json").read_text())
        self.source_catalog = json.loads((DATA / "sources.json").read_text())
        self.issues = [json.loads(path.read_text()) for path in sorted((DATA / "issues").glob("*.json"))]
        self.issue = next(issue for issue in reversed(self.issues) if issue.get("technical_metrics"))
        self.metrics = deepcopy(self.issue["technical_metrics"])

    def test_source_access_is_visible_without_upgrading_the_release(self):
        item = self.catalog["tracks"][0]["items"][0]
        version, checked = item["version"], item["checked_on"]
        item["review"] = {
            "attempted_at": self.catalog["updated"] + "T10:00:00Z",
            "access": "Release request failed <HTTP 403>; prior version retained.",
        }
        html = technology_watch.render(self.catalog)
        detail = Document(html).root.by_id("tw-object-" + item["id"])
        self.assertIn(item["review"]["access"], detail.text)
        self.assertIn(version, detail.text)
        self.assertIn("&lt;HTTP 403&gt;", html)
        self.assertEqual(item["checked_on"], checked)

    def test_metric_text_retains_source_precision_above_six_digits(self):
        metric = deepcopy(self.metrics[0])
        metric["max_value"] = 36000
        metric["series"] = [{"label": "Reported", "value": 32945.43}]
        root = Document(technology_watch.render_metrics([metric])).root
        self.assertEqual(root.find_all("strong")[0].text, "32945.43")

    def test_source_access_needs_a_valid_timestamp_and_nonempty_note(self):
        item = self.catalog["tracks"][0]["items"][0]
        for review in (
            None,
            {"attempted_at": "2027-01-01T10:00:00", "access": "Failed"},
            {"attempted_at": "2099-01-01T10:00:00Z", "access": "Failed"},
            {"attempted_at": "not-a-date", "access": "Failed"},
            {"attempted_at": self.catalog["updated"] + "T10:00:00Z", "access": ""},
        ):
            with self.subTest(review=review):
                item["review"] = review
                with self.assertRaises(ValueError):
                    technology_watch.validate(self.catalog)

    def test_counts_and_no_script_disclosures_follow_the_actual_catalog(self):
        root = Document(technology_watch.render(self.catalog)).root
        tracks = self.catalog["tracks"]
        items = [item for track in tracks for item in track["items"]]
        self.assertEqual(len(root.find_all("details")), len(items))
        lanes = [node for node in root.walk() if "data-tw-lane" in node.attrs]
        self.assertEqual(len(lanes), len(tracks))
        overview = root.find_all("dl", **{"class": "tw-overview"})[0]
        counts = {node.find_all("dt")[0].text: node.find_all("dd")[0].text
                  for node in overview.children if isinstance(node, Node) and node.tag == "div"}
        self.assertEqual(counts, {"Tracks": f"{len(tracks):02d}", "Objects": f"{len(items):02d}",
                                  "Awaiting a check": f"{sum(item.get('checked_on') is None for item in items):02d}"})
        self.assertIn("Daily technology coverage", root.text)
        self.assertIn("hidden", root.find_all("form")[0].attrs)
        for item in items:
            self.assertEqual(len(root.by_id("tw-object-" + item["id"]).find_all("summary")), 1)

    def test_source_facts_and_pending_dates_are_preserved_per_object(self):
        root = Document(technology_watch.render(self.catalog)).root
        for track in self.catalog["tracks"]:
            lane = root.by_id("tw-track-" + track["id"])
            for reference in track.get("references", []):
                self.assertTrue(lane.find_all("a", href=reference["url"]))
                self.assertIn(reference["label"], lane.text)
            for item in track["items"]:
                with self.subTest(object=item["id"]):
                    node = root.by_id("tw-object-" + item["id"])
                    for key in SOURCE_FIELDS:
                        self.assertIn(item[key], node.text)
                    checks = node.find_all("time")
                    if item.get("checked_on") is None:
                        self.assertIn("Not yet verified", node.text)
                        self.assertEqual(checks, [])
                    else:
                        self.assertEqual([check.attrs["datetime"] for check in checks], [item["checked_on"]])
                    for reference in item["references"]:
                        self.assertTrue(node.find_all("a", href=reference["url"]))
                        self.assertIn(reference["label"], node.text)

    def test_item_and_track_sources_reject_unsafe_or_malformed_urls(self):
        for placement in ("item", "track"):
            for url in UNSAFE_URLS:
                with self.subTest(placement=placement, url=url):
                    catalog = deepcopy(self.catalog)
                    owner = catalog["tracks"][0] if placement == "track" else catalog["tracks"][0]["items"][0]
                    owner["references"] = [{"label": "Source", "url": url}]
                    with self.assertRaises(ValueError):
                        technology_watch.render(catalog)

    def test_track_and_cross_track_object_ids_must_be_unique(self):
        duplicate_track = deepcopy(self.catalog)
        duplicate_track["tracks"][1]["id"] = duplicate_track["tracks"][0]["id"]
        duplicate_object = deepcopy(self.catalog)
        duplicate_object["tracks"][1]["items"][0]["id"] = duplicate_object["tracks"][0]["items"][0]["id"]
        for catalog in (duplicate_track, duplicate_object):
            with self.assertRaisesRegex(ValueError, "distinct"):
                technology_watch.render(catalog)

    def test_object_check_cannot_postdate_catalog_review(self):
        tomorrow = date.fromisoformat(self.catalog["updated"]) + timedelta(days=1)
        self.catalog["tracks"][0]["items"][0]["checked_on"] = tomorrow.isoformat()
        with self.assertRaisesRegex(ValueError, "check date"):
            technology_watch.render(self.catalog)

    def test_invalid_check_dates_and_identifiers_cannot_publish(self):
        for value in ("2026-02-30", "not-a-date", 123):
            with self.subTest(checked_on=value):
                catalog = deepcopy(self.catalog)
                catalog["tracks"][0]["items"][0]["checked_on"] = value
                with self.assertRaises(ValueError):
                    technology_watch.render(catalog)
        self.catalog["tracks"][0]["items"][0]["id"] = 'bad" onclick="alert(1)'
        with self.assertRaises(ValueError):
            technology_watch.render(self.catalog)

    def test_editorial_text_and_attribute_contexts_are_escaped(self):
        payload = '<img src=x onerror="alert(1)"> & "quoted"'
        item = self.catalog["tracks"][0]["items"][0]
        for key in SOURCE_FIELDS:
            item[key] = payload
        item["references"] = [{"label": payload, "url": "https://example.org/source?q=a&b=2"}]
        self.catalog["tracks"][0]["name"] = payload
        root = Document(technology_watch.render(self.catalog)).root
        node = root.by_id("tw-object-" + item["id"])
        self.assertIn(payload, node.text)
        self.assertEqual(node.attrs["data-tw-status"], payload)
        self.assertIn(payload, node.attrs["data-tw-search"])
        self.assertEqual(root.find_all("img"), [])
        self.assertFalse(any("onerror" in node.attrs or "onclick" in node.attrs for node in root.walk()))
        self.assertTrue(node.find_all("a", href="https://example.org/source?q=a&b=2"))

    def test_real_metric_values_conditions_and_evidence_remain_together(self):
        root = Document(technology_watch.render_metrics(self.metrics)).root
        self.assertEqual(len(root.find_all("figure")), len(self.metrics))
        for metric in self.metrics:
            with self.subTest(metric=metric["id"]):
                figure = root.by_id("tw-metric-" + metric["id"])
                for key in ("title", "unit", "conditions", "evidence"):
                    self.assertIn(metric[key], figure.text)
                self.assertTrue(figure.find_all("a", href=metric["url"]))
                table = figure.find_all("table")[0]
                rows = table.find_all("tbody")[0].find_all("tr")
                self.assertEqual(len(rows), len(metric["series"]))
                for row, observation in zip(rows, metric["series"]):
                    self.assertIn(observation["label"], row.find_all("th")[0].text)
                    self.assertEqual(float(row.find_all("td")[0].text), observation["value"])
                dates = [node.attrs["datetime"] for node in figure.find_all("time")]
                self.assertEqual(dates, [metric["source_date"], metric["checked_on"]])

    def test_figure_scales_and_scoring_denominators_are_not_combined(self):
        root = Document(technology_watch.render_metrics(self.metrics)).root
        figures = {metric["id"]: root.by_id("tw-metric-" + metric["id"]) for metric in self.metrics}
        for metric in self.metrics:
            figure = figures[metric["id"]]
            self.assertIn(f"Scale: 0–{metric['max_value']:g} {metric['unit']}", figure.text)
            for other in self.metrics:
                if other["id"] != metric["id"]:
                    self.assertNotIn(other["conditions"], figure.text)

    def test_dec_21_scoring_denominators_remain_explicit(self):
        issue = next(issue for issue in self.issues if issue["week"] == "2026-12-21")
        metrics = issue["technical_metrics"]
        root = Document(technology_watch.render_metrics(metrics)).root
        figures = {metric["id"]: root.by_id("tw-metric-" + metric["id"]) for metric in metrics}
        coverage = figures["foldbench-coverage"]
        self.assertIn("150/150 targets completed", coverage.text)
        self.assertIn("25/27 antibody–antigen interfaces", coverage.text)
        self.assertIn("56% success uses those 25 as its denominator", coverage.text)
        self.assertEqual([node.text for node in coverage.find_all("strong")], ["27", "25"])
        binding = figures["latent-x3-binding"]
        self.assertIn("37 responded in both antigen-addition orders and three in one order", binding.text)
        self.assertIn("not a field-wide success rate", binding.text)
        selected = figures["complexmpnn-selected"]
        self.assertIn("ipTM ≥ 0.6", selected.text)
        self.assertIn("not a measured binding-affinity improvement", selected.text)

    def test_missing_metric_dates_stay_pending(self):
        metric = deepcopy(self.metrics[0])
        metric["source_date"] = None
        metric["checked_on"] = None
        figure = Document(technology_watch.render_metrics([metric])).root.by_id("tw-metric-" + metric["id"])
        self.assertIn("Published Not recorded", figure.text)
        self.assertIn("Checked Not yet verified", figure.text)
        self.assertEqual(figure.find_all("time"), [])

    def test_metric_sources_and_duplicate_chart_ids_are_rejected(self):
        for url in UNSAFE_URLS:
            with self.subTest(url=url):
                metric = deepcopy(self.metrics[0])
                metric["url"] = url
                with self.assertRaises(ValueError):
                    technology_watch.render_metrics([metric])
        with self.assertRaisesRegex(ValueError, "distinct"):
            technology_watch.render_metrics([self.metrics[0], deepcopy(self.metrics[0])])

    def test_invalid_observation_in_a_mixed_series_rejects_the_chart(self):
        invalid = (float("nan"), float("inf"), -float("inf"), -1, True, False, None, "40", {}, [], self.metrics[-1]["max_value"] + 1)
        for value in invalid:
            with self.subTest(value=value):
                metrics = deepcopy(self.metrics)
                metrics[-1]["series"].append({"label": "Invalid observation after valid values", "value": value})
                with self.assertRaises(ValueError):
                    technology_watch.render_metrics(metrics)

    def test_invalid_axes_empty_series_and_unsupported_kinds_are_rejected(self):
        for value in (float("nan"), float("inf"), -1, 0, True, None, "52"):
            with self.subTest(axis=value):
                metric = deepcopy(self.metrics[0])
                metric["max_value"] = value
                with self.assertRaises(ValueError):
                    technology_watch.render_metrics([metric])
        for patch in ({"series": []}, {"series": "52,40,37"}, {"kind": "pie"}):
            metric = {**deepcopy(self.metrics[0]), **patch}
            with self.assertRaises(ValueError):
                technology_watch.render_metrics([metric])
        self.assertEqual(technology_watch.render_metrics([]), "")

    def test_metric_text_is_escaped_without_losing_scientific_symbols(self):
        payload = '<script>alert("x")</script> & RMSD ≤ 1.6 Å'
        metric = deepcopy(self.metrics[0])
        for key in ("title", "unit", "conditions", "evidence"):
            metric[key] = payload
        metric["series"][0]["label"] = payload
        root = Document(technology_watch.render_metrics([metric])).root
        self.assertIn(payload, root.text)
        self.assertEqual(root.find_all("script"), [])
        self.assertEqual(root.find_all("img"), [])

    def assert_technical_only(self, root):
        text = root.by_id("main").text
        for beat in ("pipeline", "investment"):
            self.assertEqual(root.find_all(id=beat), [])
            self.assertEqual(root.find_all("a", href="#" + beat), [])
            for issue in self.issues:
                rows = list(issue["items"][beat])
                lead = issue.get("highlights", {}).get(beat)
                if lead:
                    rows.append(lead)
                for row in rows:
                    self.assertNotIn(row["title"], text)
                    self.assertNotIn(row["summary"], text)

    def test_archives_keep_complete_technical_issues_and_their_permalinks(self):
        self.assertTrue(any(issue["items"]["pipeline"] for issue in self.issues))
        for issue in self.issues:
            with self.subTest(week=issue["week"]):
                root = Document(weekly.render_archive(issue)).root
                self.assert_technical_only(root)
                url = f'{weekly.ORIGIN}/digital-biology/weeks/{issue["week"]}/'
                self.assertTrue(root.find_all("link", rel="canonical", href=url))
                self.assertTrue(root.find_all("a", href="/digital-biology/#daily"))
                reports = root.by_id("aidd").text
                for row in [issue["highlights"]["aidd"], *issue["items"]["aidd"]]:
                    self.assertIn(row["title"], reports)
                    self.assertIn(row["summary"], reports)
                for row in issue.get("prior_background", []):
                    self.assertIn(row["title"], root.text)
                for metric in issue.get("technical_metrics", []):
                    figure = root.by_id("tw-metric-" + metric["id"])
                    self.assertIn(metric["conditions"], figure.text)

    def test_daily_editions_merge_overlapping_issues_and_scope_reports_and_charts_to_publication(self):
        reports = [row for issue in self.issues for row in issue["items"]["aidd"]]
        metrics = [row for issue in self.issues for row in issue.get("technical_metrics", [])]
        dates = sorted({row["date"] for row in reports}, reverse=True)
        # Two early issues repeat the lead summary in their weekly introduction.
        # Use a distinct introduction so the test permits that lead on its own day.
        for issue in self.issues:
            issue["technology_dek"] = "Weekly introduction for " + issue["week"]
        days = weekly.technology_days(self.issues)
        self.assertEqual(list(days), dates)
        pages = [(dates[0], True)] + [(day, False) for day in dates]
        for selected, current in pages:
            with self.subTest(selected=selected, current=current):
                root = Document(weekly.render_daily(days, selected, current=current)).root
                self.assert_technical_only(root)
                root.by_id("weekly")
                daily = root.by_id("daily")
                nav = daily.find_all("nav", **{"aria-label": "Technology editions"})[0]
                disclosure = nav.find_all("details", **{"class": "edition-dates"})[0]
                self.assertNotIn("open", disclosure.attrs)
                self.assertEqual(disclosure.find_all("summary")[0].text, f"All published dates ({len(dates)})")
                self.assertFalse(nav.find_all("button"))
                links = disclosure.find_all("a")
                self.assertEqual([a.attrs["href"] for a in links],
                                 [f"/digital-biology/daily/{day}/" for day in dates])
                self.assertEqual([a.find_all("time")[0].attrs["datetime"] for a in links], dates)
                self.assertEqual([a.attrs["href"] for a in links if a.attrs.get("aria-current") == "page"],
                                 [f"/digital-biology/daily/{selected}/"])
                self.assertTrue(daily.find_all("a", rel="bookmark", href=f"/digital-biology/daily/{selected}/"))
                self.assertNotIn("Weekly introduction for", root.text)

                expected = [row for row in reports if row["date"] == selected]
                stories = daily.by_id("aidd")
                # A dated editorial highlight can appear before the bylined reports.
                self.assertCountEqual([t.attrs["datetime"] for t in stories.find_all("time")],
                                      [selected] * len(expected))
                leads = [issue["highlights"]["aidd"] for issue in self.issues]
                eligible = [lead for lead in leads if max(ref["date"] for ref in lead["references"]) == selected]
                expected_stories = eligible[:1] + expected
                self.assertCountEqual([node.text for node in stories.find_all("h3")],
                                      [row["title"] for row in expected_stories])
                for row in expected_stories:
                    self.assertIn(row["summary"], stories.text)
                charts = ["tw-metric-" + m["id"] for m in metrics if m.get("source_date") == selected]
                self.assertCountEqual([f.attrs["id"] for f in daily.find_all("figure")], charts)
                self.assertEqual(bool(daily.find_all("a", href="#technology-evidence")), bool(charts))

    def test_technology_picker_and_adjacent_links_follow_the_published_dates(self):
        days = weekly.technology_days(self.issues)
        dates = list(days)
        paths = [f"/digital-biology/daily/{day}/" for day in dates]
        for i, selected in enumerate(dates):
            with self.subTest(day=selected):
                root = Document(weekly.render_daily(days, selected)).root
                picker = root.by_id("technology-edition-date")
                options = picker.find_all("option")
                self.assertEqual([o.attrs["value"] for o in options], paths)
                self.assertEqual([o.attrs["value"] for o in options if "selected" in o.attrs], [paths[i]])
                adjacent = root.find_all("div", **{"class": "edition-adjacent"})[0]
                self.assertTrue(adjacent.find_all("a", href=weekly.BASE))
                for relation, index in (("prev", i + 1), ("next", i - 1)):
                    links = [node.attrs["href"] for node in adjacent.find_all("a", rel=relation)]
                    self.assertEqual(links, [paths[index]] if 0 <= index < len(paths) else [])

    def test_current_watch_keeps_pending_flags_out_of_historical_snapshots(self):
        days = weekly.technology_days(self.issues)
        current = Document(weekly.render_daily(days, max(days), current=True)).root
        current.by_id("technology-watch")
        for page in (weekly.render_archive(self.issue), weekly.render_daily(days, max(days))):
            archived = Document(page).root
            self.assertEqual(archived.find_all(id="technology-watch"), [])
            self.assertTrue(archived.find_all("a", href="/digital-biology/#technology-watch"))
            self.assertFalse(any("data-tw-object" in node.attrs for node in archived.walk()))
        for track in self.catalog["tracks"]:
            for item in track["items"]:
                node = current.by_id("tw-object-" + item["id"])
                self.assertIn(item["status"], node.text)
                self.assertIn(item["version"], node.text)
                if item.get("checked_on") is None:
                    self.assertIn("Not yet verified", node.text)
                    self.assertEqual(node.find_all("time"), [])

    def test_existing_issues_keep_legacy_and_late_check_dates(self):
        weekly.validate(self.source_catalog, self.issues)
        self.assertTrue(any("checked_on" not in issue for issue in self.issues))
        late_check = deepcopy(self.issue)
        # The daily edition can be checked on its last reporting day. Exercise
        # a later check independently of when the live edition was updated.
        reviewed = late_check.get("checked_on") or late_check["through"]
        late_check["checked_on"] = (date.fromisoformat(reviewed) + timedelta(days=1)).isoformat()
        # Checking a source after the coverage window does not make its
        # original publication date a new event.
        late_check["technical_metrics"][0]["checked_on"] = late_check["checked_on"]
        late_check["prior_background"][0]["discovered_on"] = late_check["checked_on"]
        weekly.validate(self.source_catalog, [late_check])

    def test_metric_publication_cannot_follow_the_issue_cutoff(self):
        issue = deepcopy(self.issue)
        issue["technical_metrics"][0]["source_date"] = issue["through"]
        # Move the fixture's check with its publication, independently of an
        # older first metric in a daily-growing weekly edition.
        issue["technical_metrics"][0]["checked_on"] = issue["through"]
        weekly.validate(self.source_catalog, [issue])
        issue["technical_metrics"][0]["source_date"] = (
            date.fromisoformat(issue["through"]) + timedelta(days=1)).isoformat()
        with self.assertRaisesRegex(ValueError, "metric source date.*after.*coverage"):
            weekly.validate(self.source_catalog, [issue])

    def test_background_must_precede_the_current_coverage_window(self):
        for offset in (0, 1):
            with self.subTest(days_after_coverage_start=offset):
                issue = deepcopy(self.issue)
                issue["prior_background"][0]["date"] = (
                    date.fromisoformat(issue["coverage_from"]) + timedelta(days=offset)).isoformat()
                with self.assertRaisesRegex(ValueError, "background source date must precede"):
                    weekly.validate(self.source_catalog, [issue])
        issue = deepcopy(self.issue)
        issue["prior_background"][0]["date"] = (
            date.fromisoformat(issue["coverage_from"]) - timedelta(days=1)).isoformat()
        weekly.validate(self.source_catalog, [issue])

    def test_observation_dates_stay_between_source_and_issue_check(self):
        def record(issue, group):
            if group == "story":
                return issue["items"]["aidd"][0], "date"
            if group == "highlight":
                return issue["highlights"]["aidd"]["references"][0], "date"
            if group == "metric":
                return issue["technical_metrics"][0], "source_date"
            return issue["prior_background"][0], "date"

        for group in ("story", "highlight", "metric", "background"):
            for field in ("checked_on", "discovered_on"):
                for boundary in ("before_source", "after_review"):
                    with self.subTest(group=group, field=field, boundary=boundary):
                        issue = deepcopy(self.issue)
                        row, source_key = record(issue, group)
                        observed = (date.fromisoformat(row[source_key]) - timedelta(days=1)
                                    if boundary == "before_source" else
                                    date.fromisoformat(issue["checked_on"]) + timedelta(days=1))
                        row[field] = observed.isoformat()
                        with self.assertRaisesRegex(ValueError, "before the source date|after the issue check"):
                            weekly.validate(self.source_catalog, [issue])
                issue = deepcopy(self.issue)
                row, source_key = record(issue, group)
                row[field] = row[source_key]
                weekly.validate(self.source_catalog, [issue])
                row[field] = issue["checked_on"]
                weekly.validate(self.source_catalog, [issue])

    def test_optional_dates_remain_unknown_without_inventing_a_check(self):
        issue = deepcopy(self.issue)
        issue.pop("checked_on")
        metric = issue["technical_metrics"][0]
        metric["source_date"] = None
        metric["checked_on"] = None
        metric["discovered_on"] = None
        weekly.validate(self.source_catalog, [issue])
        root = Document(weekly.render_archive(issue)).root
        figure = root.by_id("tw-metric-" + metric["id"])
        self.assertIn("Published Not recorded", figure.text)
        self.assertIn("Checked Not yet verified", figure.text)

    def test_malformed_optional_dates_and_missing_background_dates_are_rejected(self):
        for field in ("checked_on", "discovered_on"):
            for value in ("not-a-date", "2026-02-30", 123):
                with self.subTest(field=field, value=value):
                    issue = deepcopy(self.issue)
                    issue["technical_metrics"][0][field] = value
                    with self.assertRaisesRegex(ValueError, "ISO date"):
                        weekly.validate(self.source_catalog, [issue])
        issue = deepcopy(self.issue)
        issue["prior_background"][0].pop("date")
        with self.assertRaisesRegex(ValueError, "background source date must precede"):
            weekly.validate(self.source_catalog, [issue])


if __name__ == "__main__":
    unittest.main()
