"""Build the public weekly briefing from curated, dated editorial records (stdlib only)."""
from datetime import date
from hashlib import sha256
from html import escape
import json
from pathlib import Path
from urllib.parse import urlsplit

import biology_deals
import deal_framework
import deal_essays
import deal_i18n
import technology_watch
from illustrated_course import chapter_image, gallery_styles

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "editorial/digital-biology"
SITE = ROOT / "site/digital-biology"
BASE = "/digital-biology/"
ATLAS = BASE + "course/central-dogma/"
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
    def optional_date(value, field):
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError(f"{field} must be an ISO date or null")
        try:
            return date.fromisoformat(value)
        except ValueError as error:
            raise ValueError(f"{field} must be an ISO date or null") from error

    def check_observation_dates(row, source_date, reviewed, context):
        if source_date is not None and reviewed is not None and source_date > reviewed:
            raise ValueError(f"{context}: source date is after the issue check")
        for field in ("checked_on", "discovered_on"):
            observed = optional_date(row.get(field), f"{context} {field}")
            if observed is None:
                continue
            if source_date is not None and observed < source_date:
                raise ValueError(f"{context}: {field} is before the source date")
            if reviewed is not None and observed > reviewed:
                raise ValueError(f"{context}: {field} is after the issue check")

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
    # The catalog is an editorial watchlist, not a public link directory.
    landing_pages = {
        item["url"].rstrip("/") for track in catalog.values()
        for group in ("sources", "watchlist", "channels") for item in track.get(group, [])
    }
    weeks = set()
    for issue in issues:
        start = date.fromisoformat(issue["week"])
        cutoff = date.fromisoformat(issue["through"])
        coverage_from = date.fromisoformat(issue["coverage_from"])
        reviewed = optional_date(issue.get("checked_on"), "Issue checked_on")
        if start.weekday() != 0 or not 0 <= (cutoff-start).days <= 6 or start in weeks:
            raise ValueError("Invalid or duplicate weekly edition date")
        if coverage_from > cutoff:
            raise ValueError("The monitoring interval must end on or after its start date")
        if not any(issue["items"].values()):
            raise ValueError("An edition needs at least one verified story")
        weeks.add(start)
        if set(issue["items"]) != set(TRACKS) or not issue["dek"].strip():
            raise ValueError("An edition needs a lead and all three sections")
        beats = {key for key, rows in issue["items"].items() if rows}
        if set(issue.get("highlights", {})) != beats:
            raise ValueError(f"{start}: write one weekly highlight for each active topic")
        for name, lead in issue["highlights"].items():
            if not all(lead.get(field, "").strip() for field in ("title", "summary", "takeaway")):
                raise ValueError(f"{name}: explain the news and its significance")
            if not lead.get("references"):
                raise ValueError(f"{name}: missing dated evidence")
            for ref in lead["references"]:
                link(ref["url"], ref["label"])
                if not ref["label"].strip() or ref["url"].rstrip("/") in landing_pages:
                    raise ValueError(f"{name}: cite a specific article or record")
                source_date = date.fromisoformat(ref["date"])
                if not coverage_from <= source_date <= cutoff:
                    raise ValueError(f"{name}: highlight citation outside this issue")
                check_observation_dates(ref, source_date, reviewed, f"{name} highlight citation")
        citations = set()
        for name, rows in issue["items"].items():
            for row in rows:
                if not row["source_id"] or not row["publisher"] or not row["title"] or not row["summary"]:
                    raise ValueError(f"{name}: incomplete story")
                source_date = date.fromisoformat(row["date"])
                if not coverage_from <= source_date <= cutoff or not row["references"]:
                    raise ValueError(f"{name}: unreferenced story or date outside this edition")
                check_observation_dates(row, source_date, reviewed, f"{name} story")
                for ref in row["references"]:
                    link(ref["url"], ref["label"])
                first = row["references"][0]["url"]
                if first in citations:
                    raise ValueError(f"Duplicate lead reference: {first}")
                citations.add(first)
        for metric in issue.get("technical_metrics", []):
            source_date = optional_date(metric.get("source_date"), "Technical metric source_date")
            if source_date is not None and source_date > cutoff:
                raise ValueError("Technical metric source date is after the issue coverage")
            check_observation_dates(metric, source_date, reviewed, "Technical metric")
        for row in issue.get("prior_background", []):
            source_date = optional_date(row.get("date"), "Prior background date")
            if source_date is None or source_date >= coverage_from:
                raise ValueError("Prior background source date must precede the coverage window")
            check_observation_dates(row, source_date, reviewed, "Prior background")


def header(section):
    links = [("weekly", BASE+"#weekly", "Technology"), ("deals", BASE+"deals/", "Deals"),
             ("workspace", BASE+"workspace/", "Workspace"), ("courses", BASE+"courses/", "Courses")]
    active = ' aria-current="page"'
    nav = "".join(f'<a href="{path}"{active if section == key else ""}>{name}</a>'
                  for key, path, name in links)
    search = '''<button type="button" id="find" hidden aria-label="Search this issue" aria-haspopup="dialog">
<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg></button>''' if section == "weekly" else ""
    return f'''<a class="skip" href="#main">Skip to content</a>
<header class="mast"><div class="shell bar">
<a class="brand" href="{BASE}"><svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
<path d="M4 3c10 1 6 17 16 18M20 3C10 4 14 20 4 21M7 5h10M9 8h6M9 16h6M7 19h10"/></svg>Digital Biology</a><a class="author" href="/" aria-label="TZ — Tianjing Zhang home"><span>Tianjing Zhang</span><b aria-hidden="true">TZ</b></a>
<nav class="nav" aria-label="Digital Biology">{nav}</nav>{search}</div></header>
<div class="shell">'''


def doc(title, desc, canonical, body, section="weekly"):
    css = {"courses": ["course-bridge.css", "weekly.css"], "weekly": ["weekly.css"],
           "deals": ["weekly.css", "deals.css"]}[section]
    js = {"courses": ["course-bridge.js", "courses.js"],
          "weekly": ["weekly.js"], "deals": ["deals-archive.js"]}[section]
    if canonical == deal_framework.BASE:
        css = [*css, "deal-framework.css"]
    elif canonical.startswith(deal_essays.BASE):
        css = ["weekly.css", "deal-essays.css"]
        if 'class="clinical-overview"' in body:
            css.append("clinical-top10.css")
        js = []
    elif section == "deals":
        css = [*css, "deal-map.css", "deal-context.css"]
        js = [*js, "deal-map.js", "deal-context.js"]
        if canonical == biology_deals.BASE:
            css.append("deal-essays.css")
    elif section == "weekly":
        css = [*css, "technology-watch.css"]
        js = [*js, "technology-watch.js"]
    if section == "deals":
        css = [*css, "deals-language.css"]
        js = [*js, "deals-language.js"]
    assets = "\n".join([f'<link rel="stylesheet" href="{BASE}{name}?v={stamp(SITE/name)}">' for name in css]
                       + [f'<script defer src="{BASE}{name}?v={stamp(SITE/name)}"></script>' for name in js])
    if canonical in (BASE, BASE+"courses/"):
        assets += "\n" + gallery_styles()
    footer = '' if section == "weekly" else '<footer class="foot"><a href="/">← Tianjing Zhang</a><a href="#home">Back to top ↑</a></footer>'
    image = ROOT/("site/assets/demos/digital-biology-illustrated-course.png" if canonical == BASE
                  else "site/assets/demos/digital-biology-course-desktop.png")
    image_alt = "The illustrated Digital Biology course: molecular recognition, signaling and research decisions" if canonical == BASE else "Desktop edition of Digital Biology Weekly"
    page = f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#153d36">
<title>{e(title)} · Tianjing Zhang</title><meta name="description" content="{e(desc)}">
<link rel="canonical" href="{ORIGIN}{canonical}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website"><meta property="og:locale" content="en_US">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{ORIGIN}{canonical}">
<meta property="og:image" content="{ORIGIN}/assets/demos/{image.name}?v={stamp(image)}"><meta property="og:image:alt" content="{e(image_alt)}">
<meta name="twitter:card" content="summary_large_image">
{assets}</head><body id="home" class="page-{section}">{header(section)}
<main id="main" tabindex="-1">{body}</main>
{footer}</div></body></html>
'''
    return deal_i18n.decorate(page) if section == "deals" else page


def story(row):
    refs = " ".join(link(ref["url"], ref["label"]) for ref in row["references"])
    return f'''<article class="story"><h3>{e(row["title"])}</h3>
<div class="byline">{timetag(row["date"])} <span>· {e(row["publisher"])}</span></div>
<p>{e(row["summary"])}</p><div class="refs" role="group" aria-label="References">{refs}</div></article>'''


def network():
    return '''<svg class="network" viewBox="0 0 228 200" aria-hidden="true">
<defs><radialGradient id="atom" cx="33%" cy="26%"><stop stop-color="#f3fff7"/><stop offset="1" stop-color="#94d5b9"/></radialGradient></defs>
<g stroke="#aff6d2" fill="none" stroke-width="1.6">
<path d="M28 93 131 26 207 116 101 172Z M131 26 101 172"/>
<path opacity=".3" stroke-dasharray="3 4" d="M28 93 207 116M0 57 229 99M58 194 175 7"/>
<circle cx="131" cy="26" r="22" opacity=".4"/><circle cx="101" cy="172" r="22" opacity=".4"/></g>
<g fill="url(#atom)"><circle cx="28" cy="93" r="8"/><circle cx="131" cy="26" r="10"/>
<circle cx="207" cy="116" r="8"/><circle cx="101" cy="172" r="10"/></g></svg>'''


def column(key, lead, rows):
    refs = []
    for ref in lead["references"]:
        day = date.fromisoformat(ref["date"])
        refs.append(link(ref["url"], f'{ref["label"]} · {day.strftime("%b")} {day.day}'))
    stories = "\n".join(story(row) for row in rows)
    return f'''<section class="track" id="{key}" aria-labelledby="{key}-title">
<article class="story highlight">
<header class="cover">{network() if key == "aidd" else ""}
<h2 id="{key}-title">{TRACKS[key]}</h2>
<h3>{e(lead["title"])}</h3></header>
<p>{e(lead["summary"])}</p>
<p class="takeaway">{e(lead["takeaway"])}</p>
<div class="refs" role="group" aria-label="References">{" ".join(refs)}</div>
</article>
<div class="more">{stories}</div></section>'''


def course_gallery(home):
    """Use the same three course entries on the landing page and in the catalog."""
    chapter_urls = {row["slug"]: row["url"] for row in read(DATA/"illustrated-course.json")["chapters"]}
    atlas_image = (f'<img src="{BASE}atlas-preview.svg?v={stamp(SITE/"atlas-preview.svg")}" '
                   'width="440" height="342" data-figure="central-dogma" '
                   'alt="Ubiquitin, PDB 1UBQ. The alpha carbons of Phe4 and Thr66 are 4.52 angstroms apart.">')
    cards = [
        ("molecular-atlas" if home else "central-dogma-reference", ATLAS,
         "Molecular atlas", "From DNA", "to drug action",
         "Trace the path from DNA to RNA to protein. Change a codon, explore a folded protein in 3D and see how drugs act on cells.",
         atlas_image, "#structure/4-66" if home else "#benchmarks/openbench",
         "Rotate ubiquitin in 3D" if home else "Compare model benchmarks",
         "#network/protein", "View network"),
        ("receptor-ligand", chapter_urls["receptor-ligand"],
         "Receptor biology", "Receptor–ligand", "interactions",
         "Follow a ligand from a binding pocket to a cellular response. Compare molecules that bind equally well but send different signals.",
         chapter_image("receptor-ligand"), "#interactive-lab", "Explore receptor binding models",
         "#interactive-lab", "Binding models"),
        ("techbio-economics", chapter_urls["techbio-economics"],
         "Research decisions", "ML systems and", "TechBio economics",
         "Choose which molecules to test. Vary the budget, GPU hours and assay capacity to see when a different strategy yields more hits.",
         chapter_image("techbio-economics"), "#interactive-lab", "Explore the research budget model",
         "#interactive-lab", "Budget model"),
    ]
    heading, level = ("h1", "h2") if home else ("h2", "h3")
    articles = []
    for ident, url, topic, line1, line2, description, image, image_dest, image_label, dest, label_text in cards:
        articles.append(f'''<article id="{ident}" aria-labelledby="{ident}-title">
<a class="course-art" href="{url}{image_dest}" aria-label="{e(image_label)}">{image}</a>
<p class="course-kicker">{e(topic)}</p>
<{level} class="course-title" id="{ident}-title"><a href="{url}">{e(line1)} <br>{e(line2)}</a></{level}>
<p class="course-description">{e(description)}</p>
<div class="course-links"><a class="btn" href="{url}">Open course <span aria-hidden="true">→</span><span class="sr-only"> {e(line1)} {e(line2)}</span></a>
<a class="secondary" href="{url}{dest}">{e(label_text)} <span aria-hidden="true">↗</span></a></div>
</article>''')
    title = "Interactive courses" if home else "Illustrated foundations"
    return (f'<section class="course-gallery" aria-labelledby="course-gallery-title">'
            f'<{heading} id="course-gallery-title">{title}</{heading}>'
            '<div class="course-trio">' + "\n".join(articles) + '</div></section>')


def illustrated_feature():
    return course_gallery(True) + f'''
<div class="learning-connections"><a href="{BASE}courses/">Today’s focused lesson <span aria-hidden="true">→</span></a>
<a href="{BASE}deals/">Apply the course to daily BD &amp; VC deals <span aria-hidden="true">→</span></a>
<a href="#weekly">Read the technology briefing <span aria-hidden="true">↓</span></a></div>'''


def render_issue(issue, current, previous=None):
    week = issue["week"]
    first, last = (date.fromisoformat(issue[key]) for key in ("coverage_from", "through"))
    if (first.year, first.month) == (last.year, last.month):
        interval = f"{first.strftime('%B')} {first.day}–{last.day}, {last.year}"
    else:
        interval = f"{label(issue['coverage_from'], first.year != last.year)} – {label(issue['through'])}"
    title = "Digital Biology · Technology"
    beats = [key for key in ("aidd",) if issue["items"][key]]
    columns = "\n".join(column(key, issue["highlights"][key], issue["items"][key]) for key in beats)
    short = {"aidd": "AI discovery", "pipeline": "Pipelines", "investment": "Investment"}
    jumps = "".join(f'<a href="#{key}"><span aria-hidden="true">{n:02d}</span>{short[key]}</a>'
                    for n,key in enumerate(beats,1))
    jump_nav = f'<nav class="jump" aria-label="Weekly topics">{jumps}<a class="jump-top" href="#home" aria-label="Back to top"><span>Top</span>↑</a></nav>' if len(beats)>1 else ""
    permalink = BASE+"weeks/"+week+"/"
    older = (f'<a class="older" href="{BASE}weeks/{previous["week"]}/">Previous week · {label(previous["week"])}</a>'
             if previous else "")
    date_text = (f'<a class="date" href="{permalink}" rel="bookmark" aria-label="Permanent link for {interval}">{interval}</a>'
                 if current else f'<span class="date">{interval}</span>')
    heading = "h2" if current else "h1"
    tracker = technology_watch.render(read(DATA / "technology-watchlist.json")) if current else ""
    metrics = technology_watch.render_metrics(issue.get("technical_metrics", [])) if issue.get("technical_metrics") else ""
    evidence_link = '<a href="#technology-evidence">Evidence in numbers</a>' if metrics else ''
    background = ('<section class="technology-background" aria-labelledby="background-title"><h2 id="background-title">Earlier evidence revisited</h2><p class="weekly-market-link">Original dates are retained; these are background findings, not new announcements in this issue.</p>' + ''.join(story(row) for row in issue.get("prior_background", [])) + '</section>') if issue.get("prior_background") else ''
    technical_dek = issue.get("technology_dek", issue["highlights"].get("aidd", {}).get("summary", "Technical research and reproducibility updates."))
    archive_context = BASE + "deals/context/" + week + "/"
    context_link = (archive_context if (DATA / "market-context" / (week + ".json")).exists() else BASE + "deals/")
    body = f'''{illustrated_feature() if current else ""}<div id="weekly">
<header class="edition">
<div>{date_text}<{heading}>Technology</{heading}><p class="weekly-cadence">Daily research briefing · Archived by week</p></div>
<p class="dek">{e(technical_dek)}</p></header>
<p class="weekly-market-link">Clinical and capital research now lives in <a href="{context_link}">Deals →</a></p>
<nav class="weekly-sections" aria-label="Technology briefing">{evidence_link}<a href="#aidd">Research notes</a><a href="{'' if current else BASE}#technology-watch">Research watch</a></nav>
{metrics}
{jump_nav}
<div class="tracks" id="sources">{columns}</div>
{background}
{tracker}
{older}</div>
<dialog id="search" aria-labelledby="search-title">
<form method="dialog"><label id="search-title" for="query">Search this issue</label><button aria-label="Close search">×</button></form>
<input type="search" id="query" autocomplete="off" autofocus>
<p role="status"></p><div class="matches"></div></dialog>'''
    return doc("Digital Biology · Illustrated course, research and deals" if current else f'{title} · {label(week)}',
               'Interactive courses and a daily-updated technology briefing on structure prediction, protein design, simulation, scientific agents, antibody developability and laboratory automation.' if current else technical_dek,
               BASE if current else permalink,body)


def courses():
    body = f'''<div id="courses"><header class="course-heading">
<div><h1>Digital Biology Open Course</h1><p>Created by Tianjing Zhang</p></div>
<a class="btn" href="{BASE}course/">Browse all lessons →</a></header>
<div id="current-course"></div>
{course_gallery(False)}
<section class="studies" id="research" aria-labelledby="workspace-heading" tabindex="-1">
<h2 id="workspace-heading">Computational studies</h2>
<div class="study-list">
<article><h3><a href="{BASE}rbfe/">OpenMM × cuPotential</a></h3>
<p>Can cuPotential speed up relative binding free energy calculations at matched accuracy and convergence? Synthetic CPU checks passed. GPU validation is pending.</p>
<a href="/demos/cupotential/?lang=en&amp;mode=workbench&amp;autoplay=0"><img src="/assets/demos/cupotential-poster-preview.jpg" alt="" loading="lazy" width="960" height="600">Compare synthetic results →</a></article>
<article><h3><a href="{BASE}workspace/#rfd4">RFD4-Proteina</a></h3>
<p>The official 435M-parameter model completed 10 runs on a single 16 GB laptop GPU. The replay shows six designs from a smaller model.</p>
<a href="/demos/rfd4/"><img src="/assets/demos/rfd4-poster-preview.jpg" alt="" loading="lazy" width="960" height="600">Replay the six designs →</a></article>
</div></section>
</div>
<section class="reader" id="reader" hidden><p><a href="#home">← Courses &amp; studies</a></p><h1 tabindex="-1">Digital Biology course</h1><div id="lesson-panel"></div></section>'''
    return doc("Digital Biology courses and studies",
               "Read the latest lesson and explore the RFD4-Proteina and OpenMM × cuPotential projects in the Digital Biology Workspace.",
               BASE+"courses/", body, section="courses")


def save(path, value):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(value, encoding="utf-8")


def main():
    catalog = read(DATA/"sources.json")
    issues = sorted((read(p) for p in (DATA/"issues").glob("*.json")),key=lambda row:row["week"],reverse=True)
    if not issues:
        raise ValueError("Missing weekly edition")
    validate(catalog, issues)
    daily = biology_deals.load_deals(DATA / "deals")
    essays = deal_essays.load(DATA / "deal-essays")
    biology_deals.publish(daily, SITE, doc, save, essays=essays)
    deal_essays.publish(essays, SITE, doc, save)
    deal_framework.publish(DATA, SITE, doc, save)
    save(SITE/"courses/index.html", courses())
    for i, issue in enumerate(issues):
        previous = issues[i+1] if i+1 < len(issues) else None
        if i == 0:
            save(SITE/"index.html", render_issue(issue, True, previous))
        save(SITE/"weeks"/issue["week"]/"index.html", render_issue(issue, False, previous))
    print(f"Built {len(issues)} weekly and {len(daily)} daily edition(s) plus courses.")


if __name__=="__main__":
    main()
