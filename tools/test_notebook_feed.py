"""Verify the subscription against the same public pages its readers receive."""
from email.utils import parsedate_to_datetime
from html import unescape
import json
from pathlib import Path
import unittest
import xml.etree.ElementTree as ET

from notebook_feed import ATOM, HOME, render_feed

SITE = Path(__file__).resolve().parents[1] / "site"
DAILIES = {'Inference Daily': 'daily', 'Training Daily': 'training', 'Robotics Daily': 'robotics'}


class FeedTests(unittest.TestCase):
    def test_fresh_feed_with_unique_public_links(self):
        body = render_feed(SITE)
        self.assertEqual((SITE / 'feed.xml').read_text(encoding='utf-8'), body)
        items = ET.fromstring(body).findall("channel/item")
        self.assertEqual({item.findtext('category') for item in items},
                         {'Notebook', 'Deals', 'Technology', *DAILIES})
        seen = set()
        dates = []
        for item in items:
            link = item.findtext('link')
            self.assertTrue(link.startswith(HOME))
            self.assertEqual(link, item.findtext('guid'))
            self.assertNotIn(link, seen)
            seen.add(link)
            self.assertTrue(item.findtext('title'))
            self.assertTrue(item.findtext('description'))
            dates.append(parsedate_to_datetime(item.findtext('pubDate')))
            path, _, fragment = link[len(HOME):].partition('#')
            self.assertTrue((SITE / path / 'index.html').is_file())
            if fragment:
                route = DAILIES[item.findtext('category')]
                self.assertEqual(fragment, route + '/' + str(dates[-1].date()))
                self.assertTrue((SITE / path / (fragment + '.json')).is_file())
                issue = json.loads((SITE / path / (fragment + '.json')).read_text())
                related = item.findall(f"{{{ATOM}}}link[@rel='related']")
                self.assertEqual([(a.get('href'), a.get('title')) for a in related], [
                    (link + '/' + article['id'], group['project'] + ' · ' + article['title'])
                    for group in issue['communities'] for article in group['articles']
                ])
        self.assertEqual(dates, sorted(dates, reverse=True))

    def test_one_technology_item_per_recent_day(self):
        daily = SITE / 'digital-biology/daily'
        pages = sorted(daily.glob('????-??-??/index.html'), reverse=True)[:14]
        self.assertTrue(pages)
        items = ET.fromstring(render_feed(SITE)).findall("channel/item[category='Technology']")
        self.assertEqual([item.findtext('link') for item in items],
                         [HOME + 'digital-biology/daily/' + page.parent.name + '/' for page in pages])
        for page, item in zip(pages, items):
            published = parsedate_to_datetime(item.findtext('pubDate'))
            self.assertEqual(published.date().isoformat(), page.parent.name)
            html = page.read_text(encoding='utf-8')
            title = html.split('<title>', 1)[1].split('</title>', 1)[0]
            description = html.split('<meta name="description" content="', 1)[1].split('"', 1)[0]
            self.assertEqual(item.findtext('title'), unescape(title).removesuffix(' · Tianjing Zhang'))
            self.assertEqual(item.findtext('description'), unescape(description))

    def test_one_robotics_item_per_recent_issue(self):
        cs = SITE / 'computer-science'
        stamps = json.loads((cs / 'robotics-issues.json').read_text())[:14]
        items = ET.fromstring(render_feed(SITE)).findall("channel/item[category='Robotics Daily']")
        self.assertEqual([item.findtext('link') for item in items],
                         [HOME + 'computer-science/#robotics/' + stamp for stamp in stamps])
        for stamp, item in zip(stamps, items):
            issue = json.loads((cs / 'robotics' / (stamp + '.json')).read_text())
            self.assertEqual(item.findtext('title'), issue['communities'][0]['articles'][0]['title'])
            self.assertEqual(item.findtext('description'), issue['lead'])
