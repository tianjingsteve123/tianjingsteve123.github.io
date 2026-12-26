"""Exercise the post-build reading bar without contacting a media provider."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import reading_music as player


class ReadingMusicTests(unittest.TestCase):
    def test_player_and_destinations(self):
        site = player.ROOT
        home = (site / 'index.html').read_text()
        self.assertIn(player.asset(site, 'site-music.js')[1:], home)
        self.assertNotIn('oU9drlnj71I', home)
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
                self.assertNotIn('oU9drlnj71I', markup)
                self.assertNotIn('肖琳熙', markup)
                self.assertEqual(markup.count('data-local-play'), 1)
                self.assertIn('残像音阶 / M3mo', markup)
                self.assertIn('data-reading-track hidden', markup)
                self.assertIn('data-music-embed="289076225"', markup)
                if 'http-equiv="Content-Security-Policy"' in markup:
                    self.assertIn('frame-src https://w.soundcloud.com', markup)
                    self.assertIn("media-src 'self' data:", markup)
                    self.assertNotIn('unsafe-inline', markup)

    def test_preview_and_published_source(self):
        page = """<meta http-equiv="Content-Security-Policy" content="default-src 'self'; media-src 'none'; frame-src 'none'"><body></body>"""
        with TemporaryDirectory() as folder:
            site = Path(folder)
            path = site / (player.TRACK + '.m4a')
            path.parent.mkdir(parents=True)
            path.touch()
            preview = player.second_track(site)
            self.assertNotIn('data-track-src', preview)
            self.assertIn('data-local-file', preview)
            result = player.decorate(page, preview)
            self.assertIn("media-src 'self' data: blob:;", result)
            self.assertIn("default-src 'self';", result)
            path.write_bytes(b'test-only fingerprint')
            published = player.second_track(site)
            self.assertIn(f'data-track-src="{player.asset(site, player.TRACK + ".m4a")}"', published)
            self.assertNotIn('data-local-file', published)
            self.assertNotIn('blob:', player.decorate(page, published))

