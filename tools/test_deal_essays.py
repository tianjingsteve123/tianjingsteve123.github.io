"""Check the current index, original evidence and separation from transaction counts."""
from copy import deepcopy
from html import escape
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import biology_deals
import deal_essays
import deal_i18n
import render_biology_weekly as site


class DealEssays(unittest.TestCase):
    def setUp(self):
        self.rows = deal_essays.load(site.DATA / "deal-essays")
        self.daily = biology_deals.load_deals(site.DATA / "deals")

    def test_current_front_page_only(self):
        def pages(essays):
            output = {}
            biology_deals.publish(self.daily, Path("site"), lambda t, d, c, text, **kw: text,
                                  lambda path, text: output.update({str(path): text}), essays=essays)
            return output

        archive = pages([])
        current = pages(self.rows)
        front = current.pop("site/deals/index.html")
        old = archive.pop("site/deals/index.html")
        self.assertEqual(archive, current)
        self.assertEqual(front.count('data-map-id='), len(self.daily[0]['cases']))
        self.assertEqual(front.count('data-compare-id='), len(self.daily[0]['cases']))
        self.assertEqual(front.split('id="deal-map"', 1)[1].split('id="deal-list"', 1)[0],
                         old.split('id="deal-map"', 1)[1].split('id="deal-list"', 1)[0])
        self.assertIn('id="analysis"', front)
        for row in self.rows:
            self.assertEqual(front.count(f'href="{deal_essays.BASE}{row["slug"]}/"'), 1)

    def test_article_links_sections_and_sources(self):
        pages = {}
        deal_essays.publish(self.rows, site.SITE, site.doc, lambda p, text: pages.update({p: text}))
        self.assertEqual(len(pages), len(self.rows))
        for row in self.rows:
            path = site.SITE / "deals/analysis" / row["slug"] / "index.html"
            text = pages[path]
            self.assertEqual(text, path.read_text(encoding="utf-8"))
            self.assertIn(f'href="{site.ORIGIN}{deal_essays.BASE}{row["slug"]}/"', text)
            self.assertIn(f'href="{deal_essays.INDEX}"', text)
            self.assertNotIn('data-deal-map-payload', text)
            self.assertNotIn('src="/digital-biology/deal-map.js', text)
            self.assertIn('data-deals-language-control', text)
            self.assertIn('data-deals-translations', text)
            self.assertEqual(text.count('<script defer src='), 1)
            self.assertIn('src="/digital-biology/deals-language.js', text)
            for item in row['sections']:
                self.assertEqual(text.count(f'id="{item["id"]}"'), 1)
                self.assertIn(f'href="#{item["id"]}"', text)
                for _, url in item["references"]:
                    self.assertIn('href="' + escape(url) + '"', text)

    def test_bilingual_clinical_sections(self):
        # A changed source paragraph must also update its exact translation key.
        translations, _ = deal_i18n.catalog()
        for row in self.rows:
            for value in (row['title'], row['lead'], row['decision'], row.get('intro')):
                if value:
                    self.assertIn(deal_i18n.normalize(value), translations)
            for section in row['sections']:
                paragraphs = list(section['paragraphs'])
                for block in section.get('blocks', []):
                    paragraphs.extend(block['paragraphs'])
                for text in paragraphs:
                    self.assertIn(deal_i18n.normalize(text), translations)
        ranked = next(row for row in self.rows if row['slug'] == '2026-practice-changing-pipelines')
        self.assertEqual(len(ranked['sections']), 10)
        for item in ranked['sections']:
            self.assertGreaterEqual(len(item['workflow']), 3)
            self.assertGreaterEqual(len(item['references']), 2)
        with TemporaryDirectory() as directory:
            sample = deepcopy(ranked)
            sample['overview'][1]['id'] = sample['overview'][0]['id']
            (Path(directory) / 'ranking.json').write_text(json.dumps(sample))
            with self.assertRaisesRegex(ValueError, 'order'):
                deal_essays.load(Path(directory))

    def test_invalid_input_and_escaping(self):
        sample = deepcopy(self.rows[0])
        sample['lead'] = '<script>bad()</script>'
        self.assertIn(escape(sample['lead']), deal_essays.article(sample))
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            path = folder / "story.json"
            for field, value in [('id', 'home'), ('references', [['unsafe', 'javascript:bad']]),
                                 ('paragraphs', []), ('references', [])]:
                invalid = deepcopy(sample)
                invalid['sections'][0][field] = value
                path.write_text(json.dumps(invalid))
                with self.assertRaises(ValueError):
                    deal_essays.load(folder)
            path.write_text(json.dumps(sample))
            (folder / "repost.json").write_text(json.dumps(sample))
            with self.assertRaisesRegex(ValueError, 'Duplicate source'):
                deal_essays.load(folder)

    def test_watchlist_stays_separate(self):
        sources = site.read(site.DATA / "deal-sources.json")
        watch = next(row for row in sources['commentary'] if row['id'] == 'waveandparticle')
        self.assertEqual(len(sources['peers']), 5)
        pending = [item['url'] for item in watch['pending']]
        self.assertEqual(len(pending), len(set(pending)))
        self.assertTrue(all(url.startswith("https://mp.weixin.qq.com/s?__biz=" +
                                          watch["account_biz"] + "&") for url in pending))


if __name__ == "__main__":
    unittest.main()
