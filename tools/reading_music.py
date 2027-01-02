"""Add the existing music bar only to top-level reading pages in the Pages artifact."""
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / "site"
SECTIONS = ("computer-science", "digital-biology", "research", "coffee", "luv-sic")
START = "<!-- reading music -->"
END = "<!-- /reading music -->"
# Catalog page IDs, paired in listening order. These are ordinary destinations,
# so opening the chooser makes no media requests.
LUV_PARTS = (
    ("Luv(sic)",          1361503702, "12″ Remix",         1361503703),
    ("Luv(sic) pt2",      1361503704, "Acoustica",         1361503705),
    ("Luv(sic.) pt3",     1361503714, "Ta-ku Remix",       1361503715),
    ("Luv(sic) pt4",      1361503707, "LASTorder Remix",   1361503708),
    ("Luv(sic) pt5",      1361503710, "Jumpster Remix",    1361503711),
    ("Grand Finale",      1361503706, "Uyama Hiroto Remix", 1361503709),
)


def asset(site, name):
    return f'/{name}?v={sha256((site / name).read_bytes()).hexdigest()[:12]}'


def luv_choices():
    def links(offset):
        return '\n'.join(
            f'<a href="https://music.apple.com/us/song/{part[offset + 1]}" '
            f'target="_blank" rel="noopener noreferrer" aria-describedby="luv-provider">'
            f'<span>{number:02d}</span> {part[offset]}</a>'
            for number, part in enumerate(LUV_PARTS, 1)
        )

    return f'''<div class="luv-picker" lang="zh-CN">
        <button type="button" data-luv-select aria-controls="luv-choices" aria-expanded="false">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
            <path d="M2 4h15M2 9h7M2 14h5M14 15V8l4 1"/><ellipse cx="12" cy="15.5" rx="2" ry="1.7"/>
          </svg>选曲
        </button>
        <div id="luv-choices" role="group" aria-label="Luv(sic) Hexalogy" hidden>
          <div class="luv-head">Luv(sic) Hexalogy</div>
          <div class="luv-groups">
            <button type="button" data-luv-group aria-pressed="true" aria-controls="luv-parts">六部曲</button>
            <button type="button" data-luv-group aria-pressed="false" aria-controls="luv-remixes">混音版</button>
          </div>
          <div id="luv-parts" lang="en">{links(0)}</div>
          <div id="luv-remixes" lang="en" hidden>{links(2)}</div>
          <div id="luv-provider">在 Apple Music 中打开</div>
        </div>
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
    markup = markup.replace(close, luv_choices() + '\n      ' + close)
    return (f'{START}\n<link rel="stylesheet" href="{asset(site, "reading-music.css")}">\n'
            f'{markup}\n<script defer src="{asset(site, "site-music.js")}"></script>\n{END}')


def decorate(text, player):
    """Allow the existing SoundCloud widget and its local silence probe."""
    def allow_widget(match):
        rules = match[1]
        if 'frame-src ' not in rules:
            rules += "; frame-src https://w.soundcloud.com"
        else:
            rules = rules.replace("frame-src 'none'", "frame-src https://w.soundcloud.com")
        sources = "'self' data:"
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
        # A standalone notebook can omit both optional body tags. In that
        # case insert at the document end, still rejecting ambiguous markup.
        end = '</body>'
        if not re.search(r'</?body\b', text, re.I) and text.rstrip().endswith('</html>'):
            end = '</html>'
        if text.count(end) != 1 or 'id="site-music"' in text:
            raise ValueError("Unexpected player or body markup")
        text = text.replace(end, player + '\n' + end)
    return text


def destinations(site):
    for section in SECTIONS:
        for page in sorted((site / section).rglob("index.html")):
            # Keep the independently published course library byte-for-byte intact.
            if (site / "digital-biology/course") not in page.parents and (site / "digital-biology/workspace/cofold") not in page.parents and page not in (
                site / "digital-biology/pairformer-zh/index.html",
                site / "digital-biology/ai-discovered-zh/index.html",
                site / "digital-biology/biomni-swarm-zh/index.html",
                site / "digital-biology/workspace/wanwu-e265/index.html",
                site / "digital-biology/workspace/research-2027/index.html",
                site / "digital-biology/workspace/anticancer-molecules-72/index.html",
                site / "digital-biology/workspace/ai-pharma-infrastructure-2027/index.html",
                site / "digital-biology/deals/analysis/ai-pharma-infrastructure-2027/index.html",
                site / "digital-biology/deals/analysis/jpm27/index.html",
                site / "digital-biology/workspace/cofold/index.html",
                site / "digital-biology/deals/analysis/wanwu-e265/index.html",
            ):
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
