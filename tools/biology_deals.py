"""Build dated, citation-backed deal briefs from public editorial records."""
from datetime import date, datetime, timedelta
from html import escape as esc
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from deal_map_data import build_map_data
from deal_map_view import render_map
import deal_context
import deal_essays
from deal_i18n import BINDING_NOTES

BASE = "/digital-biology/deals/"
ANATOMY = {"target": "Target & pathway", "epitope": "Epitope", "scaffold": "Scaffold",
           "binder": "Binder", "format": "Format choices"}
TOOLS = {"rfd4": "RFD4 design", "md": "Molecular dynamics", "rosalind": "Rosalind-style review"}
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


# Exact, reviewed non-applicability notes only. Unknown binding sites, claims
# about tool use, mixed portfolios and new qualifications must stay visible.
NOT_APPLICABLE = {
    "epitope": {
        "An enzyme inhibitor has no antibody epitope to report.",
        "No antibody binding site is involved.",
        "Antibody epitopes do not apply to this hormone analogue.",
    },
    "rfd4": {
        "Protein design has little relevance to a drug whose distribution depends on bone mineral.",
        "A protein generator offers little insight into regional rights for an existing enzyme inhibitor.",
        "RFD4 offers little insight into the comparative value of two marketed small molecules.",
        "Protein generation is peripheral to a deal centered on a marketed formulation and distribution.",
        "Protein design has little bearing on how long an eye injection lasts.",
        "Protein design has little bearing on whether an injectable formulation releases a known drug consistently.",
        "Protein design has little bearing on the access decision for an existing drug.",
        "Protein design has little bearing on patch adhesion.",
        "This small-molecule program falls outside RFD4 protein design.",
        "RFD4 designs proteins. PH033 belongs to a small-molecule portfolio.",
        "Protein design does not address recruitment or capsule performance.",
        "Protein design has little bearing on the clinical interpretation of this existing small molecule.",
        "Protein design does not address the immediate challenge of access to an approved oral medicine.",
        "Protein design has little bearing on an approved small molecule’s royalty stream.",
        "Protein design has little bearing on a clinical endpoint for this small molecule.",
        "Protein generation is peripheral to an oligonucleotide license.",
        "RFD4 designs proteins. These two leads are small molecules.",
    },
}


def case_fields(row):
    """Keep the complete editorial record and adapt only its displayed fields."""
    labels, anatomy, tools = ANATOMY.copy(), row["anatomy"].copy(), TOOLS.copy()
    site = anatomy["epitope"]
    if site in NOT_APPLICABLE["epitope"]:
        del labels["epitope"]
    elif site in BINDING_NOTES:
        labels["epitope"] = "Binding site"
        anatomy["epitope"] = BINDING_NOTES[site][0]
    elif re.search(r"\bsmall[ -]molecules?\b", row.get("map", {}).get("modality", ""), re.I):
        labels["epitope"] = "Binding site"
    if row["tools"]["rfd4"] in NOT_APPLICABLE["rfd4"]:
        del tools["rfd4"]
    return definitions(labels, anatomy), definitions(tools, row["tools"])


def article(row, index, day):
    anatomy, computation = case_fields(row)
    refs = "".join(f'<a href="{esc(url)}" rel="noreferrer">{esc(label)}</a>'
                   for label, url in row["references"])
    key = row["id"]
    transaction = TRANSACTIONS.get(row.get("transaction_type"))
    transaction_label = esc(transaction) + " / " if transaction else ""
    funding = ('<section class="funding"><h3>Financing terms</h3>' + definitions(FUNDING, row["funding"]) + '</section>') if row.get("funding") else ""
    lens = row.get("course_lens")
    course = ""
    if lens:
        title, url, _ = COURSE_LENSES[lens["focus"]]
        course = (f'<section class="course-lens" aria-labelledby="{key}-lens"><h3 id="{key}-lens">Course lens: {esc(title)}</h3>'
                  f'<p><strong>Evidence gate.</strong> {esc(lens["evidence_gate"])}</p>'
                  f'<p><strong>Capital decision.</strong> {esc(lens["capital_question"])}</p>'
                  f'<a href="{url}">Study this mechanism in the illustrated course →</a></section>')
    return f'''<article class="deal" id="{key}" aria-labelledby="{key}-title" tabindex="-1">
<header><div class="deal-label">{index:02d} / {transaction_label}{esc(row["parties"])}</div>
<h2 id="{key}-title">{esc(row["title"])}</h2>
<div class="deal-meta">{esc(row["status"])} · {time_label(row["event_date"])} · {esc(row["amount"])}</div></header>
<p>{esc(row["terms"])}</p>
{funding}
<h3>Why this deal</h3><p>{esc(row["rationale"])}</p>
<h3>Competition</h3><p>{esc(row["competition"])}</p>
<section class="anatomy" aria-labelledby="{key}-anatomy"><h3 id="{key}-anatomy">Molecular anatomy</h3>{anatomy}</section>
<section class="tools" aria-labelledby="{key}-tools">
<h3 id="{key}-tools">Where computation helps</h3>{computation}</section>
<div class="decision"><p><strong>What could go wrong?</strong> {esc(row["risk"])}</p>
<p><strong>What to watch</strong> {esc(row["watch"])}</p></div>
{course}
<div class="deal-refs"><h3>References</h3><div class="refs">{refs}</div></div>
<div class="case-actions"><a class="return-deals" href="#deal-list">Back to deals ↑</a>
<a rel="bookmark" href="{BASE}{day}/#{key}">Permanent link</a></div>
</article>'''


def edition_navigation(day, editions):
    """Share archive dates across editions without importing another day's cases."""
    dates = sorted({date.fromisoformat(edition["date"]).isoformat()
                    for edition in editions} | {date.fromisoformat(day).isoformat()}, reverse=True)
    position = dates.index(day)
    options = "".join(
        f'<option value="{BASE}{value}/"{" selected" if value == day else ""}>{date.fromisoformat(value):%b %d, %Y}</option>'
        for value in dates)
    links = "".join(
        f'<li><a href="{BASE}{value}/"' + (' aria-current="page"' if value == day else '')
        + f'>{time_label(value)}</a></li>'
        for value in dates)
    older = (f'<a href="{BASE}{dates[position + 1]}/" rel="prev">← Previous brief</a>'
             if position + 1 < len(dates) else '<span aria-disabled="true">← Previous brief</span>')
    newer = (f'<a href="{BASE}{dates[position - 1]}/" rel="next">Next brief →</a>'
             if position else '<span aria-disabled="true">Next brief →</span>')
    return f'''<nav class="deal-archive" aria-label="Deal editions">
<form class="edition-picker" data-deal-edition-picker hidden>
<label for="deal-edition-date">Browse daily briefs</label>
<div class="edition-controls"><select id="deal-edition-date" name="edition">{options}</select>
<button type="submit">Open brief</button></div></form>
<div class="edition-adjacent"><a href="{BASE}">Latest brief</a>{older}{newer}</div>
<details class="edition-dates"><summary>All published dates ({len(dates)})</summary><ul>{links}</ul></details>
</nav>'''


def brief(issue, previous, editions=None, funds=None, contexts=None, context_cutoff=None, frozen_context=None, essays=()):
    rows = issue["cases"]
    items = "".join(f'''<li><a href="#{row['id']}"><span>{i:02d}</span>
<div><strong>{esc(row["parties"])}</strong><small>{(esc(TRANSACTIONS[row['transaction_type']]) + ' · ') if row.get('transaction_type') else ''}{esc(row["status"])}</small></div></a></li>'''
                    for i, row in enumerate(rows, 1))
    articles = "".join(article(row, i, issue["date"]) for i, row in enumerate(rows, 1))
    cutoff = datetime.fromisoformat(issue["cutoff"])
    modern = issue.get("editorial_version", 1) >= 2
    cadence = "Daily BD & VC deals" if modern else "Daily deals"
    checked = "checked " if modern else ""
    scope = ("Announcement dates belong to each event. Round size, valuation, upfront cash and potential milestones are different quantities. Tool use is attributed only when disclosed."
             if modern else "I consider where RFD4, molecular dynamics and a Rosalind-style review could help. The companies’ use of these tools is unconfirmed.")
    collection_note = ('<p>The daily review includes BD agreements, licenses, acquisitions and venture financings. It retains older dates when no new event is verified. Company-reported platform scale is not an independent measure of clinical success; undisclosed valuations, capital efficiency and causal advantages remain unknown.</p>' if modern else '')
    if issue.get("coverage_note"):
        collection_note += '<p><strong>Coverage for this edition.</strong> ' + esc(issue["coverage_note"]) + '</p>'
    coverage = ""
    if modern:
        lenses = "".join(f'<a href="{url}"><strong>{esc(title)}</strong><span>{esc(question)}</span></a>' for title, url, question in COURSE_LENSES.values())
        coverage = ('<section class="course-reading" aria-labelledby="course-reading-title"><h2 id="course-reading-title">Read the deal through the science</h2>'
                    '<p>Use the course to separate a binding claim, a learning system and the evidence a financing or partnership can buy.</p>'
                    f'<div class="deal-lenses">{lenses}</div></section>')
    context = deal_context.render(contexts, context_cutoff or issue["date"], editions or [issue], frozen_context) if contexts else ""
    section_links = ('<nav class="deal-sections" aria-label="Deals research"><a href="#deal-map">Transactions &amp; comparison</a><a href="#pipeline">Pipeline evidence</a><a href="#investment">Investment context</a></nav>' if contexts else '')
    archive = edition_navigation(issue["date"], editions or [issue])
    if essays:
        mast = f'''<header class="deal-mast deals-front">
<div class="deals-title"><h1>Biopharma deals</h1><div class="deal-dateline">
<span>{cadence}</span> {time_label(issue["date"])} · {checked}{cutoff:%H:%M} Shanghai</div></div>
<h2>{esc(issue["headline"])}</h2><p>{esc(issue["summary"])}</p>
{deal_essays.listing(essays, len(rows))}
{archive}</header>'''
        collection_note += f'<p class="scope">{scope}</p>'
    else:
        mast = f'''<header class="deal-mast">
<div class="deal-dateline"><span>{cadence}</span> {time_label(issue["date"])} · {checked}{cutoff:%H:%M} Shanghai</div>
<h1>{esc(issue["headline"])}</h1><p>{esc(issue["summary"])}</p>
{archive}
{section_links}
<a class="deal-framework-link" href="{BASE}framework/">How we analyze deals →</a>
<p class="scope">{scope}</p>
</header>'''
    return f'''{mast}
{render_map(build_map_data(issue, funds))}
{coverage}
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
{collection_note}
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
