"""Build dated, citation-backed deal briefs from public editorial records."""
from datetime import date, datetime, timedelta
from html import escape as esc
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from brief_editions import edition_navigation, time_label
from deal_map_data import build_map_data
from deal_map_view import render_map
import deal_context
import deal_essays

BASE = "/digital-biology/deals/"
ANATOMY = {"target": "Target & pathway", "epitope": "Epitope", "scaffold": "Scaffold",
           "binder": "Binder", "format": "Format choices"}
TOOLS = {"rfd4": "RFD4 design", "md": "Molecular dynamics", "rosalind": "Rosalind-style review"}
REVIEW_LABELS = {"checked": "What the sources confirm.", "limit": "Evidence gap.",
                 "conflict": "Conflicting disclosures.", "updated": "Source updated."}
TRANSACTIONS = {"bd": "BD & licensing", "acquisition": "M&A", "venture": "VC financing", "financing": "Other financing"}
COURSE_LENSES = {
    "function": ("Binding → biological function", "/digital-biology/course/receptor-ligand/", "What has been measured, and what still needs functional or clinical evidence?"),
    "learning": ("Design → experiment → learning", "/digital-biology/course/techbio-economics/", "Does the next experiment improve a candidate, a predictor or the decision policy?"),
    "capital": ("Capital → the next evidence gate", "/digital-biology/course/techbio-economics/", "Which constraint does the money relieve: cash, computation, laboratory capacity or time?"),
}
FUNDING = {"round": "Round", "lead_investors": "Lead investors", "financing_status": "Financing status",
           "amount_raised": "Round amount", "valuation": "Valuation", "use_of_proceeds": "Use of proceeds"}


def require_strings(data, fields):
    for field in fields:
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"Missing public text for {field}")


def load_deals(folder):
    editions, events = [], set()
    for path in sorted(folder.glob("*.json"), reverse=True):
        issue = json.loads(path.read_text(encoding="utf-8"))
        day = date.fromisoformat(issue["date"])
        if "reviewed_on" in issue and date.fromisoformat(issue["reviewed_on"]) < day:
            raise ValueError("Evidence review cannot predate the edition")
        cutoff = datetime.fromisoformat(issue["cutoff"])
        if (path.stem != day.isoformat() or day != cutoff.date()
                or cutoff.utcoffset() != timedelta(hours=8) or not issue["cases"]):
            raise ValueError(f"{path.name}: expected a dated Shanghai edition with verified news")
        require_strings(issue, ["headline", "summary"])
        ids = set()
        for row in issue["cases"]:
            concise = issue.get("editorial_version", 1) >= 3
            require_strings(row, ["id", "parties", "status", "amount", "title", "terms",
                                  "rationale", "risk", "watch"])
            if not concise or "competition" in row:
                require_strings(row, ["competition"])
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", row["id"]) or row["id"] in ids:
                raise ValueError("Invalid or duplicate deal anchor")
            ids.add(row["id"])
            if issue.get("editorial_version", 1) >= 2:
                if row.get("transaction_type") not in TRANSACTIONS:
                    raise ValueError("Classify BD, M&A, venture and other financing separately")
                lens = row.get("course_lens", {})
                if lens.get("focus") not in COURSE_LENSES:
                    raise ValueError("Missing source-grounded course lens")
                require_strings(lens, ["evidence_gate", "capital_question"])
                if row["transaction_type"] == "venture":
                    require_strings(row.get("funding", {}), FUNDING)
            elif row.get("transaction_type") and row["transaction_type"] not in TRANSACTIONS:
                raise ValueError("Unknown transaction type")
            if date.fromisoformat(row["event_date"]) > day:
                raise ValueError("Future announcement")
            if not concise:
                require_strings(row["anatomy"], ANATOMY)
                require_strings(row["tools"], TOOLS)
            refs = row.get("references")
            if not refs:
                raise ValueError("Link to the primary transaction disclosure first")
            for title, url in refs:
                parsed = urlsplit(url)
                if (not title.strip() or parsed.scheme != "https" or not parsed.hostname
                        or parsed.username or parsed.password or (not parsed.path.strip("/") and not parsed.fragment)):
                    raise ValueError("Expected a labeled, direct HTTPS reference")
            if concise and "reviewed_on" not in issue:
                raise ValueError("Missing evidence review date")
            if "reviewed_on" in issue and "evidence_review" not in row:
                raise ValueError("Missing case evidence review")
            if "evidence_review" in row:
                review = row["evidence_review"]
                if not isinstance(review, dict):
                    raise ValueError("Invalid evidence review")
                require_strings(review, ["status", "finding"])
                citations = review.get("references")
                if review["status"] not in REVIEW_LABELS:
                    raise ValueError("Unknown evidence review status")
                if (not isinstance(citations, list) or not citations
                        or any(type(i) is not int or not 0 <= i < len(refs) for i in citations)
                        or len(citations) != len(set(citations))):
                    raise ValueError("Each evidence review must cite distinct references from this case")
            if concise or "inline_sources" in row or "spotlight" in row or "notes" in row:
                validate_analysis(row)
            event = (row["id"], row["event_date"])
            primary = refs[0][1].split("#")[0].rstrip("/")
            if event in events or primary in events:
                raise ValueError("Duplicate event or primary disclosure")
            events.update([event, primary])
        editions.append(issue)
    if not editions:
        raise ValueError("Missing daily deals edition")
    return editions


def definitions(labels, data):
    return "<dl>" + "".join(f'<div><dt>{esc(label)}</dt><dd>{esc(data[key])}</dd></div>'
                            for key, label in labels.items()) + "</dl>"


def validate_analysis(row):
    """Check that each inline citation belongs to this case."""
    def validate_indices(values):
        if (not isinstance(values, list) or not values
                or any(type(i) is not int or not 0 <= i < len(row["references"]) for i in values)
                or len(set(values)) != len(values)):
            raise ValueError("Invalid inline citation in " + row["id"])

    sources = row.get("inline_sources")
    if not isinstance(sources, dict) or "terms" not in sources:
        raise ValueError("Cite the disclosed terms in " + row["id"])
    for field, indices in sources.items():
        if field not in {"terms", "rationale", "competition", "risk", "watch"} or not row.get(field):
            raise ValueError("Unknown cited paragraph")
        validate_indices(indices)
    for note in row.get("notes", []):
        require_strings(note, ["text"])
        validate_indices(note.get("references"))
    if "spotlight" in row:
        feature = row["spotlight"]
        require_strings(feature, ["label", "headline", "caption", "note"])
        validate_indices(feature.get("references"))
        heads = feature.get("columns")
        lines = feature.get("rows")
        if not (isinstance(heads, list) and 2 <= len(heads) <= 3 and isinstance(lines, list) and lines):
            raise ValueError("Expected a compact evidence table")
        for cells in [heads, *lines]:
            if (not isinstance(cells, list) or len(cells) != len(heads)
                    or not all(isinstance(x, str) and x.strip() for x in cells)):
                raise ValueError("Invalid evidence table row")


def citations(row, indices):
    links = []
    for index in indices:
        title, url = row["references"][index]
        links.append(f'<a class="deal-cite" href="{esc(url)}" rel="noreferrer" '
                     f'aria-label="{esc(title)}" title="{esc(title)}">[{index + 1}]</a>')
    return " " + " ".join(links) if links else ""


def evidence_note(row):
    review = row.get("evidence_review")
    if not review:
        return ""
    return (f'<p class="evidence-note"><strong>{REVIEW_LABELS[review["status"]]}</strong> '
            f'{esc(review["finding"])}{citations(row, review["references"])}</p>')


def spotlight(row):
    focus = row.get("spotlight")
    if not focus:
        return ""
    heads = "".join(f'<th scope="col">{esc(text)}</th>' for text in focus["columns"])
    lines = "".join(f'<tr><th scope="row">{esc(line[0])}</th>'
                    + "".join(f'<td>{esc(value)}</td>' for value in line[1:]) + '</tr>'
                    for line in focus["rows"])
    return (f'<figure class="deal-study"><table><caption>{esc(focus["caption"])}</caption>'
            f'<thead><tr>{heads}</tr></thead><tbody>{lines}</tbody></table>'
            f'<figcaption>{esc(focus["note"])}{citations(row, focus["references"])}</figcaption></figure>')


def article(row, index, day):
    key = row["id"]
    mapping = row.get("inline_sources", {})

    def paragraph(name, label=""):
        if not row.get(name):
            return ""
        prefix = f'<strong>{label}</strong> ' if label else ""
        cite = citations(row, mapping.get(name, []))
        if name == "terms" and name not in mapping:
            # Older paragraphs may draw on several sources. Identify the
            # primary filing separately without attributing every claim to it.
            cite = f' <a class="origin-link" rel="noreferrer" href="{esc(row["references"][0][1])}">Original disclosure ↗</a>'
        return f'<p>{prefix}{esc(row[name])}{cite}</p>'

    refs = "".join(f'<a href="{esc(url)}" rel="noreferrer"><span>[{n}]</span> {esc(label)}</a>'
                   for n, (label, url) in enumerate(row["references"], 1))
    transaction = TRANSACTIONS.get(row.get("transaction_type"))
    transaction_label = esc(transaction) + " / " if transaction else ""
    funding = ""
    if row.get("funding") and "evidence_review" not in row:
        fields = {k: v for k, v in FUNDING.items() if row["funding"][k] != "Undisclosed"}
        if fields:
            funding = ('<details class="funding"><summary>Financing terms</summary>'
                       + definitions(fields, row["funding"]) + '</details>')
    science = ""
    if row.get("anatomy") and row.get("map", {}).get("targets"):
        science = f'<p><strong>Mechanism.</strong> {esc(row["anatomy"]["target"])}</p>'
    science += "".join(f'<p>{esc(note["text"])}{citations(row, note["references"])}</p>'
                       for note in row.get("notes", []))
    return f'''<article class="deal" id="{key}" aria-labelledby="{key}-title" tabindex="-1">
<header><div class="deal-label">{index:02d} / {transaction_label}{esc(row["parties"])}</div>
<h2 id="{key}-title">{esc(row["title"])}</h2>
<div class="deal-meta">{esc(row["status"])} · {time_label(row["event_date"])} · {esc(row["amount"])}</div></header>
{paragraph("terms")}
{evidence_note(row)}
{spotlight(row)}
{funding}
{paragraph("rationale")}
{science}
{paragraph("competition")}
{paragraph("risk")}
{paragraph("watch", "What to watch")}
<details class="deal-refs"><summary>References</summary><div class="refs">{refs}</div></details>
<div class="case-actions"><a class="return-deals" href="#deal-list">Back to deals ↑</a>
<a rel="bookmark" href="{BASE}{day}/#{key}">Permanent link</a></div>
</article>'''


def brief(issue, previous, editions=None, funds=None, contexts=None, context_cutoff=None, frozen_context=None, essays=()):
    rows = issue["cases"]
    items = "".join(f'''<li><a href="#{row['id']}"><span>{i:02d}</span>
<div><strong>{esc(row["parties"])}</strong><small>{(esc(TRANSACTIONS[row['transaction_type']]) + ' · ') if row.get('transaction_type') else ''}{esc(row["status"])}</small></div></a></li>'''
                    for i, row in enumerate(rows, 1))
    articles = "".join(article(row, i, issue["date"]) for i, row in enumerate(rows, 1))
    features = "".join(
        f'<a href="#{r["id"]}"><strong>{esc(r["spotlight"]["label"])}</strong>'
        f'<span>{esc(r["spotlight"]["headline"])}</span></a>'
        for r in rows if "spotlight" in r)
    intro = (f'<nav class="deal-features" aria-label="Featured analyses">{features}</nav>'
             if features else f'<p>{esc(issue["summary"])}</p>')
    cutoff = datetime.fromisoformat(issue["cutoff"])
    modern = issue.get("editorial_version", 1) >= 2
    cadence = "Daily BD & VC deals" if modern else "Daily deals"
    checked = "checked " if modern else ""
    scope = ("We use each issuer’s announcement date. We report the size of a round, valuation, upfront cash and possible milestones separately. We name a tool a company used only if it disclosed that use."
             if modern else "")
    collection_note = ('<p>We check partnerships, licenses, acquisitions and venture funding each day. If we can’t verify a new event, the last brief keeps its date. A company’s figures on the size of its platform can’t establish clinical success. Unless disclosed, valuation, the efficiency of spending and the cause of any advantage remain unknown.</p>' if modern else '')
    if not modern:
        collection_note = '<p>Dates follow the original announcements. Amounts retain their disclosed payment conditions.</p>'
    if issue.get("coverage_note"):
        collection_note += '<p><strong>Coverage for this edition.</strong> ' + esc(issue["coverage_note"]) + '</p>'
    review_link = ""
    if "reviewed_on" in issue:
        reviewed = date.fromisoformat(issue["reviewed_on"])
        review_link = (f'<a href="{BASE}framework/#evidence-review">How I checked these claims →</a>')
        collection_note += (f'<p><time datetime="{reviewed}">Evidence review · '
                            f'{reviewed:%B} {reviewed.day}, {reviewed.year}</time></p>')
    coverage = ""
    if modern:
        coverage = ('<div class="related-lessons">'
                    f'<a href="{COURSE_LENSES["function"][1]}">Receptors and clinical evidence ↗</a>'
                    f'<a href="{COURSE_LENSES["capital"][1]}">The cost of drug discovery ↗</a></div>')
    context = deal_context.render(contexts, context_cutoff or issue["date"], editions or [issue], frozen_context) if contexts else ""
    section_links = ('<nav class="deal-sections" aria-label="Deals research"><a href="#deal-map">Transactions &amp; comparison</a><a href="#pipeline">Pipeline evidence</a><a href="#investment">Investment context</a></nav>' if contexts else '')
    archive = edition_navigation(issue["date"], [entry["date"] for entry in editions or [issue]],
                                 base=BASE, latest=BASE, section="deal")
    if essays:
        mast = f'''<header class="deal-mast deals-front">
<div class="deals-title"><h1>Biopharma deals</h1><div class="deal-dateline">
<span>{cadence}</span> {time_label(issue["date"])} · {checked}{cutoff:%H:%M} Shanghai</div></div>
<h2>{esc(issue["headline"])}</h2>{intro}
{deal_essays.listing(essays, len(rows))}
{archive}</header>'''
        collection_note += f'<p class="scope">{scope}</p>'
    else:
        mast = f'''<header class="deal-mast">
<div class="deal-dateline"><span>{cadence}</span> {time_label(issue["date"])} · {checked}{cutoff:%H:%M} Shanghai</div>
<h1>{esc(issue["headline"])}</h1>{intro}
{archive}
{section_links}
<a class="deal-framework-link" href="{BASE}framework/">How we analyze deals →</a>
</header>'''
    if not essays and scope:
        collection_note += f'<p class="scope">{scope}</p>'
    return f'''{mast}
{render_map(build_map_data(issue, funds))}
<div class="deal-layout" id="deal-list" tabindex="-1">
<aside id="deal-index" tabindex="-1"><nav aria-label="Deals in this edition">
<h2>In this brief</h2><ol>{items}</ol></nav>
<a href="#methods">Sources and coverage ↓</a>{review_link}
{previous}</aside>
<div class="deal-copy">{articles}
<section class="methods" id="methods" aria-labelledby="methods-title">
<h2 id="methods-title">Sources and coverage</h2>
{collection_note}{coverage}
</section></div></div>
{context}'''


def publish(editions, site, doc, save, essays=()):
    catalog_path = Path(__file__).resolve().parents[1] / "editorial/digital-biology/deal-funds.json"
    funds = json.loads(catalog_path.read_text())["funds"] if catalog_path.exists() else None
    context_folder = catalog_path.parent / "market-context"
    contexts = [json.loads(path.read_text()) for path in sorted(context_folder.glob("*.json"))]
    # Date-specific pages never pull future deals into a past issue.
    for i, issue in enumerate(editions):
        day = issue["date"]
        older = editions[i+1:i+2]
        previous = (f'<a href="{BASE}{older[0]["date"]}/">Previous brief</a>' if older else "")
        frozen_context = deal_context.load_snapshot(issue, context_folder / "snapshots") if contexts else None
        content = brief(issue, previous, editions, funds, contexts, frozen_context=frozen_context)
        page = doc(issue["headline"] + " · Daily deals", issue["summary"], BASE + day + "/", content, section="deals")
        save(site / "deals" / day / "index.html", page)
        if i == 0:
            # Current context can advance on a quiet transaction day. Dated briefs remain historical snapshots.
            latest_cutoff = max([issue["date"], *[row["through"] for row in contexts]])
            latest_content = brief(issue, previous, editions, funds, contexts, latest_cutoff, essays=essays)
            save(site / "deals/index.html", doc("Biopharma deals · Daily BD & VC deals" if essays else issue["headline"] + " · Daily BD & VC deals", issue["summary"], BASE, latest_content, section="deals"))
    if contexts:
        deal_context.publish(contexts, site, doc, save, editions)
