"""Publish the two latest sourced headlines inline, using only this checkout."""
import argparse
from datetime import date, datetime
from html import escape, unescape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PAGES = ("index.html", "digital-biology/workspace/index.html")
SLOT = re.compile(r'(<p(?: class="section-intro")? data-daily-briefs>).*?(</p>)', re.S)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def headline(day, item, base, field, category):
    key, title = item["id"], item["title"].strip()
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key) or not title:
        raise ValueError(f"Invalid {category} headline for {day}")
    if not any(url.startswith("https://") for _, url in item[field]):
        raise ValueError(f"Missing source for {key}")
    # Links are built from the local routes, never from feed-supplied URLs or HTML.
    return day, f'<a href="{base}{key}" aria-label="{category} · {escape(title)}">{escape(title)}</a>'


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
                                f"/computer-science/#daily/{day}/", "refs", "Computer Science")
        for group in groups:
            if group["articles"]:
                return headline(day, group["articles"][0], f"/computer-science/#daily/{day}/",
                                "refs", "Computer Science")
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


def sync_discovery(home, published):
    """Use the title visitors actually reach, including after an issue rollover."""
    title = re.search(r'<h2 id="aidd-title">[^<]*</h2>\s*<h3>([^<]+)</h3>', published)
    if not title or not title[1].strip():
        raise ValueError("Missing published AI drug discovery headline")
    # Re-escape as text. Never copy article markup into the homepage.
    text = escape(unescape(title[1].strip()))
    rendered, count = re.subn(r'(<span id="discovery-title">)[^<]*(</span>)',
                              lambda m: m[1] + text + m[2], home)
    if count != 1:
        raise ValueError("Expected one AI drug discovery headline on the homepage")
    return rendered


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
            rendered = sync_discovery(rendered, published.read_text(encoding="utf-8"))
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
