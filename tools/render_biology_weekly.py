"""Build the daily briefing and retain legacy archives from curated, dated editorial records (stdlib only)."""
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
from brief_editions import edition_navigation, time_label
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
    links = [("weekly", BASE+"#daily", "Technology"), ("deals", BASE+"deals/", "Deals"),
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
        css = [*css, "technology-watch.css", "briefing.css"]
        js = [*js, "technology-watch.js"]
        if canonical == BASE or canonical.startswith(BASE + "daily/"):
            css.insert(1, "deals.css")
            js.append("deals-archive.js")
    if section == "deals":
        css = [*css, "deals-language.css"]
        js = [*js, "deals-language.js"]
    assets = "\n".join([f'<link rel="stylesheet" href="{BASE}{name}?v={stamp(SITE/name)}">' for name in css]
                       + [f'<script defer src="{BASE}{name}?v={stamp(SITE/name)}"></script>' for name in js])
    if section == "courses":
        assets += "\n" + gallery_styles()
    footer = '' if section == "weekly" else '<footer class="foot"><a href="/">← Tianjing Zhang</a><a href="#home">Back to top ↑</a></footer>'
    image = ROOT/("site/assets/demos/digital-biology-illustrated-course.png" if section == "courses"
                  else "site/assets/demos/digital-biology-course-desktop.png")
    image_alt = "The illustrated Digital Biology course: molecular recognition, signaling and research decisions" if section == "courses" else "Digital Biology on desktop"
    page = f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#153d36">
<title>{e(title)} · Tianjing Zhang</title><meta name="description" content="{e(desc)}">
<link rel="alternate" type="application/rss+xml" title="Tianjing Zhang · Notes and briefings" href="/feed.xml">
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


def byline(row):
    return f'<div class="byline">{timetag(row["date"])} <span>· {e(row["publisher"])}</span></div>'


def story(row):
    refs = " ".join(link(ref["url"], ref["label"]) for ref in row["references"])
    return f'''<article class="story"><h3>{e(row["title"])}</h3>
{byline(row)}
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


def comparison(lead, metrics):
    """Use the homepage comparison only if both denominators match this edition."""
    chart = lead.get("homepage_ratios")
    if not chart or len(chart["rows"]) != 2:
        return ""
    data = {item["id"]: item for item in metrics}
    rows = []
    units = set()
    for ident, label_text in chart["rows"].items():
        item = data.get(ident)
        if not item or len(item["series"]) != 2 or [p["label"] for p in item["series"]] != chart["series"]:
            return ""
        baseline, measured = [p["value"] for p in item["series"]]
        if baseline <= 0 or measured <= 0:
            return ""
        ratio = f"{measured / baseline:.2f}×"
        if ratio not in item["title"] or ratio not in lead["title"] + lead["summary"]:
            return ""
        units.add(item["unit"])
        rows.append(f'<a href="#tw-metric-{e(ident)}"><span>{e(label_text)}</span>'
                    f'<span>{measured} ÷ {baseline} ≈</span><strong>{ratio}</strong></a>')
    if len(units) != 1:
        return ""
    first, second = map(e, chart["series"])
    return (f'<div class="lead-comparison"><span>{second} ÷ {first} · {e(units.pop())}</span>'
            + "".join(rows) + '</div>')


def column(lead, rows, metrics):
    # A regular report can lead the day when there is no dated editorial highlight.
    refs = []
    for ref in lead["references"]:
        text = ref["label"]
        if ref.get("date"):
            day = date.fromisoformat(ref["date"])
            text += f' · {day.strftime("%b")} {day.day}'
        refs.append(link(ref["url"], text))
    stories = "\n".join(story(row) for row in rows)
    more = f'<div class="more">{stories}</div>' if stories else ""
    ratios = comparison(lead, metrics)
    takeaway = f'<p class="takeaway">{e(lead["takeaway"])}</p>' if lead.get("takeaway") else ""
    return f'''<section class="track" id="aidd" aria-labelledby="aidd-title">
<article class="story highlight">
<header class="cover">{network() if not ratios else ""}
<h2 id="aidd-title">{TRACKS["aidd"]}</h2>
<h3>{e(lead["title"])}</h3>{ratios}</header>
{byline(lead) if lead.get("publisher") else ""}
<p>{e(lead["summary"])}</p>
{takeaway}
<div class="refs" role="group" aria-label="References">{" ".join(refs)}</div>
</article>
{more}</section>'''


def course_gallery():
    chapter_urls = {row["slug"]: row["url"] for row in read(DATA/"illustrated-course.json")["chapters"]}
    atlas_image = (f'<img src="{BASE}atlas-preview.svg?v={stamp(SITE/"atlas-preview.svg")}" '
                   'width="440" height="342" data-figure="central-dogma" '
                   'alt="Ubiquitin, PDB 1UBQ. The alpha carbons of Phe4 and Thr66 are 4.52 angstroms apart.">')
    cards = [
        ("central-dogma-reference", ATLAS,
         "Molecular atlas", "From DNA", "to drug action",
         f'See how a cell uses DNA to make RNA and then a protein. Rotate ubiquitin in 3D or <a href="{ATLAS}#benchmarks/openbench">compare model benchmarks</a>.',
         atlas_image, "#structure/4-66",
         "Rotate ubiquitin in 3D",
         "#network/protein", "View network"),
        ("receptor-ligand", chapter_urls["receptor-ligand"],
         "Receptor biology", "Receptor–ligand", "interactions",
         "Two molecules can bind equally well to a receptor and still send different signals. What happens between the binding pocket and the cell’s response?",
         chapter_image("receptor-ligand"), "#interactive-lab", "Explore receptor binding models",
         "#interactive-lab", "Binding models"),
        ("techbio-economics", chapter_urls["techbio-economics"],
         "Research decisions", "ML systems and", "TechBio economics",
         "You have a limited budget for testing molecules. Try changing the budget, GPU hours or assay capacity and see when a different selection strategy yields more hits.",
         chapter_image("techbio-economics"), "#interactive-lab", "Explore the research budget model",
         "#interactive-lab", "Budget model"),
    ]
    articles = []
    for ident, url, topic, line1, line2, description, image, image_dest, image_label, dest, label_text in cards:
        articles.append(f'''<article id="{ident}" aria-labelledby="{ident}-title">
<a class="course-art" href="{url}{image_dest}" aria-label="{e(image_label)}">{image}</a>
<p class="course-kicker">{e(topic)}</p>
<h3 class="course-title" id="{ident}-title"><a href="{url}">{e(line1)} <br>{e(line2)}</a></h3>
<p class="course-description">{description}</p>
<div class="course-links"><a class="btn" href="{url}">Open course <span aria-hidden="true">→</span><span class="sr-only"> {e(line1)} {e(line2)}</span></a>
<a class="secondary" href="{url}{dest}">{e(label_text)} <span aria-hidden="true">↗</span></a></div>
</article>''')
    return ('<section class="course-gallery" aria-labelledby="course-gallery-title">'
            '<h2 id="course-gallery-title">Illustrated foundations</h2>'
            '<div class="course-trio">' + "\n".join(articles) + '</div></section>')


SEARCH_DIALOG = """<dialog id="search" aria-labelledby="search-title">
<form method="dialog"><label id="search-title" for="query">Search this issue</label><button aria-label="Close search">×</button></form>
<input type="search" id="query" autocomplete="off" autofocus>
<p role="status"></p><div class="matches"></div></dialog>"""


RESEARCH_READING = '''<section class="research-reading" id="research-reading" aria-labelledby="research-reading-title">
<header><h2 id="research-reading-title">Which decisions could this result change?</h2><p>A new measurement can change which project a team funds or how it develops a drug. These two courses explain how to judge the evidence behind those choices.</p></header>
<ol><li><h3>What the study measured</h3><p>A study can show that a molecule binds to a receptor and still tell us little about its effect on cells, how much reaches the tissue or whether patients benefit.</p><a href="/digital-biology/course/receptor-ligand/#match-the-measurement-to-the-arrow-you-want-to-test">From binding to patient outcomes →</a></li>
<li><h3>What the team learned</h3><p>New evidence might change the shortlist, the prediction model or the policy for choosing the next experiment. How much would a better decision be worth, given the cost of computing, lab work, review and delay?</p><a href="/digital-biology/course/techbio-economics/#experimental-information-has-value-through-the-decisions-it-changes">The value of new evidence →</a></li>
<li><h3>Where AI fits</h3><p>The work changes as teams choose projects, find partners, run trials and move into production. In Deals, I look at the role of AI at each stage and what the evidence means for patients, sales and valuation.</p><a href="/digital-biology/deals/framework/#ai-lifecycle">AI across the drug lifecycle →</a><a href="/digital-biology/deals/framework/#valuation-evidence">How evidence affects valuation →</a></li></ol></section>
'''


def technology_days(issues):
    """Merge overlapping source windows by publication date, never by check date."""
    days = {}
    for issue in issues:
        for row in issue["items"]["aidd"]:
            day = days.setdefault(row["date"], {"reports": [], "metrics": []})
            day["reports"].append(row)
    for issue in sorted(issues, key=lambda item: item["week"], reverse=True):
        lead = issue["highlights"].get("aidd")
        if lead:
            published = max(ref["date"] for ref in lead["references"])
            if published in days:
                days[published].setdefault("lead", (issue["week"], lead))
        # Background, undated observations and standalone historical figures
        # remain available at their original archive URLs.
        for metric in issue.get("technical_metrics", []):
            published = metric.get("source_date")
            if published in days:
                days[published]["metrics"].append(metric)
    if not days:
        raise ValueError("Technology needs at least one dated report")
    return dict(sorted(days.items(), reverse=True))


def render_daily(days, selected, *, current=False):
    day = days[selected]
    reports, metrics = day["reports"], day["metrics"]
    if "lead" in day:
        week, lead = day["lead"]
        origin = f' data-lead-issue="{week}"'
        other = reports
    else:
        lead, *other = reports
        origin = ""
    permalink = f"{BASE}daily/{selected}/"
    count = 1 + len(other)
    navigation = edition_navigation(selected, days, base=BASE + "daily/", latest=BASE, section="technology")
    evidence = f'<a href="#technology-evidence">{len(metrics)} measurement{"s" if len(metrics) != 1 else ""}</a>' if metrics else ""
    reading = RESEARCH_READING if current else ""
    reading_link = '<a href="#research-reading">Reading the results</a>' if current else ""
    watch = ""
    if current:
        catalog = read(DATA / "technology-watchlist.json")
        watch = f'''<details class="watch-index"><summary>Research watch</summary>
{technology_watch.render(catalog)}</details>'''
    body = f'''<div id="weekly"><div id="daily"{origin}>
<header class="daily-heading">
<h1>Technology Daily</h1>
<nav aria-label="In this edition"><a class="date" href="{permalink}" rel="bookmark">{time_label(selected)}</a><a href="#aidd">{count} report{"s" if count != 1 else ""}</a>{evidence}<a href="{"" if current else BASE}#technology-watch">Research watch</a>{reading_link}</nav>
</header>
{navigation}
<div class="tracks" id="sources">{column(lead, other, metrics)}</div>
{technology_watch.render_metrics(metrics)}
{reading}<footer class="daily-footer"><a href="#daily">Back to dates ↑</a></footer>
</div>{watch}</div>
{SEARCH_DIALOG}'''
    return doc(f"Digital Biology · Technology Daily · {label(selected)}", lead["title"],
               BASE if current else permalink, body)


def render_archive(issue, previous=None):
    """Keep the original multi-day editions accessible at existing permalinks."""
    week = issue["week"]
    first, last = (date.fromisoformat(issue[key]) for key in ("coverage_from", "through"))
    if (first.year, first.month) == (last.year, last.month):
        interval = f"{first.strftime('%B')} {first.day}–{last.day}, {last.year}"
    else:
        interval = f"{label(issue['coverage_from'], first.year != last.year)} – {label(issue['through'])}"
    columns = column(issue["highlights"]["aidd"], issue["items"]["aidd"], issue.get("technical_metrics", [])) if issue["items"]["aidd"] else ""
    permalink = BASE+"weeks/"+week+"/"
    older = (f'<a class="older" href="{BASE}weeks/{previous["week"]}/">Previous week · {label(previous["week"])}</a>'
             if previous else "")
    metrics = technology_watch.render_metrics(issue.get("technical_metrics", []))
    evidence_link = '<a href="#technology-evidence">Measurements</a>' if metrics else ''
    background = ('<section class="technology-background" aria-labelledby="background-title"><h2 id="background-title">Earlier evidence revisited</h2><p class="weekly-market-link">These earlier findings provide context for this week’s reports.</p>' + ''.join(story(row) for row in issue.get("prior_background", [])) + '</section>') if issue.get("prior_background") else ''
    technical_dek = issue.get("technology_dek", issue["highlights"].get("aidd", {}).get("summary", "Technical research and reproducibility updates."))
    archive_context = BASE + "deals/context/" + week + "/"
    context_link = (f'<a href="{archive_context}">Market context →</a>'
                    if (DATA / "market-context" / (week + ".json")).exists() else "")
    body = f'''<div id="weekly">
<header class="edition">
<div><span class="date" data-through="{issue["through"]}">{interval}</span><h1>Technology</h1></div>
<p class="dek">{e(technical_dek)}</p></header>
<nav class="weekly-sections" aria-label="Technology briefing"><a href="{BASE}#daily">Daily editions</a><a href="#aidd">Reports</a>{evidence_link}<a href="{BASE}#technology-watch">Research watch</a>{context_link}</nav>
<div class="tracks" id="sources">{columns}</div>
{metrics}
{background}
{older}</div>
{SEARCH_DIALOG}'''
    return doc(f"Digital Biology · Technology · {interval}", technical_dek, permalink, body)


def current_lesson_summary():
    """Publish the approved manifest entry as a regular, directly linked article."""
    manifest = read(SITE / 'course/current.json')
    lesson = manifest['current']
    digest = lesson['content_sha256']
    expected = f'lessons/{lesson["date"]}-{digest[:16]}.html'
    if lesson['approval_status'] != 'approved' or lesson['href'] != expected:
        raise ValueError('Invalid approved lesson reference')
    date.fromisoformat(lesson['date'])
    return (f'<section class="course-entry" aria-labelledby="latest-lesson-title"><div>'
            '<span class="course-kicker">Latest published lesson</span>'
            f'<h2 id="latest-lesson-title">{e(lesson["title"])}</h2>'
            f'<p><time datetime="{e(lesson["date"])}">{e(lesson["date"])}</time> · '
            f'{e(lesson["estimated_minutes"])} min · {e(lesson["pillar"])}</p>'
            f'<p class="lesson-objective">{e(lesson["objective"])}</p></div>'
            f'<div class="lesson-actions"><a href="{BASE}course/{e(lesson["href"])}">Read the full lesson →</a></div></section>')


def courses():
    previews = {name: f"/assets/demos/{name}-poster-preview.webp?v={stamp(ROOT / 'site/assets/demos' / (name + '-poster-preview.webp'))}"
                for name in ("cupotential", "rfd4")}
    body = f'''<div id="courses"><header class="course-heading">
<div><h1>Digital Biology learning paths</h1><p>By Tianjing Zhang</p></div>
<a class="btn" href="{BASE}course/">Open the lesson library →</a></header>
<p>Start here to choose a learning path: molecular foundations, receptor biology or research decisions. The <a href="{BASE}course/">lesson library</a> holds the dated, individual lessons; the <a href="{BASE}workspace/">Workspace</a> holds project results and evidence reviews.</p>
{course_gallery()}
<div id="current-course">{current_lesson_summary()}</div>
<section class="studies" id="research" aria-labelledby="workspace-heading" tabindex="-1">
<h2 id="workspace-heading">Computational studies</h2>
<div class="study-list">
<article><h3><a href="{BASE}rbfe/">OpenMM × cuPotential</a></h3>
<p>The synthetic CPU checks passed. GPU tests still need to show whether cuPotential can speed up relative binding free energy calculations at the same accuracy and convergence.</p>
<a href="/demos/cupotential/?lang=en&amp;mode=workbench&amp;autoplay=0"><img src="{previews["cupotential"]}" alt="" loading="lazy" width="960" height="600">Compare synthetic results →</a></article>
<article><h3><a href="{BASE}workspace/#rfd4">RFD4-Proteina</a></h3>
<p>The official 435M-parameter model fit on a single 16 GB laptop GPU for all 10 runs. A smaller model produced the six designs in the replay.</p>
<a href="/demos/rfd4/"><img src="{previews["rfd4"]}" alt="" loading="lazy" width="960" height="600">Replay the six designs →</a></article>
</div></section>
</div>
<section class="reader" id="reader" hidden><p><a href="#home">← Courses &amp; studies</a></p><h1 tabindex="-1">Digital Biology course</h1><div id="lesson-panel"></div></section>'''
    return doc("Digital Biology learning paths",
               "Choose a Digital Biology learning path, read the latest published lesson, or explore recorded computational studies.",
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
    days = technology_days(issues)
    save(SITE/"index.html", render_daily(days, next(iter(days)), current=True))
    for day in days:
        save(SITE/"daily"/day/"index.html", render_daily(days, day))
    for i, issue in enumerate(issues):
        previous = issues[i+1] if i+1 < len(issues) else None
        save(SITE/"weeks"/issue["week"]/"index.html", render_archive(issue, previous))
    print(f"Built {len(days)} Technology and {len(daily)} Deals daily editions, {len(issues)} archives and courses.")


if __name__=="__main__":
    main()
