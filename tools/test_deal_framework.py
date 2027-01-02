"""Check evidence links and safe rendering for the durable public framework."""
from copy import deepcopy
from html import escape
import json
from pathlib import Path
import unittest

import deal_framework
import deal_i18n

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

    def test_research_lenses_reject_untraceable_evidence_and_foreign_routes(self):
        self.framework['research_lenses'][0]['rows'][0]['references'] = ['unknown']
        with self.assertRaisesRegex(ValueError, 'known references'):
            deal_framework.validate(self.framework, self.catalog)
        self.setUp()
        self.framework['research_lenses'][0]['links'][0]['url'] = '//example.com/'
        with self.assertRaisesRegex(ValueError, 'public Digital Biology'):
            deal_framework.validate(self.framework, self.catalog)

    def test_new_research_reading_is_complete_in_both_languages(self):
        translations, _ = deal_i18n.catalog()
        html = deal_framework.render(self.framework, self.catalog)
        for lens in self.framework['research_lenses']:
            self.assertIn(f'id="{lens["id"]}"', html)
            strings = [lens[key] for key in ('title', 'summary', 'intro')]
            strings += [row[key] for row in lens['rows'] for key in ('question', 'evidence', 'decision')]
            strings += [link['label'] for link in lens['links']]
            for value in strings:
                with self.subTest(value=value):
                    self.assertIn(value, translations)
                    self.assertIn(escape(value), html)
        for key in ('Research question', 'Evidence to check', 'Decision affected', 'Two research paths', 'Continue this research'):
            self.assertIn(key, translations)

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

    def test_investor_list_is_sourced_and_count_follows_catalog(self):
        catalog = json.loads((DATA / 'deal-funds.json').read_text())
        values, _ = deal_i18n.catalog()
        for row in catalog['funds']:
            self.assertIn(row['role'], values)
            for ref in row.get('examples', []):
                self.assertIn(ref['label'], values)
        for length in (len(catalog['funds']), 3):
            catalog['funds'] = catalog['funds'][:length]
            html = deal_framework.render(self.framework, self.catalog, catalog)
            self.assertIn(f'{length} biotech investors we follow', html)
            self.assertIn(f'我们关注的 {length} 家生物科技投资机构', deal_i18n.decorate(html + '</body>'))
        catalog['funds'].append(catalog['funds'][0])
        with self.assertRaisesRegex(ValueError, 'distinct funds'):
            deal_framework.render(self.framework, self.catalog, catalog)

    def test_evidence_method_requires_traceable_references(self):
        self.framework['evidence_review']['checks'][0]['references'] = ['missing']
        with self.assertRaisesRegex(ValueError, 'known references'):
            deal_framework.render(self.framework, self.catalog)

    def test_investor_examples_do_not_replace_patent_cases(self):
        funds = json.loads((DATA / 'deal-funds.json').read_text())
        for examples in ([], [{'label': 'Issuer example', 'url': 'https://example.org/disclosure'}]):
            funds['funds'][-1]['examples'] = examples
            html = deal_framework.render(self.framework, self.catalog, funds)
            patent_section = html.split('id="patent-lens"', 1)[1].split('</section>', 1)[0]
            for case in self.framework['patent_lens']['cases']:
                self.assertIn(escape(case['title']), patent_section)
                self.assertIn(escape(case['body']), patent_section)
            self.assertNotIn('[]', patent_section)
            self.assertNotIn('Issuer example', patent_section)


if __name__ == "__main__":
    unittest.main()
