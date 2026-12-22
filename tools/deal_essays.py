"""Source-backed long reads. Essays never enter a dated transaction ledger."""
from datetime import date
from html import escape
import json
import re
from urllib.parse import urlsplit

BASE = "/digital-biology/deals/analysis/"
INDEX = "/digital-biology/deals/#analysis"


def _link(label, url):
    parts = urlsplit(url)
    if (not label.strip() or parts.scheme != "https" or not parts.hostname or
            parts.username or parts.password or not parts.path.strip("/")):
        raise ValueError("Use a labeled public HTTPS reference")
    return f'<a rel="noreferrer" href="{escape(url)}">{escape(label)}</a>'


def load(folder):
    essays, seen = [], set()
    for path in sorted(folder.glob("*.json")):
        row = json.loads(path.read_text(encoding="utf-8"))
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", path.stem):
            raise ValueError("Invalid essay slug")
        row["slug"] = path.stem
        date.fromisoformat(row["date"])
        for field in ("title", "topic", "summary", "lead", "decision", "source_title"):
            if not row.get(field, "").strip():
                raise ValueError(f"Missing {field} in {path.name}")
        key = "".join(row["source_title"].casefold().split())
        if key in seen:
            raise ValueError("Duplicate source essay")
        seen.add(key)
        if row.get("category") not in ("clinical", "investment"):
            raise ValueError("Choose clinical or investment for this essay")
        if row.get("source_url"):
            _link(row["source_title"], row["source_url"])
        if not row.get("sections"):
            raise ValueError("Missing essay sections")
        anchors = {"main", "home", "analysis", "decision"}
        for item in row["sections"]:
            anchor = item["id"]
            if anchor in anchors or not re.fullmatch(r"[a-z][a-z0-9-]*", anchor):
                raise ValueError("Invalid or duplicate section anchor")
            anchors.add(anchor)
            if not all(item.get(k) for k in ("title", "nav", "paragraphs", "references")):
                raise ValueError("Each section needs a heading, analysis and evidence")
            for ref in item["references"]:
                _link(*ref)
        essays.append(row)
    return sorted(essays, key=lambda row: row["date"], reverse=True)


def _time(row):
    day = date.fromisoformat(row["date"])
    return f'<time datetime="{day}">{day:%b} {day.day}, {day.year}</time>'


def listing(essays, count):
    groups = []
    for category, title, context, action in (
            ("clinical", "Clinical evidence", "pipeline", "Pipeline updates"),
            ("investment", "Investment analysis", "investment", "Capital updates")):
        rows = [row for row in essays if row["category"] == category]
        items = "".join(f'<li><a href="{BASE}{row["slug"]}/">{escape(row["title"])}</a></li>'
                        for row in rows)
        groups.append(f'<div><h3>{title}</h3><ul>{items}</ul>'
                      f'<a class="essay-context" href="#{context}">{action} ↓</a></div>')
    return f'''<nav class="essay-shelf" id="analysis" aria-label="Explore deals and analysis" tabindex="-1">
<div><h3>Transactions</h3>
<a href="#deal-map">Deal map &amp; comparison</a>
<a href="#deal-list">Read all {count} {"cases" if count != 1 else "case"}</a>
<a class="essay-context" href="/digital-biology/deals/framework/">How we analyze deals →</a></div>
{"".join(groups)}</nav>'''


def _table(table):
    heads = table["head"]
    rows = []
    for values in table["rows"]:
        if len(values) != len(heads):
            raise ValueError("Each observation must align with the evidence headers")
        cells = "".join(f'<td>{escape(value)}</td>' for value in values[1:])
        rows.append(f'<tr><th scope="row">{escape(values[0])}</th>{cells}</tr>')
    titles = "".join(f'<th scope="col">{escape(value)}</th>' for value in heads)
    return (f'<table><caption>{escape(table["caption"])}</caption><thead><tr>{titles}</tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table><p class="essay-note">{escape(table["note"])}</p>')


def _section(item):
    blocks = [f'<p>{escape(p)}</p>' for p in item["paragraphs"]]
    if item.get("table"):
        blocks.insert(1, _table(item["table"]))
    if item.get("calculation"):
        blocks.insert(1, f'<p class="essay-math">{escape(item["calculation"])}</p>')
    if item.get("status"):
        blocks.insert(0, f'<p class="essay-status">{escape(item["nav"])} · {escape(item["status"])}</p>')
    refs = "".join(_link(*ref) for ref in item["references"])
    return (f'<section id="{item["id"]}" tabindex="-1"><h2>{escape(item["title"])}</h2>'
            + "".join(blocks) + f'<div class="essay-refs" role="group" aria-label="Sources">{refs}</div></section>')


def article(row):
    links = []
    last_group = None
    for item in row["sections"]:
        group = item.get("group")
        if group and group != last_group:
            links.append(f'<strong>{escape(group)}</strong>')
        last_group = group
        status = (f'<small>{escape(item["short_status"])}</small>'
                  if item.get("short_status") else "")
        links.append(f'<a href="#{item["id"]}">{escape(item["nav"])}{status}</a>')
    links = "".join(links)
    sections = "\n".join(_section(s) for s in row["sections"])
    credit = escape(row["source_title"])
    if row.get("source_url"):
        credit = _link(row["source_title"], row["source_url"])
    if row.get("publisher"):
        credit = escape(row["publisher"]) + " · " + credit
    introduction = f'<p class="essay-note">{escape(row["intro"])}</p>' if row.get("intro") else ""
    nav_class = "long-index" if len(row["sections"]) > 7 else "short-index"
    return f'''<article class="deal-essay">
<header><a href="{INDEX}">← Deals</a>
<p class="essay-topic">{escape(row["topic"])} · {_time(row)}</p>
<h1>{escape(row["title"])}</h1><p class="essay-lead">{escape(row["lead"])}</p></header>
<div class="essay-layout"><nav class="{nav_class}" aria-label="In this essay">{links}<a href="#decision">Investment view</a></nav>
<div class="essay-body">{introduction}{sections}
<section id="decision" tabindex="-1"><h2>Investment view</h2><p>{escape(row["decision"])}</p></section>
<p class="essay-credit">In response to the Chinese essay <cite>{credit}</cite>. Sources for this independent analysis appear alongside each section.</p>
<a href="{INDEX}">All deals and analysis →</a></div></div></article>'''


def publish(essays, site, doc, save):
    for row in essays:
        page = doc(row["title"] + " · Deal essays", row["summary"], BASE + row["slug"] + "/",
                   article(row), section="deals")
        save(site / "deals" / "analysis" / row["slug"] / "index.html", page)
