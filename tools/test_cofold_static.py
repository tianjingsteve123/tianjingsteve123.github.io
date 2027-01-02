"""Public reading contracts when JavaScript or the snapshot fetch is unavailable."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unittest

import render_cofold_static as renderer

PUBLIC = Path(__file__).resolve().parents[1] / 'site/digital-biology/workspace/cofold'


class Markup(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids, self.links, self.metadata, self.text = [], [], {}, []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.append(attrs['id'])
        if tag == 'a':
            self.links.append(attrs)
        if tag == 'meta':
            self.metadata[attrs.get('property', attrs.get('name'))] = attrs.get('content')

    def handle_data(self, data):
        self.text.append(data)


class CofoldStaticReading(unittest.TestCase):
    def test_snapshot_is_substantive_and_visible_without_script(self):
        text = (PUBLIC / 'index.html').read_text()
        snapshot = re.search(r'<!-- static:benchmark -->(.*?)<!-- /static:benchmark -->', text, re.S)[1]
        markup = Markup(snapshot)
        self.assertRegex(snapshot, r'<section id="static-overview"[^>]*>')
        self.assertNotRegex(snapshot, r'<section id="static-overview"[^>]*\bhidden\b')
        for expected in ('OFold-High', 'OpenDDE-v2', '事后并集', 'FoldBench', '蛋白–RNA'):
            self.assertIn(expected, ''.join(markup.text))
        self.assertTrue(any(a['href'] == 'learn-en/' for a in markup.links))
        self.assertTrue(any(a['href'] == 'data/arena.json' for a in markup.links))

    def test_source_atlases_have_fixed_version_links_and_actual_code(self):
        for folder, expected in [('source', 'OpenFold3.run_trunk'), ('af3-source', 'Model.__call__')]:
            with self.subTest(folder=folder):
                text = (PUBLIC / folder / 'index.html').read_text()
                manifest = json.loads((PUBLIC / folder / 'manifest.json').read_text())
                markup = Markup(text)
                self.assertEqual(len(markup.ids), len(set(markup.ids)))
                self.assertIn(expected, ''.join(markup.text))
                self.assertIn('解读边界', ''.join(markup.text))
                self.assertGreater(text.count('class="code-line"'), 60)
                fixed = [a for a in markup.links if a.get('href', '').startswith(
                    manifest['repo'] + '/blob/' + manifest['commit'] + '/')]
                self.assertGreaterEqual(len(fixed), manifest['stats']['files'])
                self.assertIn('time datetime="2027-01-02"', text)
                self.assertIn('og:description', markup.metadata)
                self.assertIn('og:url', markup.metadata)

    def test_renderer_is_current_and_preserves_interactive_targets(self):
        outputs = [renderer.render_workbench(), renderer.render_source('source', 'OpenFold3.run_trunk'),
                   renderer.render_source('af3-source', 'Model.__call__')]
        for path, rendered in outputs:
            self.assertEqual(path.read_text(), rendered, str(path))
        page = (PUBLIC / 'index.html').read_text()
        for identifier in ('pair-shell', 'ranking', 'source-list', 'molecular-viewer'):
            self.assertIn(f'id="{identifier}"', page)


if __name__ == '__main__':
    unittest.main()
