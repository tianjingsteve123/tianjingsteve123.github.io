"""A progressively enhanced map of one edition's transactions and evidence questions."""
from collections import Counter
from datetime import date
from html import escape
import json

TYPES = [('bd', 'BD & licensing'), ('acquisition', 'M&A'), ('venture', 'VC financing'), ('financing', 'Other financing')]
FOCUSES = [('function', 'Biological function', 'Does it work?'), ('learning', 'Research learning', 'What will we learn?'), ('capital', 'Capital & execution', 'What can move forward?'), ('unclassified', 'Not classified', 'Read the case evidence')]
ECONOMICS_MISSING = 'Not separately recorded — see analysis'


def comparison_row(row):
    """Preserve source wording; payment types and currencies are never combined."""
    e = lambda value: escape(str(value), quote=True)
    economics = row.get('economics') or {}
    term = lambda key: e(economics.get(key) or ECONOMICS_MISSING)
    source = row['primary_source']
    return f'''<tr data-compare-id="{e(row['id'])}">
<th scope="row"><div class="dm-compare-reference"><span>{int(row['index']):02d}</span><span data-map-type="{e(row['type'])}"><i class="dm-dot" aria-hidden="true"></i>{e(row['type_label'])}</span></div><a class="dm-compare-asset" href="{e(row['anchor'])}">{e(row['asset'])} <span aria-hidden="true">↗</span></a><p class="dm-compare-parties">{e(row['parties'])}</p><a class="dm-compare-source" href="{e(source['url'])}" rel="noreferrer">Original disclosure ↗</a></th>
<td><time datetime="{e(row['event_date'])}">{e(row['event_date'])}</time><p class="dm-compare-status">{e(row['status'])}</p></td>
<td><span class="dm-cell-label">Rights</span><p>{term('rights')}</p><span class="dm-cell-label">Stage / scope at disclosure</span><p>{e(row['stage'])}</p></td>
<td><p>{term('initial')}</p></td>
<td><span class="dm-cell-label">Contingent payments</span><p>{term('contingent')}</p><span class="dm-cell-label">Royalties</span><p>{term('royalties')}</p></td>
<td><p>{term('financing')}</p></td></tr>'''


def render_map(payload):
    rows = payload['cases']
    if not rows:
        return ''
    e = lambda value: escape(str(value), quote=True)
    counts = Counter(row['type'] for row in rows)
    day = date.fromisoformat(payload['edition_date'])
    funds = payload.get('funds', [])
    investor_filter = ''
    investor_catalog = ''
    if funds:
        fund_options = ''.join(f'<option value="{e(fund["id"])}">{e(fund["name"])}</option>' for fund in funds)
        investor_filter = f'<div class="dm-investor-filter"><label for="deal-map-investor">Biotech investor</label><select id="deal-map-investor" data-map-investor><option value="all">All cases</option><option value="tracked">Any tracked investor</option>{fund_options}</select><span>Disclosed participation only</span></div>'
        fund_links = ''.join(f'<li><a href="{e(fund["url"])}" rel="noreferrer">{e(fund["name"])}</a></li>' for fund in funds)
        investor_catalog = f'<details class="dm-investor-catalog"><summary>{len(funds)} biotech investors followed</summary><p>Selected for biotech coverage; not an AUM or performance ranking.</p><p>Therapeutics, discovery and biotech platforms; excludes healthcare IT, services and device-only companies.</p><p>Tracking began December 22, 2026. On earlier briefs this is a later-added reading layer, not a claim that all ten investors were monitored when those editions appeared.</p><ul>{fund_links}</ul><a href="/digital-biology/deals/framework/#biotech-investors">Why these investors and what we track →</a></details>'
    filters = ''.join(f'<button type="button" data-map-filter="{key}" data-map-type="{key}" aria-pressed="false"><span class="dm-dot" aria-hidden="true"></span>{label}<b>{counts[key]}</b></button>' for key, label in TYPES)
    headers = ''.join(f'<th scope="col" data-map-type="{key}"><span class="dm-dot" aria-hidden="true"></span>{label}<small>{counts[key]} case{"s" if counts[key] != 1 else ""}</small></th>' for key, label in TYPES)
    bands = []
    for focus, label, question in FOCUSES:
        if not any(r['focus'] == focus for r in rows):
            continue
        cells = []
        for kind, type_label in TYPES:
            matches = [r for r in rows if r['focus'] == focus and r['type'] == kind]
            nodes = ''.join(f'''<a class="dm-node" data-map-id="{e(r['id'])}" data-map-type="{kind}" href="{e(r['anchor'])}" aria-label="{e(str(r['index']).zfill(2) + ': ' + r['asset'] + ' · ' + r['parties'])}" title="{e(r['asset'] + ' · ' + r['parties'])}"><span class="dm-node-index">{int(r['index']):02d}</span><span class="dm-node-name">{e(r['asset'])}</span><span class="dm-node-arrow" aria-hidden="true">↗</span></a>''' for r in matches)
            cells.append(f'<td data-map-cell="{kind}" data-empty="{str(not matches).lower()}"><span class="dm-mobile-type">{type_label}</span><div class="dm-cell-nodes">{nodes}</div><span class="dm-cell-empty" aria-hidden="true">—</span></td>')
        bands.append(f'<tr data-map-focus="{focus}"><th scope="row"><span>{label}</span><small>{question}</small></th>{"".join(cells)}</tr>')
    encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('&', '\\u0026').replace('<', '\\u003c').replace('>', '\\u003e').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    return f'''<section class="deal-map" id="deal-map" aria-labelledby="deal-map-title">
<header class="dm-heading"><div><p class="dm-kicker">The transaction landscape</p><h2 id="deal-map-title">Daily deal map</h2><p>Explore the assets, the parties and the evidence the capital can buy.</p></div><div class="dm-edition"><strong>{len(rows):02d}</strong><span>cases in this brief</span><time datetime="{day}">{day:%b} {day.day}, {day.year}</time></div></header>
{investor_catalog}
<div class="dm-controls" data-map-controls hidden><div class="dm-view-switch" role="group" aria-label="Deal view"><button type="button" data-map-view="map" aria-controls="deal-map-panel" aria-pressed="true">Map</button><button type="button" data-map-view="compare" aria-controls="deal-map-comparison" aria-pressed="false">Compare deals</button></div><div class="dm-filter-row" role="group" aria-label="Filter deals by transaction type"><button type="button" data-map-filter="all" aria-pressed="true">All transactions <b>{len(rows)}</b></button>{filters}</div>{investor_filter}<div class="dm-search-row"><label for="deal-map-search">Find a company, asset or target</label><div class="dm-search-input"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input id="deal-map-search" type="search" autocomplete="off" placeholder="Try an asset or a target…" /></div><button type="button" class="dm-reset" data-map-reset>Reset</button><p class="dm-status" data-map-status role="status" aria-live="polite" aria-atomic="true">Showing {len(rows)} of {len(rows)} cases</p></div></div>
<div id="deal-map-panel" data-map-panel="map">
<p class="dm-guide" id="deal-map-guide">Each node is one case in this edition; size does not represent value. Rows describe the analytical question, not a clinical ranking. <span data-map-instruction>Open a node to read the full analysis.</span></p>
<div class="dm-workspace"><div class="dm-chart-wrap" id="deal-map-chart" tabindex="-1"><div class="dm-axis"><span>Evidence question</span><span>Transaction type →</span></div><table class="dm-chart" aria-describedby="deal-map-guide"><caption class="sr-only">Cases grouped by transaction type and evidence question</caption><colgroup><col class="dm-row-axis"/><col/><col/><col/><col/></colgroup><thead><tr><th scope="col"><span class="sr-only">Evidence question</span></th>{headers}</tr></thead><tbody>{''.join(bands)}</tbody></table><div class="dm-no-results" data-map-empty hidden><h3>No matching verified cases in this brief</h3><p data-map-empty-message>Try a different company, asset or target, or clear the filters.</p><button type="button" data-map-reset>Show all cases</button></div><div class="dm-chart-foot"><span><i aria-hidden="true"></i> Numbered in reading order</span><a href="#deal-list">Read the full brief ↓</a></div></div>
<aside class="dm-detail" id="deal-map-detail" data-map-detail aria-labelledby="deal-map-selected-title" hidden><div class="dm-detail-top"><p class="dm-selected-label"><span data-detail-index></span> <span data-detail-type></span></p><span class="dm-detail-signal" aria-hidden="true"></span></div><h3 id="deal-map-selected-title" data-detail-asset></h3><p class="dm-detail-parties" data-detail-parties></p><div class="dm-detail-date"><time data-detail-date></time><span data-detail-status></span></div><p class="dm-detail-amount" data-detail-amount></p><dl class="dm-identity"><div><dt>Modality</dt><dd data-detail-modality></dd></div><div><dt>Stage / scope at disclosure</dt><dd data-detail-stage></dd></div><div><dt>Targets</dt><dd data-detail-targets></dd></div></dl><div class="dm-detail-economics" data-detail-economics hidden><h4>Recorded economics</h4><dl data-detail-economics-list></dl></div><div class="dm-fund-roles" data-detail-funds hidden><h4>Disclosed investor role</h4><ul data-detail-fund-list></ul></div><div class="dm-evidence"><span class="dm-small-label">The next evidence</span><p data-detail-evidence></p></div><div class="dm-detail-actions"><a class="dm-analysis-link" data-detail-analysis href="#deal-list">Read the analysis <span aria-hidden="true">↗</span></a><a class="dm-source-link" data-detail-source href="#deal-list" rel="noreferrer">Original disclosure ↗</a><a class="dm-back-map" href="#deal-map-chart">↑ Back to map</a></div></aside></div></div>
<section class="dm-comparison" id="deal-map-comparison" data-map-panel="compare" aria-labelledby="deal-comparison-title"><div class="dm-comparison-heading"><div><p class="dm-kicker">Disclosed terms</p><h3 id="deal-comparison-title">Compare deals</h3><p>One case per row. Read the payment conditions alongside the rights and development scope.</p></div><div class="dm-comparison-controls" data-compare-controls hidden><label for="deal-comparison-sort">Sort by</label><select id="deal-comparison-sort" data-compare-sort><option value="source">Source order</option><option value="date">Event date · newest first</option><option value="asset">Asset name · A–Z</option></select><button type="button" data-compare-download>Download CSV <span aria-hidden="true">↓</span></button></div></div><p class="dm-comparison-note" id="deal-comparison-note">Amounts retain their source currency and payment conditions. “Not separately recorded” means this brief has no separate entry for that term.</p><div class="dm-comparison-scroll" data-compare-scroll role="region" aria-label="Deal terms comparison" tabindex="0"><table class="dm-comparison-table" aria-describedby="deal-comparison-note"><caption class="sr-only">Disclosed terms for the selected cases in the {day.isoformat()} edition</caption><colgroup><col class="dm-compare-identity"/><col class="dm-compare-date"/><col/><col/><col/><col/></colgroup><thead><tr><th scope="col">Asset &amp; parties</th><th scope="col">Event date / status</th><th scope="col">Rights &amp; stage</th><th scope="col">Initial consideration</th><th scope="col">Contingent economics</th><th scope="col">Financing</th></tr></thead><tbody data-compare-body>{''.join(comparison_row(row) for row in rows)}</tbody></table></div><div class="dm-no-results" data-compare-empty hidden><h3>No matching verified cases in this brief</h3><p data-compare-empty-message>Clear the filters to see all cases.</p><button type="button" data-map-reset>Show all cases</button></div><div class="dm-comparison-foot"><span>Issue cutoff: <time datetime="{e(payload.get('cutoff', ''))}">{e(payload.get('cutoff', 'Not recorded'))}</time></span><a href="#deal-list">Read the full brief ↓</a></div></section>
<script type="application/json" data-deal-map-payload>{encoded}</script></section>'''
