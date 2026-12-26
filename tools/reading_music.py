"""Add the existing music bar only to top-level reading pages in the Pages artifact."""
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / "site"
SECTIONS = ("computer-science", "digital-biology", "research", "coffee", "luv-sic")
START = "<!-- reading music -->"
END = "<!-- /reading music -->"
EXTRA = '''<a class="music-pick" href="https://www.youtube.com/watch?v=oU9drlnj71I"
            target="_blank" rel="noopener noreferrer" lang="zh-CN"
            aria-label="肖琳熙《感官过载（R&amp;B 氛围版）》在 YouTube 新窗口收听">感官过载<span> · 肖琳熙</span> ↗</a>'''


def asset(site, name):
    return f'/{name}?v={sha256((site / name).read_bytes()).hexdigest()[:12]}'


def bar(site):
    home = (site / "index.html").read_text()
    section = re.search(r'<aside class="site-music".*?</aside>', home, re.S)
    if not section or home.count('id="site-music"') != 1:
        raise ValueError("Expected one music player on the homepage")
    markup = section[0].replace('<aside ', '<aside hidden translate="no" ', 1)
    markup = markup.replace(' · Nujabes &amp; Shing02', '<span class="music-credit"> · Nujabes &amp; Shing02</span>')
    close = '<button class="site-music-button" type="button" data-music-close'
    if markup.count(close) != 1:
        raise ValueError("Missing player close control")
    markup = markup.replace(close, EXTRA + '\n      ' + close)
    return (f'{START}\n<link rel="stylesheet" href="{asset(site, "reading-music.css")}">\n'
            f'{markup}\n<script defer src="{asset(site, "site-music.js")}"></script>\n{END}')


def decorate(text, player):
    """Keep existing CSP restrictions and allow only the homepage's widget origin."""
    def allow_widget(match):
        rules = match[1]
        if 'frame-src ' not in rules:
            rules += "; frame-src https://w.soundcloud.com"
        else:
            rules = rules.replace("frame-src 'none'", "frame-src https://w.soundcloud.com")
        # The browser checks its autoplay policy with a tiny local silence probe.
        if 'media-src ' not in rules:
            rules += "; media-src 'self' data:"
        return match[0].replace(match[1], rules)

    text = re.sub(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)"', allow_widget, text)
    if START in text:
        text = re.sub(re.escape(START) + '.*?' + re.escape(END), lambda _: player, text, flags=re.S)
    else:
        if text.count('</body>') != 1 or 'id="site-music"' in text:
            raise ValueError("Unexpected player or body markup")
        text = text.replace('</body>', player + '\n</body>')
    return text


def destinations(site):
    for section in SECTIONS:
        for page in sorted((site / section).rglob("index.html")):
            # Keep the independently published course library byte-for-byte intact.
            if (site / "digital-biology/course") not in page.parents:
                yield page


def install(site):
    player = bar(site)
    for page in destinations(site):
        html = page.read_text()
        updated = decorate(html, player)
        if updated != html:
            page.write_text(updated)


if __name__ == "__main__":
    install(ROOT)
