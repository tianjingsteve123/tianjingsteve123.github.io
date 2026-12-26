"""Exercise the post-build reading bar without contacting a media provider."""
from pathlib import Path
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
        self.assertNotIn(site / 'index.html', pages)
        for page in pages:
            with self.subTest(page=page):
                markup = player.decorate(page.read_text(), bar)
                self.assertEqual(player.decorate(markup, bar), markup)
                self.assertEqual(markup.count('id="site-music"'), 1)
                self.assertEqual(markup.count('https://www.youtube.com/watch?v=oU9drlnj71I'), 1)
                self.assertIn('data-music-embed="289076225"', markup)
                if 'http-equiv="Content-Security-Policy"' in markup:
                    self.assertIn('frame-src https://w.soundcloud.com', markup)
                    self.assertIn("media-src 'self' data:", markup)
                    self.assertNotIn('unsafe-inline', markup)
