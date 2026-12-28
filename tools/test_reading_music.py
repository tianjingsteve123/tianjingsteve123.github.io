"""Exercise the post-build reading bar without contacting a media provider."""
import re
import unittest

import reading_music as player


class ReadingMusicTests(unittest.TestCase):
    def test_player_and_destinations(self):
        site = player.ROOT
        home = (site / 'index.html').read_text()
        self.assertIn(player.asset(site, 'site-music.js')[1:], home)
        self.assertNotIn('data-luv-select', home)
        self.assertIn('data-music-embed="289076225"', home)
        bar = player.bar(site)
        pages = list(player.destinations(site))
        self.assertIn(site / 'computer-science/index.html', pages)
        self.assertIn(site / 'digital-biology/deals/index.html', pages)
        self.assertNotIn(site / 'digital-biology/course/index.html', pages)
        self.assertNotIn(site / 'digital-biology/pairformer-zh/index.html', pages)
        self.assertNotIn(site / 'index.html', pages)
        for page in pages:
            with self.subTest(page=page):
                markup = player.decorate(page.read_text(), bar)
                self.assertEqual(player.decorate(markup, bar), markup)
                self.assertEqual(markup.count('id="site-music"'), 1)
                self.assertNotIn('data-local-file', markup)
                self.assertNotIn('data-local-play', markup)
                self.assertEqual(markup.count('data-luv-select'), 1)
                self.assertEqual(markup.count('id="luv-choices"'), 1)
                self.assertIn('data-music-embed="289076225"', markup)
                if 'http-equiv="Content-Security-Policy"' in markup:
                    self.assertIn('frame-src https://w.soundcloud.com', markup)
                    self.assertIn("media-src 'self' data:", markup)
                    self.assertNotIn('unsafe-inline', markup)

    def test_implicit_body_in_standalone_notebook(self):
        bar = player.bar(player.ROOT)
        page = '<!doctype html><html><title>Note</title><main>Text</main></html>'
        result = player.decorate(page, bar)
        self.assertEqual(result, page.replace('</html>', bar + '\n</html>'))
        self.assertEqual(player.decorate(result, bar), result)
        for broken in (page + '</html>', '<html><body>Broken</html>', '<main>Fragment</main>'):
            with self.assertRaises(ValueError):
                player.decorate(broken, bar)

    def test_catalog_links_are_ordinary_pages(self):
        bar = player.bar(player.ROOT)
        self.assertNotIn("<iframe", bar)
        self.assertNotIn("<audio", bar)
        self.assertNotIn('type="file"', bar)
        self.assertIn('aria-controls="luv-choices" aria-expanded="false"', bar)
        self.assertIn('aria-controls="luv-parts"', bar)
        self.assertIn('aria-controls="luv-remixes"', bar)
        self.assertIn('id="luv-remixes" lang="en" hidden', bar)
        groups = re.findall(r'<div id="luv-(?:parts|remixes)"[^>]*>(.*?)</div>', bar, re.S)
        self.assertEqual(len(groups), 2)
        for group, expected in zip(groups, [
            [1361503702, 1361503704, 1361503714, 1361503707, 1361503710, 1361503706],
            [1361503703, 1361503705, 1361503715, 1361503708, 1361503711, 1361503709],
        ]):
            links = re.findall(r'href="https://music[.]apple[.]com/us/song/([0-9]+)"', group)
            self.assertEqual(list(map(int, links)), expected)
            self.assertEqual(group.count('target="_blank" rel="noopener noreferrer"'), 6)

    def test_tight_policy_needs_no_new_streaming_origins(self):
        page = """<meta http-equiv="Content-Security-Policy" content="default-src 'self'; media-src 'none'; frame-src 'none'"><body></body>"""
        result = player.decorate(page, player.bar(player.ROOT))
        self.assertIn("media-src 'self' data:;", result)
        self.assertIn("default-src 'self';", result)
        self.assertNotIn("blob:", result)
        self.assertNotIn("music.apple.com", result.split('<body>')[0])
