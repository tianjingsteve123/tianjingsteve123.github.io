"""Build dated, citation-backed deal briefs from public editorial records."""
from datetime import date, datetime, timedelta
from html import escape as esc
import json
import re
from urllib.parse import urlsplit

BASE = "/digital-biology/deals/"
ANATOMY = {"target": "Target & pathway", "epitope": "Epitope", "scaffold": "Scaffold",
           "binder": "Binder", "format": "Format choices"}
TOOLS = {"rfd4": "RFD4 design", "md": "Molecular dynamics", "rosalind": "Rosalind-style review"}


def require_strings(data, fields):
    for field in fields:
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"Missing public text for {field}")


def load_deals(folder):
    editions, events = [], set()
    for path in sorted(folder.glob("*.json"), reverse=True):
        issue = json.loads(path.read_text(encoding="utf-8"))
        day = date.fromisoformat(issue["date"])
        cutoff = datetime.fromisoformat(issue["cutoff"])
        if (path.stem != day.isoformat() or day != cutoff.date()
                or cutoff.utcoffset() != timedelta(hours=8) or not issue["cases"]):
            raise ValueError(f"{path.name}: expected a dated Shanghai edition with verified news")
        require_strings(issue, ["headline", "summary"])
        ids = set()
        for row in issue["cases"]:
            require_strings(row, ["id", "parties", "status", "amount", "title", "terms",
                                  "rationale", "competition", "risk", "watch"])
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", row["id"]) or row["id"] in ids:
                raise ValueError("Invalid or duplicate deal anchor")
            ids.add(row["id"])
            if date.fromisoformat(row["event_date"]) > day:
                raise ValueError("Future announcement")
            require_strings(row["anatomy"], ANATOMY)
            require_strings(row["tools"], TOOLS)
            refs = row.get("references")
            if not refs:
                raise ValueError("Link to the primary transaction disclosure first")
            for title, url in refs:
                parsed = urlsplit(url)
                if (not title.strip() or parsed.scheme != "https" or not parsed.hostname
                        or parsed.username or parsed.password or not parsed.path.strip("/")):
                    raise ValueError("Expected a labeled, direct HTTPS reference")
            event = (row["id"], row["event_date"])
            primary = refs[0][1].split("#")[0].rstrip("/")
            if event in events or primary in events:
                raise ValueError("Duplicate event or primary disclosure")
            events.update([event, primary])
        editions.append(issue)
    if not editions:
        raise ValueError("Missing daily deals edition")
    return editions


def time_label(day):
    d = date.fromisoformat(day)
    return f'<time datetime="{d}">{d:%b} {d.day}, {d.year}</time>'


def definitions(labels, data):
    return "<dl>" + "".join(f'<div><dt>{esc(label)}</dt><dd>{esc(data[key])}</dd></div>'
                            for key, label in labels.items()) + "</dl>"


def article(row, index, day):
    refs = "".join(f'<a href="{esc(url)}" rel="noreferrer">{esc(label)}</a>'
                   for label, url in row["references"])
    key = row["id"]
    return f'''<article class="deal" id="{key}" aria-labelledby="{key}-title" tabindex="-1">
<header><div class="deal-label">{index:02d} / {esc(row["parties"])}</div>
<h2 id="{key}-title">{esc(row["title"])}</h2>
<div class="deal-meta">{esc(row["status"])} · {time_label(row["event_date"])} · {esc(row["amount"])}</div></header>
<p>{esc(row["terms"])}</p>
<h3>Why this deal</h3><p>{esc(row["rationale"])}</p>
<h3>Competition</h3><p>{esc(row["competition"])}</p>
<section class="anatomy" aria-labelledby="{key}-anatomy"><h3 id="{key}-anatomy">Molecular anatomy</h3>{definitions(ANATOMY, row["anatomy"])}</section>
<section class="tools" aria-labelledby="{key}-tools">
<h3 id="{key}-tools">Where computation helps</h3>{definitions(TOOLS, row["tools"])}</section>
<div class="decision"><p><strong>What could go wrong?</strong> {esc(row["risk"])}</p>
<p><strong>What to watch</strong> {esc(row["watch"])}</p></div>
<div class="deal-refs"><h3>References</h3><div class="refs">{refs}</div></div>
<div class="case-actions"><a class="return-deals" href="#deal-list">Back to deals ↑</a>
<a rel="bookmark" href="{BASE}{day}/#{key}">Permanent link</a></div>
</article>'''


def brief(issue, previous):
    rows = issue["cases"]
    items = "".join(f'''<li><a href="#{row['id']}"><span>{i:02d}</span>
<div><strong>{esc(row["parties"])}</strong><small>{esc(row["status"])}</small></div></a></li>'''
                    for i, row in enumerate(rows, 1))
    articles = "".join(article(row, i, issue["date"]) for i, row in enumerate(rows, 1))
    cutoff = datetime.fromisoformat(issue["cutoff"])
    return f'''<header class="deal-mast">
<div class="deal-dateline"><span>Daily deals</span> {time_label(issue["date"])} · {cutoff:%H:%M} Shanghai</div>
<h1>{esc(issue["headline"])}</h1><p>{esc(issue["summary"])}</p>
<p class="scope">I consider where RFD4, molecular dynamics and a Rosalind-style review could help. The companies’ use of these tools is unconfirmed.</p>
</header>
<div class="deal-layout" id="deal-list" tabindex="-1">
<aside id="deal-index" tabindex="-1"><nav aria-label="Deals in this edition">
<h2>In this brief</h2><ol>{items}</ol></nav>
<a href="#methods">Tools &amp; evidence ↓</a>
{previous}</aside>
<div class="deal-copy">{articles}
<section class="methods" id="methods" aria-labelledby="methods-title">
<h2 id="methods-title">Tools &amp; evidence</h2>
<p><a href="https://huggingface.co/nvidia/RFD4-Proteina">RFD4-Proteina</a> generates candidate protein sequences and structures.
<a href="https://docs.openmm.org/latest/userguide/theory/01_introduction.html">Molecular dynamics (MD)</a> models motion under physical assumptions.
A research environment such as <a href="https://developers.openai.com/blog/rosalind-workbench">OpenAI’s Rosalind Workbench</a> can connect documents, analyses and their provenance.</p>
<p>Announcement dates follow each issuer. No molecule was designed or simulated for this brief. The independent <a href="/digital-biology/workspace/#rfd4">RFD4 runs</a> and <a href="/digital-biology/rbfe/">OpenMM study</a> illustrate the methods and their limits.</p>
</section></div></div>'''


def publish(editions, site, doc, save):
    # Date-specific pages never pull future deals into a past issue.
    for i, issue in enumerate(editions):
        day = issue["date"]
        older = editions[i+1:i+2]
        previous = (f'<a href="{BASE}{older[0]["date"]}/">Previous brief</a>' if older else "")
        content = brief(issue, previous)
        page = doc(issue["headline"] + " · Daily deals", issue["summary"], BASE + day + "/", content, section="deals")
        save(site / "deals" / day / "index.html", page)
        if i == 0:
            save(site / "deals/index.html", page)
