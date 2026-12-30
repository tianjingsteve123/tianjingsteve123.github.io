"""Publish the two latest sourced headlines inline, using only this checkout."""
import argparse
from datetime import date, datetime
from html import escape, unescape
import json
from pathlib import Path
import re

from technology_watch import render_metrics
from notebook_feed import render_feed

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index.html", "digital-biology/workspace/index.html")
SLOT = re.compile(r'(<p(?: class="section-intro")? data-daily-briefs>).*?(</p>)', re.S)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def headline(day, item, base, field, category, *, root=None, project=None):
    key, title = item["id"], item["title"].strip()
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key) or not title:
        raise ValueError(f"Invalid {category} headline for {day}")
    if not any(url.startswith("https://") for _, url in item[field]):
        raise ValueError(f"Missing source for {key}")
    # Links are built from the local routes, never from feed-supplied URLs or HTML.
    href = base + key
    attrs = ""
    if project and re.search(r"[一-鿿]", title):
        # Only display an approved translation for the exact published wording.
        # Revisions and the subsequent English edition can arrive independently.
        path = root / "editorial/home-previews.json"
        preview = read(path).get(href, {}) if path.is_file() else {}
        attrs = f' hreflang="zh" data-original-title="{escape(title)}"'
        if preview.get("original") == title:
            title = preview["english"]
        elif re.fullmatch(r"pr-\d+", key):
            title = f"{project} · PR #{key[3:]}"
        else:
            title = f"{project} update"
        title += " (in Chinese)"
    return day, f'<a href="{href}"{attrs} aria-label="{category} · {escape(title)}">{escape(title)}</a>'


def biology(root):
    # An editorial draft is eligible only after the matching dated article exists.
    deals = root / "site/digital-biology/deals"
    for page in sorted(deals.glob("????-??-??/index.html"), reverse=True):
        day = date.fromisoformat(page.parent.name)
        issue = read(root / f"editorial/digital-biology/deals/{day}.json")
        item = issue["cases"][0]
        if issue["date"] != str(day) or f'id="{item["id"]}"' not in page.read_text(encoding="utf-8"):
            raise ValueError(f"Check deal permalink for {day}")
        return headline(day, item, f"/digital-biology/deals/{day}/#", "references", "Digital Biology")
    raise ValueError("No published deals")


def computing(root):
    folder = root / "site/computer-science"
    for value in read(folder / "issues.json"):
        day = date.fromisoformat(value)
        issue = read(folder / f"daily/{day}.json")
        if issue["date"] != str(day):
            raise ValueError(f"Check issue date for {day}")
        groups = issue.get("communities", [])
        for group in groups:
            if group["project"] == "Hugging Face" and group.get("trending") and group["articles"]:
                # A ranking can be refreshed between the two daily editorial cutoffs.
                observed = datetime.fromisoformat(group["trending"]["observedAt"]).date()
                lead = group["articles"][0]
                return headline(observed, dict(lead, id="hugging-face", title="Hugging Face Trending · " + lead["title"]),
                                f"/computer-science/#daily/{day}/", "refs", "Computer Science", root=root, project=group["project"])
        for group in groups:
            if group["articles"]:
                return headline(day, group["articles"][0], f"/computer-science/#daily/{day}/",
                                "refs", "Computer Science", root=root, project=group["project"])
    raise ValueError("No published developer articles")


def stamp(day):
    return f'<time datetime="{day}">{day:%b}&nbsp;{day.day}</time>'


def summary(bio, cs):
    day, link = bio
    other_day, other_link = cs
    prefix = "" if day == other_day else stamp(other_day) + " · "
    return f"{stamp(day)} · {link} · {prefix}{other_link}"


def sync_profile(home, bio, cs):
    """Each subject on Home gets its own date even if both briefs are from today."""
    for key, label, (day, link) in (("computing", "Inference Daily", cs), ("biology", "Deals", bio)):
        pattern = rf'(<p data-home-brief="{key}">).*?(</p>)'
        item = f'<span>{label} · {stamp(day)}</span>{link}'
        home, count = re.subn(pattern, lambda m: m[1] + item + m[2], home, flags=re.S)
        if count != 1:
            raise ValueError(f"Expected one {key} brief on the homepage")
    return home


def discovery_chart(root, published, title):
    """Opt in per lead. Compute each ratio against its own published baseline."""
    edition = re.search(r'data-lead-issue="(\d{4}-\d{2}-\d{2})"', published)
    day = re.search(r'href="/digital-biology/daily/(\d{4}-\d{2}-\d{2})/" rel="bookmark"', published)
    if not edition or not day:
        return ""
    path = root / "editorial/digital-biology/issues" / (edition[1] + ".json")
    if not path.is_file():
        return ""
    issue = read(path)
    lead = issue.get("highlights", {}).get("aidd", {})
    chart = lead.get("homepage_ratios")
    if not chart or lead.get("title") != title or len(chart["rows"]) != 2:
        return ""

    # Do not pick up a newer editorial draft before the article is rebuilt.
    figures = [m for m in issue.get("technical_metrics", []) if m.get("source_date") == day[1]]
    if not figures or render_metrics(figures) not in published or escape(lead["summary"]) not in published:
        return ""
    metrics = {item["id"]: item for item in figures}
    ratios = []
    for key, label in chart["rows"].items():
        metric = metrics.get(key, {})
        samples = metric.get("series", [])
        if len(samples) != 2 or [s["label"] for s in samples] != chart["series"]:
            return ""
        baseline, measured = (s["value"] for s in samples)
        if not (0 < baseline and 0 < measured):
            return ""
        ratio = measured / baseline
        value = f"{ratio:.2f}×"
        if value not in metric["title"] or value not in title + lead["summary"]:
            return ""
        ratios.append((escape(label), value, ratio))

    peak = max(row[2] for row in ratios)
    bars = "".join(
        f'<span>{label}</span><svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none">'
        f'<rect width="{100 * ratio / peak:.3f}" height="10"/></svg><span>{value}</span>'
        for label, value, ratio in ratios)
    return f'<span class="discovery-bars">{bars}</span><span class="discovery-caption">{escape(chart["caption"])}</span>'


def sync_discovery(home, published, root):
    """Use the title visitors actually reach, including after an issue rollover."""
    title = re.search(r'<h2 id="aidd-title">[^<]*</h2>\s*<h3>([^<]+)</h3>', published)
    if not title or not title[1].strip():
        raise ValueError("Missing published AI drug discovery headline")
    # Re-escape as text. Never copy article markup into the homepage.
    headline_text = unescape(title[1].strip())
    text = escape(headline_text)
    rendered, count = re.subn(r'(<span id="discovery-title">)[^<]*(</span>)',
                              lambda m: m[1] + text + m[2], home)
    if count != 1:
        raise ValueError("Expected one AI drug discovery headline on the homepage")
    chart = discovery_chart(root, published, headline_text)
    return re.sub(r'<!-- discovery chart -->.*?<!-- /discovery chart -->',
                  lambda m: f"<!-- discovery chart -->{chart}<!-- /discovery chart -->", rendered, flags=re.S)


def sync(root, check=False):
    bio, cs = biology(root), computing(root)
    text = summary(bio, cs)
    updates = {}
    for name in PAGES:
        page = root / "site" / name
        original = page.read_text(encoding="utf-8")
        rendered, count = SLOT.subn(lambda m: m[1] + text + m[2], original)
        if count != 1:
            raise ValueError(f"Expected one daily paragraph in {name}")
        if name == "index.html":
            rendered = sync_profile(rendered, bio, cs)
            published = root / "site/digital-biology/index.html"
            rendered = sync_discovery(rendered, published.read_text(encoding="utf-8"), root)
            if 'type="application/rss+xml"' in rendered:
                feed = root / "site/feed.xml"
                xml = render_feed(root / "site")
                if not feed.exists() or feed.read_text(encoding="utf-8") != xml:
                    updates[feed] = xml
        if rendered != original:
            updates[page] = rendered
    if check and updates:
        raise ValueError("Run python3 tools/sync_workspace.py to refresh the workspace")
    for path, content in updates.items():
        path.write_text(content, encoding="utf-8")
    return text


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Only verify existing HTML")
    print(sync(ROOT, parser.parse_args().check))
