"""Guard the distinction between venture rounds, deal terms and course analysis."""
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest

import biology_deals as deals

ROOT = Path(__file__).resolve().parents[1]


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

    def test_course_links_are_fixed_and_analysis_is_escaped(self):
        issue = deepcopy(self.latest)
        issue['cases'][0]['course_lens']['evidence_gate'] = '<script>alert(1)</script>'
        self.load_one(issue)
        rendered = deals.brief(issue, '')
        self.assertIn('&lt;script&gt;', rendered)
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


if __name__ == '__main__':
    unittest.main()
