"""Stage reviewed English research chapters and their public discovery metadata.

Usage: python3 tools/illustrated_course.py --course-root PATH --export PATH
Atlas only: python3 tools/illustrated_course.py --course-root PATH --atlas-only
Only public course artifacts are copied; private research receipts stay local.
"""
import argparse
import hashlib
from html import escape, unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site/digital-biology"
ARTWORK = SITE / "illustrations"
ART_ALT = {
    "receptor-ligand": "A gold ligand in a membrane receptor above a violet signaling partner. Schematic.",
    "techbio-economics": "Five example scores on a processor beside an assay plate. The fourth score is highest.",
}
ORIGIN = "https://tianjingsteve123.github.io"
BASE = "/digital-biology/course/"
ATLAS_SLUG = "central-dogma"
ATLAS_SOURCE = "central-dogma-atlas.en.html"
ATLAS_VIEWS = ("pathways", "codons", "structure", "network", "benchmarks")
# The existing public bridge keeps this exact catalog bookmark at
# lessons/current.html. It is a navigation document, not a lesson body.
CATALOG_BOOKMARK = (b'<!doctype html><html lang="en"><meta charset="utf-8">'
                    b'<title>Digital Biology | All courses</title><meta http-equiv="refresh" content="0;url=../">'
                    b'<a href="../">Browse all Digital Biology courses</a></html>\n')
CHAPTERS = (
    ("receptor-ligand", "receptor-ligand-to-syndrome-2026-12-19.en.html", "archive_receptor_sections",
     "Receptor–ligand systems", "Follow molecular recognition through signaling, cellular response and clinical context, with section-by-section diagrams and interactive models."),
    ("techbio-economics", "techbio-ml-system-economics-2026-12-19.en.html", "archive_sections",
     "ML systems, argmax and TechBio economics", "Connect biological evidence to molecular design, inference-time computation, experimental feedback and allocation under resource constraints."),
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def art_url(filename):
    version = digest((ARTWORK / filename).read_bytes())[:12]
    return f'/digital-biology/illustrations/{filename}?v={version}'


def gallery_styles():
    return f'<link rel="stylesheet" href="{art_url("courses.css")}">'


def chapter_image(slug):
    return (f'<img src="{art_url(slug + ".svg")}" width="480" height="300" '
            f'data-figure="{slug}" alt="{escape(ART_ALT[slug], quote=True)}">')


def with_chapter_art(page, slug):
    """Add the cover beside the chapter introduction, outside the teaching material."""
    before, nav_end, rest = page.partition('</nav>')
    intro, header_end, body = rest.partition('</header>')
    if not nav_end or not header_end or 'class="chapter-intro"' in intro:
        raise ValueError('Expected one unillustrated chapter header')
    cover = f'<div class="chapter-intro"><div>{intro}</div>{chapter_image(slug)}</div>'
    return before.replace('</head>', gallery_styles() + '</head>', 1) + nav_end + cover + header_end + body


def public_text(text):
    if any(value in text for value in ("/Users/", "file://", "localhost:", "127.0.0.1")):
        raise ValueError("Public artifact contains a local path or endpoint")
    return text


class AtlasPageAudit(HTMLParser):
    """Read the canonical URL and the embedded data used by the five views."""

    def __init__(self):
        super().__init__()
        self.canonicals = []
        self.data_markers = 0
        self.data_parts = []
        self.in_data = False
        self.invalid_data_marker = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "link" and "canonical" in attrs.get("rel", "").lower().split():
            self.canonicals.append(attrs.get("href", ""))
        if attrs.get("id") == "atlas-data":
            self.data_markers += 1
            self.in_data = tag == "script" and attrs.get("type") == "application/json"
            self.invalid_data_marker |= not self.in_data

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_data = False

    def handle_data(self, value):
        if self.in_data:
            self.data_parts.append(value)


def stage_atlas(course_root):
    """Copy the reviewed reference without reading or rewriting lesson history."""
    content = (course_root / "course" / ATLAS_SOURCE).read_bytes()
    text = content.decode("utf-8")
    decoded = public_text(unescape(text))
    if any(value in decoded for value in (
            "/home/", "Library/Containers", "xwechat_files", ".agents/skills",
            "BEGIN PRIVATE KEY", "BEGIN RSA PRIVATE KEY", "BEGIN OPENSSH PRIVATE KEY")):
        raise ValueError("Public atlas contains private/local material")
    audit = AtlasPageAudit()
    audit.feed(text)
    url = ORIGIN + BASE + ATLAS_SLUG + "/"
    if audit.canonicals != [url]:
        raise ValueError("Atlas canonical URL is missing, duplicated or incorrect")
    if audit.data_markers != 1 or audit.invalid_data_marker:
        raise ValueError("Atlas requires one application/json script with id atlas-data")
    try:
        data = json.loads("".join(audit.data_parts))
    except json.JSONDecodeError as exc:
        raise ValueError("Atlas data is not valid JSON") from exc
    views = data.get("views") if isinstance(data, dict) else None
    if (not isinstance(views, list) or len(views) != len(ATLAS_VIEWS)
            or any(not isinstance(view, str) for view in views)
            or set(views) != set(ATLAS_VIEWS)):
        raise ValueError("Atlas data must declare the five supported view IDs")
    destination = SITE / "course" / ATLAS_SLUG / "index.html"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(content)
    return {"status": "staged", "url": url, "sha256": digest(content),
            "bytes": len(content), "views": views}


def research_bridge(slug):
    """Connect the preserved chapter to current research without changing its lessons."""
    if slug == 'receptor-ligand':
        title = 'What would stronger binding mean for a drug?'
        intro = 'Start with the result the team measured. Which finding would change the development plan or one of the assumptions behind a valuation?'
        steps = [
            ('What the study measured', 'An experiment might measure binding, a cellular response, tissue exposure or patient benefit. Find that endpoint on the diagram and look for a link the study left untested.', '#match-the-measurement-to-the-arrow-you-want-to-test', 'Read the diagram'),
            ('Why the result might matter', 'Stronger binding matters to a valuation only if it could plausibly change how a drug is developed or used. That depends on the disease, the patients, their alternatives and what the next experiment can resolve.', '#the-biological-chain-determines-the-economic-argmax', 'How biology shapes a choice'),
            ('A published deal', 'Pick a deal and see where new data could change an estimate of clinical success, development time, cost or adoption. Leave a figure blank if the evidence is missing.', '/digital-biology/deals/framework/#valuation-evidence', 'See the valuation table'),
        ]
    else:
        title = 'Which research is worth funding?'
        intro = 'A better candidate, a more accurate predictor and a better way to choose experiments are three different gains. Consider who can use each result as work moves between organizations, from clinical research to production and sales.'
        steps = [
            ('What changed after the experiment?', 'A result can change the shortlist, a predictive model or a policy. To judge whether a system uses reinforcement learning, check what it updates and what the baseline was.', '#experimental-feedback-can-update-selection-prediction-or-a-policy', 'Compare the three kinds of updates'),
            ('How much would the result help?', 'The expected value of sample information (EVSI) measures the expected gain from making a better decision with the study results. A larger dataset may leave the decision unchanged. The study still costs money and takes time.', '#experimental-information-has-value-through-the-decisions-it-changes', 'How to interpret EVSI'),
            ('Where the money goes', 'Building capacity and running the next campaign have different costs. Include staff time, integration, failed runs and handoffs, then identify the task the money pays for and who owns the decision.', '#fixed-capex-creates-capacity-the-next-campaign-consumes-opex', 'CAPEX, OPEX and capacity'),
        ]
    items = ''.join(f'<li><h3>{escape(title)}</h3><p>{escape(body)}</p><a href="{url}">{escape(label)} →</a></li>' for title, body, url, label in steps)
    return (f'<section class="public-research-bridge" aria-labelledby="research-route-title"><h2 id="research-route-title">{title}</h2><p>{intro}</p><ol>{items}</ol>'
            '<nav aria-label="Apply this course"><a href="/digital-biology/deals/framework/#valuation-evidence">Evidence and valuation →</a>'
            '<a href="/digital-biology/deals/framework/#ai-lifecycle">AI across the drug lifecycle →</a>'
            '<a href="/digital-biology/#weekly">Latest technical reports →</a></nav></section>')


def sync(course_root, export=None, *, chapters_only=False):
    destination = SITE / "course"
    manifest = json.loads((course_root / "course/assets/research/section-figures/manifest.json").read_text())
    chapters = []
    # Validate the complete candidate before changing any staged artifact.
    writes = {}
    for slug, filename, field, title, description in CHAPTERS:
        text = public_text((course_root / "course" / filename).read_text())
        entries = [entry for entry in manifest["figures"] if entry["field"] == field]
        if text.count('class="course-section-figure"') != len(entries) or not entries:
            raise ValueError("Illustration coverage mismatch: " + slug)
        for item in entries:
            data = (course_root / "course/assets/research/section-figures" / item["file"]).read_bytes()
            if digest(data) != item["sha256"]:
                raise ValueError("Figure hash mismatch: " + item["id"])
            if text.count(data.decode("utf-8")) != 1:
                raise ValueError("Chapter embeds a stale or missing figure: " + item["id"])
        url = ORIGIN + BASE + slug + "/"
        metadata = (f'<meta name="description" content="{escape(description, quote=True)}">'
                    f'<link rel="canonical" href="{url}"><link rel="icon" href="/favicon.svg">'
                    f'<meta property="og:type" content="article"><meta property="og:title" content="{escape(title, quote=True)}">'
                    f'<meta property="og:description" content="{escape(description, quote=True)}"><meta property="og:url" content="{url}">'
                    '<meta name="twitter:card" content="summary">')
        navigation = ('<nav class="public-course-nav" aria-label="Course navigation">'
                      '<a href="/digital-biology/">Digital Biology</a>'
                      '<a href="/digital-biology/course/">All lessons</a>'
                      f'<a href="{BASE}receptor-ligand/"'+(' aria-current="page"' if slug == 'receptor-ligand' else '')+'>Receptor biology</a>'
                      f'<a href="{BASE}techbio-economics/"'+(' aria-current="page"' if slug == 'techbio-economics' else '')+'>ML &amp; economics</a>'
                      '<a href="/digital-biology/deals/">Daily BD &amp; VC deals</a></nav>')
        styles = '<style>.public-course-nav{position:static;display:flex;flex-wrap:wrap;gap:8px 22px;margin-bottom:22px;font-size:14px;line-height:1.6}.public-course-nav a{display:inline-flex;align-items:center;min-height:36px;color:var(--viz-series-1);text-decoration:underline;text-underline-offset:4px}.public-course-nav a[aria-current]{font-weight:650}.public-research-bridge{border-block:1px solid var(--viz-grid,#b9cbc3);padding:24px 0;margin-top:24px}.public-research-bridge h2{font-size:clamp(1.25rem,2vw,1.6rem);line-height:1.3;margin:0 0 12px}.public-research-bridge p{letter-spacing:normal;text-transform:none;font-size:.96rem;line-height:1.65}.public-research-bridge>p{max-width:76ch}.public-research-bridge ol{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;padding:0;list-style:none;margin:20px 0}.public-research-bridge h3{font-size:1rem;line-height:1.4;margin:0 0 8px}.public-research-bridge li p{font-size:.92rem;line-height:1.6;margin:0 0 8px}.public-research-bridge a{display:inline-flex;align-items:center;min-height:44px;color:var(--viz-series-1);text-underline-offset:4px;font-size:.9rem}.public-research-bridge nav{position:static;display:flex;flex-wrap:wrap;gap:4px 24px;padding:0;margin:0}.public-research-bridge a:focus-visible{outline:2px solid currentColor;outline-offset:3px}@media(max-width:700px){.public-research-bridge ol{grid-template-columns:1fr;gap:20px}}@media(max-width:360px){.public-research-bridge{overflow-wrap:anywhere}}</style><noscript><style>span.equation{display:inline-block;box-sizing:border-box;max-width:100%;overflow-x:auto;vertical-align:middle}</style></noscript>'
        text = text.replace('</head>', metadata + styles + '</head>', 1).replace('<header>', '<header>' + navigation, 1)
        text = with_chapter_art(text, slug)
        text = text.replace('</header>', research_bridge(slug) + '</header>', 1)
        path = destination / slug / "index.html"
        writes[path] = text.encode("utf-8")
        chapters.append({"slug": slug, "title": title, "description": description, "url": BASE+slug+"/",
                         "section_count": len(entries), "source_sha256": digest((course_root / "course" / filename).read_bytes()),
                         "public_sha256": digest(text.encode())})
    # Preserve the legacy standalone recognition diagram at its public URL.
    figure = course_root / "course/assets/research/section-figures/receptor-03.html"
    preview = re.search(r'<svg\b[\s\S]*?</svg>', figure.read_text())[0]
    colors = '<style>:root{--csf-ink:#193b35;--csf-muted:#526a61;--csf-a:#006a5b;--csf-b:#ad622e;--csf-c:#7661a2;--csf-surface:#eef5ef;--csf-line:#7b9489}text{font-family:system-ui,sans-serif}</style>'
    preview = preview.replace('>', '>'+colors, 1)
    writes[destination / "recognition-preview.svg"] = preview.encode("utf-8")
    writes[ROOT / "editorial/digital-biology/illustrated-course.json"] = (json.dumps({"title":"The illustrated Digital Biology course", "section_count":sum(row["section_count"] for row in chapters), "chapters":chapters}, ensure_ascii=False, indent=2)+"\n").encode("utf-8")
    if chapters_only:
        for path, data in writes.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        return {"chapters": len(chapters), "illustrated_sections": sum(c['section_count'] for c in chapters)}
    if export is None:
        raise ValueError("An approved export is required when staging lesson history")
    # Preserve all published editions and refuse conflicting or older history.
    old = json.loads((destination / "current.json").read_text())
    current_bytes = (export / "current.json").read_bytes()
    public_text(current_bytes.decode("utf-8"))
    current = json.loads(current_bytes)
    existing = {row["date"]:row for row in old["lessons"]}
    incoming = {row["date"]:row for row in current["lessons"]}
    if len(existing) != len(old["lessons"]) or len(incoming) != len(current["lessons"]):
        raise ValueError("Duplicate lesson dates in course history")
    if any(incoming.get(day) != row for day,row in existing.items()) or current['current']['date'] < old['current']['date']:
        raise ValueError("Refusing to replace published course history")
    current_entry = current["current"]
    if (current_entry.get("approval_status") != "approved"
            or incoming.get(current_entry["date"]) != current_entry):
        raise ValueError("Current lesson must identify an approved history entry")
    for row in current["lessons"]:
        if row.get("approval_status") != "approved" or not re.fullmatch(r'lessons/\d{4}-\d{2}-\d{2}-[a-f0-9]{16}\.html',row["href"]):
            raise ValueError("Invalid approved lesson entry")
        data = (export / row["href"]).read_bytes()
        if digest(data) != row["content_sha256"]:
            raise ValueError("Lesson content hash mismatch")
        public_text(data.decode())
        target = destination / row["href"]
        if not target.exists():
            writes[target] = data
        elif target.read_bytes() != data:
            raise ValueError("Immutable lesson changed")
    alias = (export / "lessons/current.html").read_bytes()
    if alias != CATALOG_BOOKMARK and digest(alias) != current_entry["content_sha256"]:
        raise ValueError("Current lesson alias does not match the approved current entry or catalog bookmark")
    index = public_text((export / "index.html").read_text())
    if 'id="top"' not in index:
        index = index.replace('<body>', '<body id="top">', 1)
    writes[destination / "index.html"] = index.encode("utf-8")
    writes[destination / "lessons/current.html"] = alias
    # Write the manifest last so it never points to an unvalidated lesson.
    writes[destination / "current.json"] = current_bytes
    for path, data in writes.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return {"chapters":len(chapters),"illustrated_sections":sum(c['section_count'] for c in chapters),"lesson_history":len(current["lessons"])}


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--course-root", type=Path, required=True)
    parser.add_argument("--export", type=Path)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--atlas-only", action="store_true",
                        help="Stage only the independent central-dogma reference")
    scope.add_argument("--chapters-only", action="store_true",
                       help="Stage only the two research chapters; preserve all lesson history")
    args = parser.parse_args(argv)
    if not args.atlas_only and not args.chapters_only and args.export is None:
        parser.error("--export is required unless --atlas-only or --chapters-only is used")
    report = stage_atlas(args.course_root) if args.atlas_only else sync(args.course_root, args.export, chapters_only=args.chapters_only)
    print(json.dumps(report))


if __name__ == "__main__":
    main()
