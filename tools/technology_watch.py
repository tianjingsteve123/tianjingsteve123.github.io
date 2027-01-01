"""Render a source-linked technology watchlist with native, readable disclosures."""
from datetime import date, datetime
from html import escape
import math
import re
from urllib.parse import urlsplit


ITEM_FIELDS = ("name", "type", "status", "version", "evidence", "focus", "change", "reproduction_value")


def _text(row, field):
    value = row.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Technology watch needs nonempty {field}")
    return value


def _identity(row, seen):
    key = _text(row, "id")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key) or key in seen:
        raise ValueError("Technology watch needs distinct, stable identifiers")
    seen.add(key)


def _validate_references(references):
    if not isinstance(references, list):
        raise ValueError("Technology sources must be a list, empty when none is linked")
    for reference in references:
        _text(reference, "label")
        raw = _text(reference, "url")
        url = urlsplit(raw)
        try:
            url.port
        except ValueError as exc:
            raise ValueError("Technology sources need a valid HTTPS port") from exc
        if (url.scheme != "https" or not url.hostname or url.username or url.password
                or any(char.isspace() or ord(char) < 32 for char in raw)):
            raise ValueError("Technology sources need public HTTPS URLs")


def validate(catalog):
    """Validate editorial records without interpreting a check date as a release."""
    reviewed = date.fromisoformat(_text(catalog, "updated"))
    tracks = catalog.get("tracks")
    if not isinstance(tracks, list) or not tracks:
        raise ValueError("Technology watch needs at least one track")
    track_ids, item_ids = set(), set()
    for track in tracks:
        _identity(track, track_ids)
        for field in ("name", "subtitle", "focus"):
            _text(track, field)
        _validate_references(track.get("references", []))
        items = track.get("items")
        if not isinstance(items, list) or not items:
            raise ValueError("Each technology track needs objects to follow")
        for item in items:
            _identity(item, item_ids)
            for field in ITEM_FIELDS:
                _text(item, field)
            checked = item.get("checked_on")
            if checked is not None:
                if not isinstance(checked, str) or date.fromisoformat(checked) > reviewed:
                    raise ValueError("Object check date must not follow the catalog review")
            _validate_references(item.get("references"))
            if "review" in item:
                review = item["review"]
                if not isinstance(review, dict):
                    raise ValueError("Source review must be an object")
                attempted = datetime.fromisoformat(_text(review, "attempted_at").replace("Z", "+00:00"))
                if attempted.tzinfo is None or attempted.date() > reviewed:
                    raise ValueError("Source review needs a dated, timezone-aware check")
                _text(review, "access")


def _date_label(value):
    day = date.fromisoformat(value)
    return f'<time datetime="{day.isoformat()}">{day:%b} {day.day}, {day.year}</time>'


def _sources(references):
    return '<ul class="tw-sources">' + "".join(
        f'<li><a href="{escape(ref["url"], quote=True)}" rel="noreferrer">{escape(ref["label"])}</a></li>'
        for ref in references) + '</ul>'


def _item(item, track):
    item_id = "tw-object-" + item["id"]
    checked = _date_label(item["checked_on"]) if item.get("checked_on") else "Not yet verified"
    search = " ".join([track["name"], *(item[k] for k in ITEM_FIELDS)])
    sources = _sources(item["references"]) if item["references"] else '<p class="tw-source-pending">No source linked yet.</p>'
    review = item.get("review")
    access = (f'<div><dt>Latest source check</dt><dd>{escape(review["access"])}</dd></div>'
              if review else "")
    return f'''<details class="tw-object" id="{item_id}" data-tw-object data-tw-track="{track['id']}" data-tw-status="{escape(item['status'], quote=True)}" data-tw-search="{escape(search, quote=True)}">
<summary><span class="tw-object-identity"><span class="tw-object-type">{escape(item['type'])}</span>
<span class="tw-object-name">{escape(item['name'])}</span><span class="tw-object-focus">{escape(item['focus'])}</span></span>
<span class="tw-object-meta"><span class="tw-status">{escape(item['status'])}</span>
<span class="tw-version"><span>Version / release</span>{escape(item['version'])}</span></span>
<span class="tw-disclosure" aria-hidden="true"></span></summary>
<div class="tw-object-body"><dl class="tw-facts">
<div><dt>Evidence</dt><dd>{escape(item['evidence'])}</dd></div>
<div><dt>Checked on</dt><dd>{checked}</dd></div>{access}</dl>
<div class="tw-reading"><section><h4>What changed</h4><p>{escape(item['change'])}</p></section>
<section><h4>What’s worth checking</h4><p>{escape(item['reproduction_value'])}</p></section></div>
<div class="tw-source-row"><div><h4>Sources</h4>{sources}</div>
<a class="tw-permalink" href="#{item_id}" aria-label="Permanent link to {escape(item['name'], quote=True)}">Direct link <span aria-hidden="true">↗</span></a></div></div></details>'''


def render(catalog):
    """Return a complete section; load technology-watch.css/js in the host page."""
    validate(catalog)
    tracks = catalog["tracks"]
    total = sum(len(track["items"]) for track in tracks)
    pending = sum(item.get("checked_on") is None for track in tracks for item in track["items"])
    statuses = sorted({item["status"] for track in tracks for item in track["items"]})
    status_options = "".join(f'<option value="{escape(status, quote=True)}">{escape(status)}</option>' for status in statuses)
    navigation, options, lanes = [], [], []
    for index, track in enumerate(tracks, 1):
        key, count = track["id"], len(track["items"])
        noun = "object" if count == 1 else "objects"
        navigation.append(f'<a href="#tw-track-{key}"><span>{index:02d}</span>{escape(track["name"])}<small>{count} {noun}</small></a>')
        options.append(f'<option value="{key}">{escape(track["name"])} ({count})</option>')
        track_sources = ('<div class="tw-track-sources"><h4>Track sources</h4>' + _sources(track["references"]) + '</div>') if track.get("references") else ""
        lanes.append(f'''<section class="tw-lane" id="tw-track-{key}" data-tw-lane="{key}" aria-labelledby="tw-title-{key}">
<header class="tw-lane-heading"><p class="tw-lane-number">Track {index:02d} <span data-tw-lane-count>{count} {noun}</span></p>
<h3 id="tw-title-{key}">{escape(track['name'])}</h3><p class="tw-lane-subtitle">{escape(track['subtitle'])}</p>
<p class="tw-lane-focus">{escape(track['focus'])}</p>{track_sources}</header>
<div class="tw-lane-objects">{''.join(_item(item, track) for item in track['items'])}</div></section>''')
    return f'''<section class="technology-watch" id="technology-watch" data-technology-watch aria-labelledby="technology-watch-title">
<header class="tw-heading"><div><p class="tw-kicker">Daily technology coverage</p><h2 id="technology-watch-title">Technology watch</h2>
<p class="tw-intro">I keep notes here on the models, software and experimental methods behind the reports. Each entry covers what changed, the evidence so far and what’s worth trying to reproduce.</p></div>
<dl class="tw-overview"><div><dt>Tracks</dt><dd>{len(tracks):02d}</dd></div><div><dt>Objects</dt><dd>{total:02d}</dd></div>
<div><dt>Awaiting a check</dt><dd>{pending:02d}</dd></div></dl></header>
<p class="tw-review">I reviewed the list on {_date_label(catalog['updated'])}. Each entry has its own source check date and version details.</p>
<nav class="tw-track-index" aria-label="Technology tracks">{''.join(navigation)}</nav>
<form class="tw-controls" data-tw-controls hidden role="search" aria-label="Filter technology objects">
<div><label for="tw-track-filter">Track</label><select id="tw-track-filter" data-tw-select><option value="all">All tracks ({len(tracks)})</option>{''.join(options)}</select></div>
<div><label for="tw-status-filter">Evidence status</label><select id="tw-status-filter" data-tw-status-select><option value="all">All statuses</option>{status_options}</select></div>
<div class="tw-search-field"><label for="tw-search">Find a model, tool or method</label><input id="tw-search" type="search" data-tw-query placeholder="Search names, evidence or topics" autocomplete="off" aria-controls="tw-lanes"></div>
<button type="reset" class="tw-reset" data-tw-reset>Clear filters</button></form>
<p class="tw-results" data-tw-results role="status" aria-live="polite" aria-atomic="true">{total} objects across {len(tracks)} tracks</p>
<div class="tw-lanes" id="tw-lanes">{''.join(lanes)}</div>
<p class="tw-empty" data-tw-empty hidden>No matches. Try a broader search or choose all tracks.</p></section>'''


def render_metrics(metrics):
    """Render independently scaled evidence charts with an accessible data table.

    Each record may set ``kind`` to ``funnel`` for ordered screening stages;
    the default ``bars`` compares the supplied series. Axis maxima are never
    interpreted as experimental denominators or combined across figures.
    """
    if not isinstance(metrics, list):
        raise ValueError("Technology metrics must be a list")
    if not metrics:
        return ""
    seen, figures = set(), []
    for metric in metrics:
        _identity(metric, seen)
        for field in ("title", "unit", "conditions", "evidence", "url"):
            _text(metric, field)
        _validate_references([{"label": metric["title"], "url": metric["url"]}])
        for field in ("source_date", "checked_on"):
            if metric.get(field) is not None:
                date.fromisoformat(metric[field])
        kind = metric.get("kind", "bars")
        if kind not in ("bars", "funnel"):
            raise ValueError("Technology charts support bars or ordered funnel stages")
        maximum = metric.get("max_value")
        if isinstance(maximum, bool) or not isinstance(maximum, (int, float)) or not math.isfinite(maximum) or maximum <= 0:
            raise ValueError("Each evidence chart needs a positive, finite axis maximum")
        series = metric.get("series")
        if not isinstance(series, list) or not series:
            raise ValueError("An evidence chart needs labeled observations")
        rows = []
        for index, point in enumerate(series, 1):
            _text(point, "label")
            value = point.get("value")
            if (isinstance(value, bool) or not isinstance(value, (int, float))
                    or not math.isfinite(value) or value < 0 or value > maximum):
                raise ValueError("Evidence values must be finite and fall within their chart's scale")
            ordinal = f'<span class="tw-stage-number" aria-hidden="true">{index:02d}</span>' if kind == "funnel" else ""
            rows.append(f'''<tr><th scope="row">{ordinal}{escape(point['label'])}</th>
<td><span class="tw-metric-reading"><span class="tw-metric-track" aria-hidden="true"><span style="width:{value / maximum * 100:.4f}%"></span></span><strong>{value}</strong></span></td></tr>''')
        source_date = _date_label(metric["source_date"]) if metric.get("source_date") else "Not recorded"
        checked = _date_label(metric["checked_on"]) if metric.get("checked_on") else "Not yet verified"
        key, unit = metric["id"], escape(metric["unit"])
        label = "Stage" if kind == "funnel" else "Measurement"
        figures.append(f'''<figure class="tw-metric tw-metric-{kind}" id="tw-metric-{key}" aria-labelledby="tw-metric-title-{key}">
<figcaption><p class="tw-kicker">{'Screening stages' if kind == 'funnel' else 'Reported measurements'}</p><h3 id="tw-metric-title-{key}">{escape(metric['title'])}</h3></figcaption>
<p class="tw-metric-axis">Scale: 0–{maximum} {unit}</p>
<table class="tw-metric-table"><caption class="tw-visually-hidden">{escape(metric['title'])}; values in {unit}</caption><thead><tr><th scope="col">{label}</th><th scope="col">{unit}</th></tr></thead><tbody>{''.join(rows)}</tbody></table>
<dl class="tw-metric-context"><div><dt>Conditions &amp; denominators</dt><dd>{escape(metric['conditions'])}</dd></div>
<div><dt>Evidence level</dt><dd>{escape(metric['evidence'])}</dd></div></dl>
<div class="tw-metric-source"><a href="{escape(metric['url'], quote=True)}" rel="noreferrer">Original source <span aria-hidden="true">↗</span></a>
<span>Published {source_date}<br>Checked {checked}</span></div></figure>''')
    return f'''<section class="technology-metrics" id="technology-evidence" aria-labelledby="technology-evidence-title">
<header><p class="tw-kicker">Quantitative evidence</p><h2 id="technology-evidence-title">What the measurements show</h2>
<p class="tw-metrics-intro">Each figure keeps its own unit, scale and experimental conditions. Read the source and denominator alongside the result.</p></header>
<div class="tw-metrics-grid">{''.join(figures)}</div></section>'''
