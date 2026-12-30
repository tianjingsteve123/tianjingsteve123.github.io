"""Guard the distinction between venture rounds, deal terms and course analysis."""
from copy import deepcopy
from html.parser import HTMLParser
import json
from pathlib import Path
import tempfile
import unittest

import biology_deals as deals
import deal_i18n

ROOT = Path(__file__).resolve().parents[1]


class Elements(HTMLParser):
    def __init__(self, markup):
        super().__init__()
        self.tags = []
        self.feed(markup)

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

    def attributes(self, tag):
        return [attrs for name, attrs in self.tags if name == tag]


class DealEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.latest = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-19.json').read_text())

    def load_one(self, issue):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder / (issue['date'] + '.json')).write_text(json.dumps(issue))
            return deals.load_deals(folder)

    def test_venture_terms_are_required_and_do_not_relabel_acquisition(self):
        rows = self.load_one(self.latest)[0]['cases']
        self.assertEqual(sum(r['transaction_type'] == 'venture' for r in rows), 2)
        self.assertEqual(next(r for r in rows if r['id'] == 'jupiter-vibes')['transaction_type'], 'acquisition')
        missing = deepcopy(self.latest)
        next(r for r in missing['cases'] if r['id'] == 'terray-series-c')['funding'].pop('valuation')
        with self.assertRaisesRegex(ValueError, 'valuation'):
            self.load_one(missing)

    def test_dates_and_duplicate_disclosures_remain_guarded(self):
        future = deepcopy(self.latest)
        future['cases'][0]['event_date'] = '2027-01-01'
        with self.assertRaisesRegex(ValueError, 'Future announcement'):
            self.load_one(future)
        duplicate = deepcopy(self.latest)
        duplicate['cases'][1]['references'][0] = duplicate['cases'][0]['references'][0]
        with self.assertRaisesRegex(ValueError, 'Duplicate event'):
            self.load_one(duplicate)

    def test_review_is_local_to_the_case_and_bilingual(self):
        issue = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-30.json').read_text())
        translations, _ = deal_i18n.catalog()
        for row in self.load_one(issue)[0]['cases']:
            review = row['evidence_review']
            self.assertIn(review['finding'], translations)
            self.assertIn(deals.REVIEW_LABELS[review['status']], translations)
            rendered = deals.evidence_note(row)
            links = Elements(rendered).attributes('a')
            self.assertEqual([a['href'] for a in links], [row['references'][i][1] for i in review['references']])
            self.assertNotIn('Rosalind-style review', deals.article(row, 1, issue['date']))
        self.assertEqual(deals.evidence_note(self.latest['cases'][0]), '')

    def test_review_rejects_invalid_references_dates_and_partial_editions(self):
        issue = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-30.json').read_text())
        first = issue['cases'][0]
        for indices in ([], [-1], [True], [0, 0], [len(first['references'])]):
            first['evidence_review']['references'] = indices
            with self.assertRaisesRegex(ValueError, 'distinct references'):
                self.load_one(issue)
        first.pop('evidence_review')
        with self.assertRaisesRegex(ValueError, 'Missing case evidence'):
            self.load_one(issue)
        issue['reviewed_on'] = '2026-12-29'
        with self.assertRaisesRegex(ValueError, 'predate'):
            self.load_one(issue)

    def test_case_relevance_and_preserved_historical_evidence(self):
        editions = deals.load_deals(ROOT / 'editorial/digital-biology/deals')
        markup = {row['id']: deals.article(row, i, issue['date'])
                  for issue in editions for i, row in enumerate(issue['cases'], 1)}
        for name in ('samsung-biologics-october-order', 'samsung-biologics-june-order',
                     'samsung-biologics-europe-manufacturing', 'junshi-topalliance-amendment',
                     'lupin-biolab', 'valkai-series-c'):
            for irrelevant in ('RFD4', 'Epitope', 'Molecular dynamics', 'Course lens', 'Mechanism.'):
                self.assertNotIn(irrelevant, markup[name])
        self.assertIn('MIV-711', markup['formation-medivir'])
        self.assertIn('prespecified testing order', markup['formation-medivir'])
        self.assertIn('The next regimen is undisclosed.', markup['formation-medivir'])
        self.assertIn('EP4349861A1', markup['jnj-ollin-close'])
        self.assertIn('TSLP and IL-33', markup['gsk-clement'])
        self.assertIn('molecular dynamics', markup['atomatrix-jeju-canddie'])
        self.assertNotIn('Financing terms', markup['atomatrix-jeju-canddie'])

    def test_claim_links_and_sensitivity_tables_follow_case_sources(self):
        issue = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-30.json').read_text())
        translations, _ = deal_i18n.catalog()
        for i, row in enumerate(issue['cases'], 1):
            rendered = deals.article(row, i, issue['date'])
            for field, indices in row['inline_sources'].items():
                from html import escape
                paragraph = rendered.split(escape(row[field]), 1)[1].split('</p>', 1)[0]
                self.assertEqual([link['href'] for link in Elements(paragraph).attributes('a')],
                                 [row['references'][n][1] for n in indices])
                self.assertIn(row[field], translations)
            if 'spotlight' in row:
                study = row['spotlight']
                self.assertIn(study['caption'], translations)
                self.assertIn(study['headline'], translations)
                self.assertIn(study['note'], translations)
        study = next(r['spotlight'] for r in issue['cases'] if r['id']=='tarsus-pharmakon-loan')
        from decimal import Decimal, ROUND_HALF_UP
        for cells, rate in zip(study['rows'], ('0', '4', '5')):
            def coupon(principal, floor, spread):
                amount = Decimal(principal) * (max(Decimal(rate), Decimal(floor)) + Decimal(spread)) / 100
                return '$' + str(amount.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)) + 'm'
            self.assertEqual(cells[1:], [coupon(75, '3.75', '6.75'), coupon(175, '3.25', '5.40')])

    def test_inline_citations_and_tables_reject_missing_or_unsafe_data(self):
        issue = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-30.json').read_text())
        case = issue['cases'][0]
        for invalid in ([], [True], [-1], [0, 0], [len(case['references'])]):
            case['inline_sources']['terms'] = invalid
            with self.assertRaisesRegex(ValueError, 'inline citation'):
                self.load_one(issue)
        case['inline_sources']['terms'] = [0]
        case['spotlight']['rows'][0][0] = '<script>alert(1)</script>'
        self.assertIn('&lt;script&gt;', deals.article(case, 1, issue['date']))
        case['spotlight']['rows'][0].pop()
        with self.assertRaisesRegex(ValueError, 'table row'):
            self.load_one(issue)

    def test_course_links_are_fixed_and_analysis_is_escaped(self):
        issue = deepcopy(self.latest)
        issue['cases'][0]['course_lens']['evidence_gate'] = '<script>alert(1)</script>'
        self.load_one(issue)
        rendered = deals.brief(issue, '')
        # The evidence question is now in the JSON map, not repeated under each article.
        self.assertIn(r'\u003cscript\u003ealert(1)\u003c/script\u003e', rendered)
        self.assertEqual(rendered.count('href="/digital-biology/course/techbio-economics/"'), 1)
        self.assertNotIn('class="course-lens"', rendered)
        self.assertNotIn('<script>', rendered)
        self.assertIn('/digital-biology/course/receptor-ligand/', rendered)
        self.assertIn('/digital-biology/course/techbio-economics/', rendered)
        issue['cases'][0]['course_lens']['focus'] = 'https://unreviewed.example/'
        with self.assertRaisesRegex(ValueError, 'course lens'):
            self.load_one(issue)

    def test_historical_editions_remain_compatible_without_future_cases(self):
        old = json.loads((ROOT / 'editorial/digital-biology/deals/2026-12-17.json').read_text())
        self.assertEqual(len(self.load_one(old)[0]['cases']), 3)
        rendered = deals.brief(old, '')
        self.assertNotIn('terray-series-c', rendered)
        self.assertNotIn('airfield-series-a', rendered)
        self.assertNotIn('course-reading', rendered)

    def test_every_published_page_has_complete_archive_and_correct_neighbors(self):
        editions = deals.load_deals(ROOT / 'editorial/digital-biology/deals')
        days = [issue['date'] for issue in editions]
        self.assertTrue(set(f'2026-12-{day}' for day in range(17, 22)).issubset(days))
        pages = {}
        deals.publish(editions, Path('site'),
                      lambda title, desc, canonical, content, **kwargs: content,
                      lambda path, content: pages.__setitem__(str(path), content))
        # Current market coverage can advance independently of a frozen daily brief.
        folder = ROOT / 'editorial/digital-biology/market-context'
        contexts = [json.loads(p.read_text()) for p in folder.glob('*.json')]
        current = pages['site/deals/index.html']
        cutoff = max([days[0], *[c['through'] for c in contexts]])
        live = deals.deal_context.render(contexts, cutoff, editions)
        self.assertTrue(current.endswith(live))
        transactions = current[:-len(live)]
        for index, issue in enumerate(editions):
            rendered = pages[f'site/deals/{issue["date"]}/index.html']
            frozen = deals.deal_context.load_snapshot(issue, folder / 'snapshots')
            archived = deals.deal_context.render(contexts, issue['date'], editions, frozen)
            self.assertTrue(rendered.endswith(archived))
            if index == 0:
                self.assertEqual(rendered, transactions + archived)
            markup = Elements(rendered)
            # The investor selector has its own options; this assertion covers dated editions.
            options = [option for option in markup.attributes('option')
                       if option.get('value', '').startswith(deals.BASE) and '/context/' not in option['value']]
            self.assertEqual([option['value'] for option in options],
                             [f'{deals.BASE}{day}/' for day in days])
            self.assertEqual([option['value'] for option in options if 'selected' in option],
                             [f'{deals.BASE}{issue["date"]}/'])
            anchors = markup.attributes('a')
            hrefs = {anchor['href'] for anchor in anchors}
            # Real links keep the entire archive reachable without JavaScript.
            self.assertTrue({option['value'] for option in options}.issubset(hrefs))
            self.assertIn(deals.BASE, hrefs)
            self.assertIn(deals.BASE + 'framework/', hrefs)
            self.assertEqual([anchor['href'] for anchor in anchors if anchor.get('aria-current') == 'page'],
                             [f'{deals.BASE}{issue["date"]}/'])
            for relation, neighbor in [('prev', index + 1), ('next', index - 1)]:
                expected = [f'{deals.BASE}{days[neighbor]}/'] if 0 <= neighbor < len(days) else []
                self.assertEqual([anchor['href'] for anchor in anchors if anchor.get('rel') == relation], expected)
            self.assertEqual({article['id'] for article in markup.attributes('article') if article.get('class') == 'deal'},
                             {row['id'] for row in issue['cases']})
            self.assertLess(rendered.index('class="deal-archive"'), rendered.index('id="deal-list"'))

    def test_archive_uses_only_valid_dates_and_keeps_editorial_text_escaped(self):
        issue = deepcopy(self.latest)
        issue['headline'] = '<img src=x onerror="alert(1)">'
        other = {'date': '2026-12-21', 'headline': 'FUTURE PRIVATE HEADLINE', 'cases': []}
        rendered = deals.brief(issue, '', [issue, other])
        self.assertIn('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;', rendered)
        self.assertNotIn('<img src=x', rendered)
        self.assertNotIn(other['headline'], rendered)
        self.assertIn('for="deal-edition-date"', rendered)
        picker = rendered.split('data-deal-edition-picker', 1)[1].split('</div>', 1)[0]
        self.assertIn('hidden', picker)
        self.assertIn('Select a date to open a brief', picker)
        self.assertIn('id="deal-edition-date"', picker)
        self.assertNotIn('<button', picker)
        self.assertNotIn('Open brief', rendered)
        with self.assertRaises(ValueError):
            deals.brief(issue, '', [{'date': '2026-12-21" onfocus="alert(1)'}])


if __name__ == '__main__':
    unittest.main()
