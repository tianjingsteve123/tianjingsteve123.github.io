"""Build the public weekly briefing from curated, dated editorial records (stdlib only)."""
from datetime import date
from hashlib import sha256
from html import escape
import json
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "editorial/digital-biology"
SITE = ROOT / "site/digital-biology"
BASE = "/digital-biology/"
ORIGIN = "https://tianjingsteve123.github.io"
TRACKS = {"aidd": "AI drug discovery", "pipeline": "Drug pipelines", "investment": "Biotech investment"}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def e(value):
    return escape(str(value), quote=True)


def link(url, label):
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError(f"Expected a public HTTPS link: {url}")
    return f'<a href="{e(url)}" rel="noreferrer">{e(label)}</a>'


def stamp(path):
    return sha256(path.read_bytes()).hexdigest()[:12]


def label(day, year=True):
    value = date.fromisoformat(day)
    return f"{value.strftime('%B')} {value.day}" + (f", {value.year}" if year else "")


def timetag(day):
    return f'<time datetime="{day}">{label(day, False)}</time>'


def validate(catalog, issues):
    if list(catalog) != list(TRACKS):
        raise ValueError("Expected the three editorial tracks in reading order")
    all_sources = set()
    for name, track in catalog.items():
        if len(track["sources"]) != 3:
            raise ValueError(f"{name}: select three websites")
        for src in track["sources"] + track.get("watchlist", []):
            link(src["url"], src["name"])
            if not src["why"] or not src["access"] or src["id"] in all_sources:
                raise ValueError("Each source needs a distinct ID and editorial purpose")
            if src.get("access_url"):
                link(src["access_url"], "Access details")
            for url in src["updates_urls"]:
                link(url, "Updates")
            all_sources.add(src["id"])
        if {row["platform"] for row in track["channels"]} != {"X","LinkedIn","Google News"}:
            raise ValueError(f"{name}: missing a discovery platform")
        for row in track["channels"]:
            link(row["url"], row["name"])
    weeks = set()
    for issue in issues:
        start = date.fromisoformat(issue["week"])
        cutoff = date.fromisoformat(issue["through"])
        coverage_from = date.fromisoformat(issue["coverage_from"])
        if start.weekday() != 0 or not 0 <= (cutoff-start).days <= 6 or start in weeks:
            raise ValueError("Invalid or duplicate weekly edition date")
        if coverage_from > cutoff:
            raise ValueError("The monitoring interval must end on or after its start date")
        if not any(issue["items"].values()):
            raise ValueError("An edition needs at least one verified story")
        weeks.add(start)
        if set(issue["items"]) != set(TRACKS) or not issue["dek"].strip():
            raise ValueError("An edition needs a lead and all three sections")
        citations = set()
        for name, rows in issue["items"].items():
            for row in rows:
                if not row["source_id"] or not row["publisher"] or not row["title"] or not row["summary"]:
                    raise ValueError(f"{name}: incomplete story")
                if not coverage_from <= date.fromisoformat(row["date"]) <= cutoff or not row["references"]:
                    raise ValueError(f"{name}: unreferenced story or date outside this edition")
                for ref in row["references"]:
                    link(ref["url"], ref["label"])
                first = row["references"][0]["url"]
                if first in citations:
                    raise ValueError(f"Duplicate lead reference: {first}")
                citations.add(first)


def header():
    return f'''<a class="skip" href="#main">Skip to content</a><div class="shell">
<header class="mast"><div class="brand"><a href="/"><svg viewBox="0 0 38 22" width="38" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M4 5v12M8 10v2M14 6v10M19 4v14M24 6v10M30 10v2M34 5v12" opacity=".55"/><path d="M1 3c8 0 10 16 18 16S29 3 37 3M1 19c8 0 10-16 18-16s10 16 18 16" stroke-width="2"/></svg>Tianjing Zhang</a></div>
<nav class="nav" aria-label="Workspace"><a href="{BASE}#home">This week</a><a href="{BASE}#sources">Sources</a><a href="{BASE}#research">Workspace</a><a href="{BASE}editions/">Archive</a><a data-course-link href="{BASE}course/lessons/current.html">Course</a></nav></header>'''


def doc(title, desc, canonical, body, interactive=False):
    scripts = ""
    if interactive:
        scripts = "\n".join(f'<script defer src="{BASE}{name}?v={stamp(SITE/name)}"></script>' for name in ["course-bridge.js", "weekly.js", "local-notes.js"])
    image = ROOT/"site/assets/demos/digital-biology-course-desktop.png"
    return f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<title>{e(title)} · Tianjing Zhang</title><meta name="description" content="{e(desc)}">
<link rel="canonical" href="{ORIGIN}{canonical}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:locale" content="en_US">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{ORIGIN}{canonical}">
<meta property="og:image" content="{ORIGIN}/assets/demos/{image.name}?v={stamp(image)}"><meta property="og:image:alt" content="Desktop edition of Digital Biology Weekly">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="{BASE}course-bridge.css?v={stamp(SITE/'course-bridge.css')}">
<link rel="stylesheet" href="{BASE}weekly.css?v={stamp(SITE/'weekly.css')}">
{scripts}</head><body id="home">{header()}
<main id="main" tabindex="-1">{body}</main>
<footer class="foot"><a href="/">← Tianjing Zhang</a><a href="#home">Back to top ↑</a></footer></div></body></html>
'''


def story(row, *, compact=False):
    refs = " ".join(link(ref["url"], ref["label"]) for ref in row["references"])
    byline = f'''<div class="byline">{timetag(row["date"])} <span>· {e(row["publisher"])}</span></div>'''
    title = e(row["title"])
    body = f'''<p>{e(row["summary"])}</p><div class="refs" role="group" aria-label="References">{refs}</div>'''
    if compact:
        return f'<article class="story"><details><summary><h3>{title}</h3></summary>{byline}{body}</details></article>'
    return f'<article class="story">{byline}<h3>{title}</h3>{body}</article>'


def column(key, rows):
    content = story(rows[0])
    if len(rows) > 1:
        rest = "\n".join(story(row, compact=True) for row in rows[1:])
        content += f'<div class="more">{rest}</div>'
    return f'<section class="track" id="{key}" aria-labelledby="{key}-title"><h2 id="{key}-title">{TRACKS[key]}</h2>{content}</section>'


def source_list(rows):
    sites = []
    for row in rows:
        access = e(row["access"])
        if row.get("access_url"):
            access += " " + link(row["access_url"], "Access details")
        sites.append(f'<li>{link(row["url"],row["name"])} <span>{e(row["why"])}</span> <small class="source-access">{access}</small></li>')
    return '<ul>' + "".join(sites) + '</ul>'


def directory(catalog):
    summaries = {
        "aidd": "Compare molecular models, evaluation methods, and research from AI labs.",
        "pipeline": "Track trial endpoints, recruitment, and the targets each drug acts on.",
        "investment": "Follow funding rounds, venture portfolios, and how investors value new drugs.",
    }
    groups = []
    for key, track in catalog.items():
        sites = source_list(track["sources"])
        watchlist = ""
        if track.get("watchlist"):
            watchlist = f'<h3>{e(track["watch_label"])}</h3>' + source_list(track["watchlist"])
        channels = "".join(f'<li>{link(row["url"],row["name"])} <small>({e(row["platform"])})</small></li>' for row in track["channels"])
        preview = " · ".join(e(row["name"]) for row in track["sources"])
        groups.append(f'''<details><summary><span>{TRACKS[key]}
<span class="source-focus">{e(summaries[key])}</span>
<span class="source-preview">{preview}</span></span></summary>
<h3>Websites</h3>{sites}{watchlist}<h3>Discovery channels</h3><ul>{channels}</ul></details>''')
    return '<section class="resources" id="sources"><h2>Sources &amp; channels</h2><div class="directory">'+"\n".join(groups)+'</div></section>'


def render_issue(issue, catalog, current):
    week = issue["week"]
    first, last = (date.fromisoformat(issue[key]) for key in ("coverage_from", "through"))
    if (first.year, first.month) == (last.year, last.month):
        interval = f"{first.strftime('%B')} {first.day}–{last.day}, {last.year}"
    else:
        interval = f"{label(issue['coverage_from'], first.year != last.year)} – {label(issue['through'])}"
    title = "Digital Biology Weekly"
    beats = [key for key in TRACKS if issue["items"][key]]
    columns = "\n".join(column(key,issue["items"][key]) for key in beats)
    short = {"aidd": "AI discovery", "pipeline": "Pipelines", "investment": "Investment"}
    jumps = " ".join(f'<a href="#{key}">{short[key]}</a>' for key in beats)
    jump_nav = f'<nav class="jump" aria-label="Weekly topics">{jumps}</nav>' if len(beats) > 1 else ""
    secondary = f'''<section class="lower" aria-label="Lessons and studies">
<div id="current-course"><h2>Digital Biology course</h2><p><a href="{BASE}course/lessons/current.html">Read the current lesson</a></p></div>
<section class="studies" id="research" aria-labelledby="workspace-heading" tabindex="-1">
<span class="course-kicker">Computational studies</span>
<h2 id="workspace-heading"><a href="{BASE}workspace/">Digital Biology Workspace <span aria-hidden="true">→</span></a></h2>
<p>The official 435M-parameter <a href="{BASE}workspace/#rfd4">RFD4-Proteina model</a> completed all 10 runs on a single 16 GB laptop GPU.</p>
<p>The <a href="{BASE}rbfe/">OpenMM × cuPotential study</a> tests whether cuPotential can speed up relative binding free energy (RBFE) calculations at matched accuracy and convergence. Synthetic CPU checks passed. GPU validation across multiple ligand pairs is pending.</p>
<div class="study-demos"><h3>Interactive demos</h3>
<p><a href="/demos/cupotential/?lang=en&amp;mode=workbench&amp;autoplay=0">OpenMM comparison</a> · Explore synthetic data.</p>
<p><a href="/demos/rfd4/">RFD4-Proteina replay</a> · See six designs from a smaller model.</p></div>
</section></section>'''
    reader = f'''<section class="reader" id="reader" hidden><p><a href="#home">← This week</a></p><h1 tabindex="-1">Digital Biology course</h1><div id="lesson-panel"></div></section>'''
    body = f'''<div id="weekly"><header class="edition"><h1>{title}</h1><p class="date">{interval}</p><p class="dek">{e(issue["dek"])}</p>{jump_nav}</header>
<div class="tracks">{columns}</div>{directory(catalog) if current else '<p><a href="/digital-biology/#sources">Current sources and channels</a></p>'}
{secondary if current else ''}</div>{reader if current else ''}'''
    if current:
        body += '<details id="local-notes" hidden><summary>My saved notes</summary></details>'
    return doc(title if current else f'{title} · {label(week)}',issue["dek"],BASE if current else BASE+"weeks/"+week+"/",body,current)


def save(path, value):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(value, encoding="utf-8")


def main():
    catalog = read(DATA/"sources.json")
    issues = sorted((read(p) for p in (DATA/"issues").glob("*.json")),key=lambda row:row["week"],reverse=True)
    if not issues:
        raise ValueError("Missing weekly edition")
    validate(catalog, issues)
    save(SITE/"index.html", render_issue(issues[0],catalog,True))
    for issue in issues:
        save(SITE/"weeks"/issue["week"]/"index.html",render_issue(issue,catalog,False))
    rows = "".join(f'<li><a href="{BASE}weeks/{x["week"]}/">{label(x["week"])}</a> · {e(x["dek"])}</li>' for x in issues)
    body = f'<header class="edition"><h1>Weekly editions</h1></header><section class="resources"><ul>{rows}</ul><p><a href="{BASE}archive/">Earlier industry briefs</a></p></section>'
    save(SITE/"editions/index.html",doc("Weekly editions","Weekly coverage of AI drug discovery, clinical pipelines, and biotech investment.",BASE+"editions/",body))
    print(f"Built {len(issues)} weekly edition(s) and the archive index.")


if __name__=="__main__":
    main()
