"""Keep map content accessible and embedded editorial data safe to parse."""
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest

from deal_map_data import build_map_data
from deal_map_view import render_map

DATA = Path(__file__).resolve().parents[1] / "editorial/digital-biology/deals"


class MapMarkup(HTMLParser):
    def __init__(self, markup):
        super().__init__()
        self.elements, self.payload = [], ""
        self.in_payload = False
        self.feed(markup)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.elements.append((tag, attrs))
        if tag == "script" and "data-deal-map-payload" in attrs:
            self.in_payload = True

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_payload = False

    def handle_data(self, value):
        if self.in_payload:
            self.payload += value


class DealMapViewTests(unittest.TestCase):
    def test_each_historical_map_links_only_to_its_own_case_anchors(self):
        for path in sorted(DATA.glob("*.json")):
            issue = json.loads(path.read_text())
            payload = build_map_data(issue)
            parsed = MapMarkup(render_map(payload))
            nodes = [attrs for tag, attrs in parsed.elements if "data-map-id" in attrs]
            self.assertEqual(len(nodes), len(issue["cases"]))
            self.assertEqual({node["href"] for node in nodes}, {"#"+row["id"] for row in issue["cases"]})
            self.assertTrue(all(node.get("aria-label") for node in nodes))
            self.assertEqual(json.loads(parsed.payload), payload)
            self.assertFalse(any(tag == "article" for tag, _ in parsed.elements))

    def test_an_editorial_string_cannot_end_the_embedded_json_script(self):
        issue = json.loads((DATA / "2026-12-21.json").read_text())
        sentinel = '</script><img src=x onerror="alert(1)"> & \u2028'
        issue["cases"][0]["map"]["asset"] = sentinel
        payload = build_map_data(issue)
        markup = render_map(payload)
        parsed = MapMarkup(markup)
        self.assertEqual(json.loads(parsed.payload)["cases"][0]["asset"], sentinel)
        self.assertEqual(sum(tag == "script" for tag, _ in parsed.elements), 1)
        self.assertFalse(any(tag == "img" for tag, _ in parsed.elements))
        self.assertNotIn("</script><img", markup)


if __name__ == "__main__":
    unittest.main()
