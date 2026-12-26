"""Add the existing music bar only to top-level reading pages in the Pages artifact."""
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / "site"
SECTIONS = ("computer-science", "digital-biology", "research", "coffee", "luv-sic")
START = "<!-- reading music -->"
END = "<!-- /reading music -->"
TRACK = "assets/music/ganguan-guozai"


def asset(site, name):
    return f'/{name}?v={sha256((site / name).read_bytes()).hexdigest()[:12]}'


def second_track(site):
    # Only a deliberately published file enables the track for all readers.
    name = next((TRACK + ext for ext in ('.mp3', '.m4a', '.wav')
                 if (site / (TRACK + ext)).is_file() and (site / (TRACK + ext)).stat().st_size), None)
    source = f' data-track-src="{asset(site, name)}"' if name else ''
    chooser = '' if name else '<input type="file" accept="audio/*" data-local-file hidden>'
    return f'''<div class="reading-track" lang="zh-CN" data-reading-track hidden>
        <button type="button" data-local-play{source} aria-label="播放《感官过载》">
          <span class="site-music-icon" aria-hidden="true"></span>
          <span class="reading-title"><strong>感官过载<span class="music-credit"> · 残像音阶 / M3mo</span></strong>
            <span class="site-music-status" data-local-hint hidden>选择本机音频</span>
          </span>
        </button>
        {chooser}
        <span class="site-music-status" data-local-status role="status" hidden></span>
      </div>'''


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
    markup = markup.replace(close, second_track(site) + '\n      ' + close)
    return (f'{START}\n<link rel="stylesheet" href="{asset(site, "reading-music.css")}">\n'
            f'{markup}\n<script defer src="{asset(site, "site-music.js")}"></script>\n{END}')


def decorate(text, player):
    """Keep the widget isolated and restrict local object URLs to media."""
    def allow_widget(match):
        rules = match[1]
        if 'frame-src ' not in rules:
            rules += "; frame-src https://w.soundcloud.com"
        else:
            rules = rules.replace("frame-src 'none'", "frame-src https://w.soundcloud.com")
        # data: is the silence probe. blob: is only needed for local previews.
        sources = "'self' data:" + (" blob:" if 'data-local-file' in player else "")
        if 'media-src ' not in rules:
            rules += "; media-src " + sources
        else:
            def allow_media(directive):
                tokens = directive[0].split()
                if "'none'" in tokens:
                    tokens.remove("'none'")
                return ' '.join(dict.fromkeys(tokens + sources.split()))
            rules = re.sub(r'\bmedia-src [^;]*', allow_media, rules)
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
            if (site / "digital-biology/course") not in page.parents and page != site / "digital-biology/pairformer-zh/index.html":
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

