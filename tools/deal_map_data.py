"""Normalize one dated deal brief for visualization without inventing relationships.

The map is an editorial index of the evidence already in that edition. Amounts
remain text, focus is not a maturity ranking, and participant order implies no
buyer/seller or capital-flow direction. HTML/JS consumers must escape these strings.
"""
from datetime import date, datetime, timedelta
import re
from urllib.parse import urlsplit

BASE = "/digital-biology/deals/"
TYPES = {"bd": "BD & licensing", "acquisition": "M&A", "venture": "VC financing",
         "financing": "Other financing"}
FOCUSES = {"function": "Biological function", "learning": "Research learning",
           "capital": "Capital & execution", "unclassified": "Not classified"}
UNKNOWN = "Not specified in this brief"
ECONOMIC_FIELDS = ("initial", "contingent", "royalties", "financing", "rights")


def _text(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing or invalid map text: {field}")
    return value


def _references(value):
    if not isinstance(value, list) or not value:
        raise ValueError("Map case needs original references")
    refs = []
    for item in value:
        if not isinstance(item, (list, tuple)) or len(item) != 2:
            raise ValueError("Map reference needs a label and URL")
        label, url = (_text(item[0], "reference label"), _text(item[1], "reference URL"))
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Map references must be public HTTPS URLs")
        refs.append({"label": label, "url": url})
    return refs


def build_map_data(issue, funds=None):
    """Return a JSON-serializable payload for exactly this issue, in source order.

    Optional case ``map`` keys: asset, modality, targets (list), stage and focus.
    A course_lens focus takes precedence, and contradictory explicit map metadata
    is rejected. Unknown metadata remains unknown instead of being inferred from
    company names, headlines, investment size or an unrelated clinical candidate.
    """
    edition_date = date.fromisoformat(_text(issue.get("date"), "edition date"))
    cutoff = datetime.fromisoformat(_text(issue.get("cutoff"), "cutoff"))
    if cutoff.date() != edition_date or cutoff.utcoffset() != timedelta(hours=8):
        raise ValueError("Map edition requires its original Shanghai cutoff")
    rows = issue.get("cases")
    if not isinstance(rows, list) or not rows:
        raise ValueError("Map edition requires published cases")
    catalog = [] if funds is None else funds
    if not isinstance(catalog, list) or len({f.get("id") for f in catalog}) != len(catalog):
        raise ValueError("Map investor catalog needs distinct fund identities")
    fund_ids = {f["id"] for f in catalog}
    public_funds = []
    for fund in catalog:
        ident = _text(fund.get("id"), "fund id")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", ident):
            raise ValueError("Invalid fund identity")
        ref = _references([[fund.get("name"), fund.get("url")]])[0]
        public_funds.append({"id": ident, "name": ref["label"], "url": ref["url"]})
    cases, seen = [], set()
    for index, row in enumerate(rows, 1):
        ident = _text(row.get("id"), "case id")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", ident) or ident in seen:
            raise ValueError("Invalid or duplicate map anchor")
        seen.add(ident)
        kind = row.get("transaction_type")
        if kind not in TYPES:
            raise ValueError("Map cases need an explicit transaction type")
        event_date = date.fromisoformat(_text(row.get("event_date"), "event date"))
        if event_date > edition_date:
            raise ValueError("Future event cannot appear in a historical map")
        meta = row.get("map", {})
        if not isinstance(meta, dict):
            raise ValueError("Map metadata must be an object")
        lens = row.get("course_lens", {})
        if not isinstance(lens, dict):
            raise ValueError("Course lens must be an object")
        focus = lens.get("focus", meta.get("focus", "unclassified"))
        if focus not in FOCUSES:
            raise ValueError("Unknown map focus")
        if "focus" in meta and meta["focus"] != focus:
            raise ValueError("Map focus conflicts with the published course lens")
        targets = meta.get("targets", [])
        if not isinstance(targets, list) or any(not isinstance(t, str) or not t.strip() for t in targets):
            raise ValueError("Map targets must be an explicit list of text labels")
        if len(set(targets)) != len(targets):
            raise ValueError("Duplicate map target labels")
        refs = _references(row.get("references"))
        economics = row.get("economics", {})
        if not isinstance(economics, dict) or (economics and set(economics) != set(ECONOMIC_FIELDS)):
            raise ValueError("Economic comparison requires all five disclosed term categories")
        economics = {key: _text(economics[key], "economics " + key) for key in ECONOMIC_FIELDS} if economics else {}
        fund_links = []
        disclosed_funds = row.get("fund_links", [])
        if not isinstance(disclosed_funds, list):
            raise ValueError("Disclosed investor roles must be a list")
        if disclosed_funds:
            _text(row.get("biotech_scope"), "biotech relevance for investor coverage")
        linked_ids = set()
        for fund in disclosed_funds:
            ident_fund = _text(fund.get("fund_id"), "disclosed fund id")
            if (not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", ident_fund)
                    or ident_fund in linked_ids or (funds is not None and ident_fund not in fund_ids)):
                raise ValueError("Unknown or duplicate disclosed fund identity")
            linked_ids.add(ident_fund)
            source_index = fund.get("reference_index")
            if type(source_index) is not int or not 0 <= source_index < len(refs):
                raise ValueError("Investor role must cite an existing case reference")
            fund_links.append({"fund_id": ident_fund,
                               "entity": _text(fund.get("entity"), "investor entity"),
                               "role": _text(fund.get("role"), "disclosed investor role"),
                               "url": refs[source_index]["url"]})
        case = {key: _text(row.get(key), key) for key in
                ["parties", "title", "status", "amount", "terms", "rationale", "risk", "watch"]}
        case.update({
            "id": ident, "index": index, "type": kind, "type_label": TYPES[kind],
            "event_date": event_date.isoformat(),
            "asset": _text(meta.get("asset", row["title"]), "asset"),
            "modality": _text(meta.get("modality", UNKNOWN), "modality"),
            "stage": _text(meta.get("stage", UNKNOWN), "stage"),
            "targets": list(targets), "focus": focus, "focus_label": FOCUSES[focus],
            "target_context": _text(row.get("anatomy", {}).get("target", UNKNOWN), "target context"),
            "evidence_gate": _text(lens.get("evidence_gate", row["watch"]), "evidence gate"),
            "capital_question": _text(lens.get("capital_question", UNKNOWN), "capital question"),
            "anchor": "#" + ident,
            "permalink": f"{BASE}{edition_date.isoformat()}/#{ident}",
            "primary_source": dict(refs[0]), "references": refs,
            "metadata_source": "editorial-map" if meta else "case-text",
            "fund_links": fund_links,
            "biotech_scope": row.get("biotech_scope", ""),
            "economics": economics,
        })
        if row.get("competition"):
            case["competition"] = _text(row["competition"], "competition")
        if "evidence_review" in row:
            case["review_finding"] = _text(row["evidence_review"]["finding"], "review finding")
        cases.append(case)
    return {"version": 1, "edition_date": edition_date.isoformat(),
            "cutoff": issue["cutoff"], "cases": cases, "funds": public_funds}
