"""Public entry point, model pairing and public-only asset boundaries."""
import hashlib
import json
from pathlib import Path
import re
import unittest

SITE = Path(__file__).resolve().parents[1] / "site"
ROOT = SITE / "digital-biology/workspace"
PUBLIC = ROOT / "cofold"


class Workbench(unittest.TestCase):
    def test_workspace_entries(self):
        markup = (ROOT / 'index.html').read_text()
        self.assertEqual(markup.count('aria-labelledby="cofold-title"'), 1)
        self.assertIn('class="project-title" href="/digital-biology/workspace/cofold/"', markup)
        self.assertNotIn('cyclic-title', markup)
        self.assertEqual(markup.count('#cyclic-evidence'), 1)
        self.assertIn('#cyclic-evidence', markup.split('function rfd4()')[1].split('</article>')[0])
        self.assertIn('digital-bio/tree/main/rfd4-proteina', markup)

    def test_browser_assets(self):
        page = (PUBLIC / 'index.html').read_text()
        for src in re.findall(r'<script src="([^"]+)"', page):
            self.assertTrue((PUBLIC / src).is_file())
        for path in list(PUBLIC.glob('*.js')) + [PUBLIC / 'index.html'] + list((PUBLIC/'data').glob('*.json')):
            self.assertNotRegex(path.read_text(), r"(?:127\.0\.0\.1|localhost|/Users/|chatgpt\.com|/api/|launch\.command)")
        cases = json.loads((PUBLIC / 'data/cases.json').read_text())['cases']
        self.assertEqual(len(cases), 10)
        self.assertEqual({c['id'] for c in cases}, {p.stem for p in (PUBLIC / 'data').glob('*.pdb')})
        for c in cases:
            digest = hashlib.sha256((PUBLIC / 'data' / (c['id'] + '.pdb')).read_bytes()).hexdigest()
            self.assertEqual(digest, c['sha256'])

    def test_benchmark_snapshot(self):
        a = json.loads((PUBLIC / 'data/arena.json').read_text())
        ranks = a['tracking']['rows']
        self.assertEqual([r['rank'] for r in ranks], [1,2,3,4,5])
        self.assertEqual(len({r['lineage'] for r in ranks}), 5)
        self.assertEqual(set(a['models']), set(json.loads((PUBLIC / 'data/cutoffs.json').read_text())))
        self.assertEqual(a['tracking']['targets'], len(a['rows']))
        for entry in ranks:
            i = a['models'].index(entry['id'])
            values = [r[entry['mode']][i] for r in a['rows'] if r[entry['mode']][i] is not None]
            self.assertEqual(entry['n'], len(values))
            self.assertAlmostEqual(entry['mean_dockq'], sum(values) / len(values), places=10)
        f = json.loads((PUBLIC / 'data/foldbench.json').read_text())
        self.assertEqual(sum(len(t['rows']) for t in f['tasks']), 1193)
