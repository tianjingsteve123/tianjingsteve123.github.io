"""Render the durable, source-backed editorial framework for the daily Deals brief."""
from datetime import date
from html import escape
import json
import re
from urllib.parse import urlsplit

BASE = "/digital-biology/deals/framework/"


def validate(framework, catalog):
    date.fromisoformat(framework["updated"])
    date.fromisoformat(catalog["reviewed"])
    if len(catalog["peers"]) != 5:
        raise ValueError("Monitor Endpoints and five complementary publications")
    sources = [catalog["anchor"], *catalog["peers"]]
    if catalog["anchor"]["id"] != "endpoints" or len({s["id"] for s in sources}) != 6:
        raise ValueError("Each monitoring source must have a distinct identity")
    refs = {r["id"]: r for r in framework["references"]}
    if len(refs) != len(framework["references"]):
        raise ValueError("Duplicate framework reference")
    if "evidence_review" in framework:
        review = framework["evidence_review"]
        if not all(review.get(k) for k in ("title", "intro", "checks", "limit")):
            raise ValueError("Missing evidence review method")
        for check in review["checks"]:
            if (not all(check.get(k) for k in ("title", "body", "references"))
                    or any(key not in refs for key in check["references"])):
                raise ValueError("Evidence review methods need known references")
    for row in [*sources, *framework["references"]]:
        parsed = urlsplit(row["url"])
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Framework evidence needs a public HTTPS URL")
    ids = set()
    for step in framework["steps"]:
        if not re.fullmatch(r"[a-z0-9-]+", step["id"]) or step["id"] in ids:
            raise ValueError("Invalid or duplicate framework section")
        ids.add(step["id"])
        if any(not step.get(key) for key in ["title", "question", "analysis", "gate", "fields"]):
            raise ValueError("An analysis step needs a question, evidence and decision boundary")
    for row in [framework["patent_lens"], *framework["patent_lens"]["cases"], *framework["comparables"]["rows"]]:
        if not row.get("references") or any(key not in refs for key in row["references"]):
            raise ValueError("Every worked example needs a known reference")
    for lens in framework.get("research_lenses", []):
        if not re.fullmatch(r"[a-z0-9-]+", lens["id"]) or lens["id"] in ids:
            raise ValueError("Invalid or duplicate research lens")
        ids.add(lens["id"])
        if any(not lens.get(key) for key in ["title", "summary", "intro", "rows", "links"]):
            raise ValueError("A research lens needs evidence and a reading route")
        for row in lens["rows"]:
            if any(not row.get(key) for key in ["question", "evidence", "decision", "references"]):
                raise ValueError("A research question needs evidence and a decision")
            if any(key not in refs for key in row["references"]):
                raise ValueError("Research lenses need known references")
        for link in lens["links"]:
            if not link.get("label") or not link.get("url", "").startswith("/digital-biology/"):
                raise ValueError("Research routes must link to the public Digital Biology site")


def render(framework, catalog, fund_catalog=None):
    validate(framework, catalog)
    refs = {r["id"]: r for r in framework["references"]}

    def citations(keys):
        return '<div class="refs">' + "".join(
            f'<a href="{escape(refs[key]["url"], quote=True)}" rel="noreferrer">{escape(refs[key]["label"])}</a>'
            for key in keys) + '</div>'

    steps = "".join(f'''<section class="framework-step" id="{s['id']}" aria-labelledby="{s['id']}-title">
<span class="framework-number">{i:02d}</span><div><h2 id="{s['id']}-title">{escape(s['title'])}</h2>
<p class="framework-question">{escape(s['question'])}</p><p>{escape(s['analysis'])}</p>
<p class="framework-gate">{escape(s['gate'])}</p></div></section>'''
        for i, s in enumerate(framework["steps"], 1))
    patent = framework["patent_lens"]
    examples = "".join(f'<article><h3>{escape(c["title"])}</h3><p>{escape(c["body"])}</p>{citations(c["references"])}</article>'
                       for c in patent["cases"])
    comparisons = "".join(f'''<article class="framework-case"><h3>{escape(row['deal'])}</h3>
<p>{escape(row['asset'])}</p><p class="framework-money">{escape(row['economics'])}</p>
<p>{escape(row['interpretation'])}</p>{citations(row['references'])}</article>'''
                          for row in framework["comparables"]["rows"])
    source_rows = "".join(f'<li><a href="{escape(s["url"], quote=True)}" rel="noreferrer">{escape(s["name"])}</a><span>{escape(s["role"])}</span></li>'
                          for s in [catalog["anchor"], *catalog["peers"]])
    contents = "".join(f'<li><a href="#{s["id"]}">{escape(s["title"])}</a></li>' for s in framework["steps"])
    routes, research = [], []
    for lens in framework.get("research_lenses", []):
        routes.append(f'<a href="#{lens["id"]}"><strong>{escape(lens["title"])}</strong><span>{escape(lens["summary"])}</span><span aria-hidden="true">↓</span></a>')
        rows = ''.join(f'''<tr><th scope="row">{escape(row['question'])}</th>
<td><span class="framework-cell-label" aria-hidden="true">Evidence to check</span>{escape(row['evidence'])}{citations(row['references'])}</td>
<td><span class="framework-cell-label" aria-hidden="true">Decision affected</span>{escape(row['decision'])}</td></tr>''' for row in lens['rows'])
        links = ''.join(f'<a href="{escape(link["url"], quote=True)}">{escape(link["label"])}</a>' for link in lens['links'])
        research.append(f'''<section class="framework-section framework-lens" id="{lens['id']}" aria-labelledby="{lens['id']}-title">
<h2 id="{lens['id']}-title">{escape(lens['title'])}</h2><p>{escape(lens['intro'])}</p>
<table class="framework-evidence"><caption>{escape(lens['summary'])}</caption><thead><tr><th scope="col">Research question</th><th scope="col">Evidence to check</th><th scope="col">Decision affected</th></tr></thead><tbody>{rows}</tbody></table>
<nav class="framework-reading" aria-label="Continue this research">{links}</nav></section>''')
    research_navigation = ''.join(f'<a href="#{lens["id"]}">{escape(lens["title"])}</a>' for lens in framework.get('research_lenses', []))
    routes = ('<nav class="framework-routes" aria-label="Two research paths">' + ''.join(routes) + '</nav>') if routes else ''
    review_section = review_navigation = ""
    if "evidence_review" in framework:
        review = framework["evidence_review"]
        review_navigation = f'<a href="#evidence-review">{escape(review["title"])}</a>'
        checks = "".join(f'<article><h3>{escape(check["title"])}</h3><p>{escape(check["body"])}</p>'
                         f'{citations(check["references"])}</article>' for check in review["checks"])
        review_section = (f'<section class="framework-section" id="evidence-review"><h2>{escape(review["title"])}</h2>'
                          f'<p>{escape(review["intro"])}</p>{checks}<p class="framework-note">{escape(review["limit"])}</p></section>')
    fund_section = ''
    fund_navigation = ''
    if fund_catalog is not None:
        funds = fund_catalog.get("funds", [])
        if not funds or len({fund.get("id") for fund in funds}) != len(funds):
            raise ValueError("Investor coverage requires distinct funds")
        selection = fund_catalog.get("selection")
        scope = fund_catalog.get("scope", {})
        if not isinstance(selection, str) or not selection.strip():
            raise ValueError("Investor coverage needs a selection rationale")
        for field in ["include", "exclude"]:
            values = scope.get(field)
            if not isinstance(values, list) or not values or any(not isinstance(value, str) or not value.strip() for value in values):
                raise ValueError("Investor coverage needs explicit biotech inclusion and exclusion scope")
        fund_rows = []
        for fund in funds:
            if any(not isinstance(fund.get(field), str) or not fund[field].strip() for field in ["id", "name", "url", "role"]):
                raise ValueError("Each tracked fund needs an identity, source and coverage rationale")
            parsed = urlsplit(fund["url"])
            if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError("Investor coverage needs public HTTPS sources")
            fund_examples = []
            for example in fund.get("examples", []):
                source = urlsplit(example.get("url", ""))
                if (not example.get("label", "").strip() or source.scheme != "https" or not source.hostname
                        or not source.path.strip("/") or source.username or source.password):
                    raise ValueError("Each investor example needs a labeled, direct HTTPS disclosure")
                fund_examples.append(f'<a href="{escape(example["url"], quote=True)}" rel="noreferrer">{escape(example["label"])}</a>')
            evidence = '<span class="refs">' + " ".join(fund_examples) + '</span>' if fund_examples else ""
            fund_rows.append(f'<li><a href="{escape(fund["url"], quote=True)}" rel="noreferrer">{escape(fund["name"])}</a>'
                             f'<span>{escape(fund["role"])}{evidence}</span></li>')
        access_summary = fund_catalog.get("access_summary", "")
        access_note = ('<p class="framework-note">' + escape(access_summary) + '</p>') if access_summary else ""
        fund_navigation = '<a href="#biotech-investors">Biotech investor coverage</a>'
        fund_section = f'''<section class="framework-section" id="biotech-investors"><h2>{len(funds)} biotech investors we follow</h2>
<p>{escape(selection)}</p>
<p><strong>Included in coverage.</strong> {escape('; '.join(scope['include']))}</p>
<p><strong>Outside this coverage.</strong> {escape('; '.join(scope['exclude']))}</p>
<ul class="framework-sources">{''.join(fund_rows)}</ul>
{access_note}<p class="framework-note">I count each transaction once, even when several investors participate. The list reflects the kinds of deals I follow. It does not rank investment performance.</p>
<a class="framework-back" href="/digital-biology/deals/#deal-map">Explore verified investor participation in the daily map →</a></section>'''
    reviewed = date.fromisoformat(framework["updated"])
    return f'''<header class="deal-mast framework-mast">
<div class="deal-dateline"><span>{escape(framework['subtitle'])}</span> Updated <time datetime="{reviewed}">{reviewed:%b} {reviewed.day}, {reviewed.year}</time></div>
<h1>{escape(framework['title'])}</h1><p>{escape(framework['summary'])}</p>
<a class="framework-back" href="/digital-biology/deals/">← Read the daily deals and choose an earlier day</a>{routes}</header>
<div class="framework-layout"><aside class="framework-index"><nav aria-label="Analysis framework">
<h2>Seven questions</h2><ol>{contents}</ol><a href="#patent-lens">The patent-map test</a>
{review_navigation}{research_navigation}<a href="#comparables">Historical deal examples</a><a href="#daily-review">Daily review &amp; sources</a>{fund_navigation}</nav></aside>
<div class="framework-copy"><p class="framework-thesis">{escape(framework['thesis'])}</p>{steps}
{review_section}{''.join(research)}
<section class="framework-section" id="patent-lens"><h2>{escape(patent['title'])}</h2>
{''.join('<p>'+escape(p)+'</p>' for p in patent['paragraphs'])}{citations(patent['references'])}
{examples}<p class="framework-note">{escape(patent['limit'])}</p></section>
<section class="framework-section" id="comparables"><h2>{escape(framework['comparables']['title'])}</h2>
<p>{escape(framework['comparables']['intro'])}</p>{comparisons}
<p class="framework-gate">{escape(framework['comparables']['takeaway'])}</p></section>
<section class="framework-section" id="daily-review"><h2>{escape(framework['daily_rule']['title'])}</h2>
<p>{escape(framework['daily_rule']['body'])}</p><p>{escape(framework['daily_rule']['quiet'])}</p>
<h3>Reporting and original evidence</h3><p>{escape(framework['sources_intro'])}</p>
<ul class="framework-sources">{source_rows}</ul>
<p class="framework-note">Access varies by article. Endpoints and Fierce Biotech could not be read during the December 22 source check. Public indexes for the other four publications were inspected; that does not imply access to their subscription articles. The historical examples above use the linked original disclosures, including a labeled syndicated issuer release.</p>
<a class="framework-back" href="/digital-biology/deals/">Apply the framework to the daily brief →</a></section>
{fund_section}</div></div>'''


def publish(data, site, doc, save):
    framework = json.loads((data / "deal-analysis-framework.json").read_text())
    catalog = json.loads((data / "deal-sources.json").read_text())
    fund_path = data / "deal-funds.json"
    fund_catalog = json.loads(fund_path.read_text()) if fund_path.exists() else None
    page = doc(framework["title"] + " · Deal analysis framework", framework["summary"], BASE,
               render(framework, catalog, fund_catalog), section="deals")
    save(site / "deals/framework/index.html", page)
