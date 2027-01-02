"""Check homepage media priorities, image fallbacks and Gallery streams before deploy."""
from base64 import b64encode
from decimal import Decimal
from hashlib import sha256
from html import unescape
from pathlib import Path
import json
import re
import unittest


SITE = Path(__file__).resolve().parents[1] / "site"
HOME = (SITE / "index.html").read_text()


class MediaTests(unittest.TestCase):
    def test_media_bootstrap_and_cache_keys(self):
        # The inline script must run before CSS and deferred navigation.
        source = re.search(r'<script id="entry-media">(.*?)</script>', HOME, re.S)
        self.assertIsNotNone(source)
        self.assertLess(source.start(), HOME.index('rel="stylesheet"'))
        digest = b64encode(sha256(source[1].encode()).digest()).decode()
        self.assertIn(f"script-src 'self' 'sha256-{digest}';", HOME)
        for path in ("workspace-feature.css", "demo-motion.js", "site-navigation.js"):
            expected = sha256((SITE / path).read_bytes()).hexdigest()[:12]
            self.assertIn(f'"{path}?v={expected}"', HOME)

        card = "assets/og-card.jpg"
        version = sha256((SITE / card).read_bytes()).hexdigest()[:12]
        self.assertIn(f'property="og:image" content="https://tianjingsteve123.github.io/{card}?v={version}"', HOME)

    def test_personal_profile(self):
        profile = HOME.split('id="profile"', 1)[1].split('</section>', 1)[0]
        self.assertNotIn('class="role"', profile)
        # Check the full document, including metadata, alternate panels and
        # role descriptions split across inline spans or HTML entities.
        plain = " ".join(unescape(re.sub(r"<[^>]+>", " ", HOME)).split())
        retired = r"(?i)developer relations manager|digital biology at nvidia"
        self.assertNotRegex(plain, retired)
        self.assertNotRegex(unescape(HOME), retired)
        self.assertNotRegex(profile, r"(?i)\bNVIDIA\b")
        self.assertIn('href="https://www.linkedin.com/in/', profile)
        data = HOME.split('<script type="application/ld+json">', 1)[1].split('</script>', 1)[0]
        person = next(item for item in json.loads(data)['@graph'] if item['@type'] == 'Person')
        self.assertNotIn('jobTitle', person)
        self.assertNotIn('worksFor', person)

    def test_section_media(self):
        self.assertRegex(HOME, r'<link id="portrait"[^>]*media="not all"')
        workspace = HOME.split('id="workspace"', 1)[1].split('</section>', 1)[0]
        self.assertIn('data-workspace-directory', workspace)
        fallback = workspace.split('<noscript>', 1)[1].split('</noscript>', 1)[0]
        self.assertEqual(fallback.count('data-demo-video='), 3)
        self.assertNotIn('<video', workspace.replace(fallback, ''))
        self.assertNotIn('data-lead', workspace)
        for section, lead in (("research", "protein-design"), ("writing", "luv-sic"),
                              ("gallery", "days-off")):
            with self.subTest(section=section):
                html = HOME.split(f'<section class="section" id="{section}"', 1)[1].split("</section>", 1)[0]
                self.assertIn(f'id="{lead}" data-lead>', html)
                for video in re.findall(r"<video\b[^>]*>", html):
                    self.assertIn('preload="none"', video)
                    self.assertIn('data-poster="', video)
                    self.assertNotIn('autoplay', video)

    def test_song_pickers_follow_the_chapter_files(self):
        tracks = re.findall(r'<track kind="chapters" src="([^"]+)"', HOME)
        selectors = re.findall(r'<div class="song-picker" hidden>(.*?)</select>', HOME, re.S)
        self.assertEqual(len(tracks), 2)
        self.assertEqual(len(tracks), len(selectors))
        for track, selector in zip(tracks, selectors):
            expected = []
            for timestamp, title in re.findall(r'^(\d+:\d+:\d+\.\d+) --> .*\n(.+)$',
                                               (SITE / track).read_text(), re.M):
                h, m, s = timestamp.split(":")
                expected.append((int(h) * 3600 + int(m) * 60 + Decimal(s), title))
            choices = re.findall(r'<option value="([\d.]+)">\d+:\d+ · ([^<]+)</option>', selector)
            self.assertTrue(expected)
            self.assertEqual([(Decimal(t), title) for t, title in choices], expected)

    def test_gallery_previews(self):
        pictures = re.findall(r'assets/gallery/days-off/([\w-]+)\.avif\?v=', HOME)
        self.assertTrue(pictures)
        for name in pictures:
            for suffix in ("avif", "webp"):
                path = f"assets/gallery/days-off/{name}.{suffix}"
                digest = sha256((SITE / path).read_bytes()).hexdigest()
                self.assertIn(path + "?v=" + digest[:12], HOME)
        css = (SITE / "workspace-feature.css").read_text()
        for url in re.findall(r'data-poster="([^"]+)"', HOME):
            self.assertIn(url, css)
            path, digest = url.split("?v=")
            self.assertEqual(sha256((SITE / path).read_bytes()).hexdigest()[:12], digest)

    def test_gallery_renditions(self):
        playlists = re.findall(r'src="(assets/gallery/hls/[^"]+/start.m3u8)"', HOME)
        self.assertTrue(playlists)
        for path in playlists:
            with self.subTest(playlist=path):
                master = SITE / path
                variants = re.findall(r"^[^#\s].*\.m3u8$", master.read_text(), re.M)
                self.assertEqual(len(variants), 2)
                clocks = []
                for variant in variants:
                    file = master.parent / variant
                    playlist = file.read_text()
                    original = (file.parent / "index.m3u8").read_text()
                    times = lambda s: [float(t) for t in re.findall(r"#EXTINF:([\d.]+),", s)]
                    clocks.append(times(playlist))
                    self.assertAlmostEqual(sum(clocks[-1]), sum(times(original)), places=5)
                    self.assertLessEqual(clocks[-1][0], times(original)[0])
                    parts = re.findall(r"^[^#\s].*\.mp4$", playlist, re.M)
                    self.assertEqual(len(parts), len(clocks[-1]))
                    self.assertIn('#EXT-X-MAP:URI="init.mp4"', playlist)
                    for part in ["init.mp4", *parts]:
                        self.assertGreater((file.parent / part).stat().st_size, 0)
                self.assertEqual(*clocks)
