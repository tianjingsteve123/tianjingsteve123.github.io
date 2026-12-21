"""Render dated pipeline and investment context without counting it as new deals."""
from datetime import date, datetime
from html import escape
import json
import re
from urllib.parse import urlsplit

BASE = "/digital-biology/deals/"
CONTEXT_BASE = BASE + "context/"
TOPICS = {"pipeline": "Drug pipelines", "investment": "Biotech investment"}


def _date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(value)


def _e(value):
    return escape(str(value), quote=True)


def _time(value):
    day = _date(value)
    return f'<time datetime="{day.isoformat()}">{day:%b} {day.day}, {day.year}</time>'


def _label(value):
    day = _date(value)
    return f"{day:%b} {day.day}, {day.year}"


def _ordered(editions):
    dates = set()
    for issue in editions:
        week = _date(issue["date"])
        start, through = _date(issue["coverage_from"]), _date(issue["through"])
        if week in dates or start > through:
            raise ValueError("Invalid or duplicate market-context coverage")
        dates.add(week)
        for topic in TOPICS:
            for story in issue.get("items", {}).get(topic, []):
                if not start <= _date(story["date"]) <= through:
                    raise ValueError("Context story falls outside its coverage interval")
    return sorted(editions, key=lambda item: (_date(item["through"]), _date(item["date"])), reverse=True)


def _references(rows):
    links = []
    for ref in rows:
        url = ref["url"]
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or not parsed.hostname
                or parsed.username or parsed.password):
            raise ValueError("Context references require public HTTPS URLs")
        label = ref["label"]
        if ref.get("date"):
            label += " · " + _label(ref["date"])
        links.append(f'<a href="{_e(url)}" rel="noreferrer">{_e(label)}</a>')
    return '<div class="context-refs" role="group" aria-label="References">' + "".join(links) + "</div>"


def _daily_index(daily_editions, cutoff=None):
    """Only exact source URLs connect context to a case; names never imply a match."""
    index = {}
    for issue in sorted(daily_editions, key=lambda item: _date(item["date"]), reverse=True):
        day = _date(issue["date"])
        if cutoff is not None and day > cutoff:
            continue
        for row in issue.get("cases", []):
            if cutoff is not None and _date(row["event_date"]) > cutoff:
                continue
            entry = {"date": day.isoformat(), "id": row["id"],
                     "parties": row["parties"]}
            for _, url in row.get("references", []):
                index.setdefault(url, []).append(entry)
    return index


def _daily_links(story, index):
    matches = {}
    for ref in story.get("references", []):
        for entry in index.get(ref["url"], []):
            matches[(entry["date"], entry["id"])] = entry
    if not matches:
        return ""
    links = "".join(
        f'<a href="{BASE}{entry["date"]}/#{_e(entry["id"])}">'
        f'{_e(entry["parties"])} · daily brief {_label(entry["date"])} →</a>'
        for _, entry in sorted(matches.items(), reverse=True))
    return ('<div class="context-daily-links"><span>Also analyzed in the daily archive</span>'
            + links + '</div>')


def _navigation(editions, selected):
    selected_date = selected["date"] if selected else None
    options, links = [], []
    if not selected:
        options.append('<option value="" selected>Select an archived week</option>')
    for issue in editions:
        week = _date(issue["date"]).isoformat()
        url = CONTEXT_BASE + week + "/"
        coverage = f'{_label(issue["coverage_from"])} – {_label(issue["through"])}'
        active = " selected" if week == selected_date else ""
        options.append(f'<option value="{url}"{active}>Week of {_label(week)} · through {_label(issue["through"])}</option>')
        shown = '<span class="context-shown">Shown</span>' if week == selected_date else ""
        links.append(f'<li><div><strong>Week of {_time(week)}</strong>{shown}<small>Coverage: {coverage}</small></div>'
                     f'<div class="context-archive-topics"><a href="{url}#pipeline">Drug pipelines</a>'
                     f'<a href="{url}#investment">Biotech investment</a></div></li>')
    return f'''<nav class="context-archive" aria-label="Historical pipeline and investment context">
<form data-deal-context-picker hidden>
<div><label for="deal-context-week">Historical context</label>
<select id="deal-context-week" name="context">{"".join(options)}</select></div>
<div><label for="deal-context-topic">Section</label><select id="deal-context-topic" name="topic">
<option value="pipeline">Drug pipelines</option><option value="investment">Biotech investment</option>
</select></div><button type="submit">Open context</button></form>
<details><summary>All context archives ({len(editions)})</summary><ul>{"".join(links)}</ul></details>
</nav>'''


def _story(story, index):
    evidence = (f'<span class="context-evidence">{_e(story["evidence_type"])}</span>'
                if story.get("evidence_type") else "")
    return f'''<section class="context-story">
<div class="context-byline">{_time(story["date"])}<span>{_e(story["publisher"])}</span>{evidence}</div>
<h4>{_e(story["title"])}</h4><p>{_e(story["summary"])}</p>
{_daily_links(story, index)}{_references(story["references"])}</section>'''


def _topic(topic, issue, index):
    lead = issue.get("highlights", {}).get(topic)
    highlight = ""
    if lead:
        highlight = (f'<div class="context-highlight"><h4>{_e(lead["title"])}</h4>'
                     f'<p>{_e(lead["summary"])}</p>'
                     f'<p class="context-takeaway"><strong>Reading the evidence.</strong> {_e(lead["takeaway"])}</p>'
                     + _references(lead["references"]) + '</div>')
    stories = "".join(_story(story, index) for story in issue.get("items", {}).get(topic, []))
    return (f'<section class="context-topic" id="{topic}" aria-labelledby="context-{topic}-title" tabindex="-1">'
            f'<header><span class="context-topic-code">{"01" if topic == "pipeline" else "02"} / Historical context</span>'
            f'<h3 id="context-{topic}-title">{TOPICS[topic]}</h3></header>'
            + highlight + stories + '</section>')


def _render_edition(issue, editions, index):
    coverage = _time(issue["coverage_from"]) + " – " + _time(issue["through"])
    return f'''<section class="deal-context" id="market-context" aria-labelledby="market-context-title" data-context-date="{_e(issue["date"])}">
<header class="context-mast"><p class="context-kicker">Research &amp; capital context</p>
<h2 id="market-context-title">Pipelines &amp; investment</h2>
<p class="context-coverage">Coverage: {coverage} <span>Archived week of {_time(issue["date"])}</span></p>
<p class="context-summary">{_e(issue["summary"])}</p>
<p class="context-count-note">These historical context entries are not added to the daily transaction count. Original dates and evidence remain attached to each entry.</p></header>
{_navigation(editions, issue)}
<nav class="context-jump" aria-label="Context sections"><a href="#pipeline">Drug pipelines ↓</a><a href="#investment">Biotech investment ↓</a></nav>
<div class="context-columns">{"".join(_topic(topic, issue, index) for topic in TOPICS)}</div></section>'''


def load_snapshot(issue, folder):
    """Read an explicit immutable context revision for a dated transaction page."""
    if "context_snapshot" not in issue:
        raise ValueError("Dated deal pages require an explicit context_snapshot (or null)")
    key = issue["context_snapshot"]
    if key is None:
        return []
    if not isinstance(key, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key):
        raise ValueError("Invalid context snapshot identifier")
    snapshot = json.loads((folder / (key + ".json")).read_text(encoding="utf-8"))
    _ordered([snapshot])
    if _date(snapshot["through"]) > _date(issue["date"]):
        raise ValueError("A context snapshot cannot contain future coverage")
    return [snapshot]


def render(editions, cutoff_date, daily_editions, frozen_context=None):
    """Embed the latest completed context available to this daily edition."""
    ordered = _ordered(editions)
    cutoff = _date(cutoff_date)
    candidates = ordered if frozen_context is None else _ordered(frozen_context)
    if frozen_context is not None and any(_date(issue["through"]) > cutoff for issue in candidates):
        raise ValueError("A context snapshot cannot contain future coverage")
    eligible = [issue for issue in candidates if _date(issue["through"]) <= cutoff]
    if not eligible:
        empty_topics = "".join(
            f'<section class="context-topic" id="{key}"><h3>{title}</h3>'
            f'<p>No archived context coverage was complete by {_label(cutoff)}.</p></section>'
            for key, title in TOPICS.items())
        return ('<section class="deal-context" id="market-context" aria-labelledby="market-context-title">'
                '<h2 id="market-context-title">Pipelines &amp; investment</h2>'
                '<p class="context-count-note">Context is separate from the daily transaction count.</p>'
                + _navigation(ordered, None) + '<div class="context-columns">' + empty_topics + '</div></section>')
    return _render_edition(eligible[0], ordered, _daily_index(daily_editions, cutoff))


def publish(contexts, site, doc, save, daily_editions):
    """Keep every context edition's original full text and references reachable."""
    ordered = _ordered(contexts)
    # Standalone archives may link to later analysis of the same exact source.
    # Link labels show the daily edition date; no later case text is imported.
    index = _daily_index(daily_editions)
    for issue in ordered:
        week = _date(issue["date"]).isoformat()
        title = "Pipelines & investment · week of " + _label(week)
        mast = (f'<header class="context-page-mast"><a href="{BASE}">← Daily BD &amp; VC deals</a>'
                f'<p class="context-kicker">Context archive</p><h1>{_e(title)}</h1>'
                '<p>Original research and investment coverage, with links to related daily analysis where the source matches.</p></header>')
        page = doc(title, issue["summary"], CONTEXT_BASE + week + "/",
                   mast + _render_edition(issue, ordered, index), section="deals")
        save(site / "deals" / "context" / week / "index.html", page)
