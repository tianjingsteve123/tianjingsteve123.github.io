"""Published lesson references and source-browser navigation integrity."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import json
import unittest

SITE=Path(__file__).resolve().parents[1]/'site'
ROOT=SITE/'digital-biology/workspace/cofold'

class Links(HTMLParser):
    def __init__(self,text):
        super().__init__();self.ids=set();self.refs=[];self.feed(text)
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if 'id' in attrs:self.ids.add(attrs['id'])
        for key in ('href','src'):
            if attrs.get(key):self.refs.append(attrs[key])

class Lessons(unittest.TestCase):
    def test_internal_links_and_fragments(self):
        for page in ROOT.rglob('index.html'):
            parsed=Links(page.read_text())
            for ref in parsed.refs:
                u=urlsplit(ref)
                if u.scheme or u.netloc:continue
                path=unquote(u.path)
                target=(SITE/path.lstrip('/')) if path.startswith('/') else (page.parent/path if path else page)
                if target.is_dir():target=target/'index.html'
                self.assertTrue(target.is_file(),f'{page.relative_to(ROOT)} -> {ref}')
                if u.fragment and target.suffix=='.html':
                    self.assertIn(unquote(u.fragment),Links(target.read_text()).ids,f'{page} -> {ref}')

    def test_symbol_identity_and_code_extent(self):
        for atlas in ('source','af3-source'):
            m=json.loads((ROOT/atlas/'manifest.json').read_text())
            keys=[s['key'] for s in m['symbols']]
            self.assertEqual(len(keys),len(set(keys)))
            available=set(keys)
            for f in m['files']:
                row=json.loads((ROOT/atlas/'files'/(f['id']+'.json')).read_text())
                lines=row['source'].splitlines()
                self.assertEqual(len(lines),f['lines'])
                for fn in row['functions']:
                    self.assertIn(fn['key'],available)
                    self.assertIn('def '+fn['name'],lines[fn['line']-1])
                    self.assertEqual(fn['source'].splitlines()[-1],lines[fn['end']-1])
                    for call in fn['calls']:
                        if 'target' in call:self.assertIn(call['target'],available)
            self.assertTrue(any(f['annotated'] for f in m['files']))

    def test_overloads_reach_the_implementation(self):
        m=json.loads((ROOT/'source/manifest.json').read_text())
        defs=[s for s in m['symbols'] if s['name']=='split_feats_by_id']
        self.assertEqual(len({s['key'] for s in defs}),len(defs))
        self.assertEqual(max(s['line'] for s in defs),next(s['line'] for s in defs if '@L' not in s['key']))

    def test_architecture_has_all_modules(self):
        html=(ROOT/'architecture/index.html').read_text()
        self.assertEqual(html.count('class="module-hotspot"'),13)
        for text in ('Conformer generation','Input embedder','Pairformer','置信度头的 4 层','Looped Transformer'):
            self.assertIn(text,html)
        self.assertNotIn('{{',html)
        for term in ('/Users/tianjingz/','wemol','WeMol'):
            self.assertNotIn(term,html)

    def test_bilingual_chapters_and_language_switches(self):
        for slug in ('architecture','server-guide','openfold3-guide','model-walkthrough','evaluation','runtime','training-audit','learn'):
            zh=(ROOT/slug/'index.html').read_text()
            en=(ROOT/(slug+'-en')/'index.html').read_text()
            self.assertIn('<html lang="zh-CN">',zh)
            self.assertIn('<html lang="en">',en)
            self.assertIn('href="../'+slug+'-en/"',zh)
            self.assertIn('href="../'+slug+'/"',en)
            self.assertGreater(len(en),1000)
        self.assertEqual((ROOT/'architecture-en/index.html').read_text().count('class="module-hotspot"'),13)

    def test_training_audit_preserves_version_boundaries(self):
        for slug in ('training-audit','training-audit-en'):
            text=(ROOT/slug/'index.html').read_text()
            for version in ('Protenix-v1','Protenix-v2','Boltz-1','Boltz-2','OpenDDE-v1','OpenDDE-v2','IntelliFold-v1','IntelliFold-v2','Chai-1'):
                self.assertIn(version,text)
            for term in ('proprietary','denoising_criterion','20-step','95 GiB','OpenBind-0'):
                self.assertIn(term,text)

if __name__=='__main__':unittest.main()
