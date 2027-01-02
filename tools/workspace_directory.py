"""Render both research topics, GitHub projects and offline search at both entrances."""
from hashlib import sha256
from html import escape
import json
import re
from urllib.parse import urlsplit

MARKER = re.compile(r'<!-- workspace directory -->.*?<!-- /workspace directory -->', re.S)
HEADINGS = {"cofold": "cofold-title", "industry-research": "research-2027-title"}
COLLECTION = "editorial/digital-biology/research-notes/research-2027.json"


def render(root, page):
    data = json.loads((root / "editorial/workspace.json").read_text())
    research = json.loads((root / COLLECTION).read_text())
    if [x["id"] for x in data["topics"]] != list(HEADINGS):
        raise ValueError("Expected the cofolding workbench and the industry collection")
    if data["topics"][1]["title"] != research["title"]:
        raise ValueError("Industry collection titles differ")
    heading, subheading = ("h2", "h3") if page == "index.html" else ("h1", "h2")
    parts = [
        '<div class="workspace-directory" data-workspace-directory lang="zh-CN">',
        f'<{heading} class="workspace-directory-title" lang="en" id="projects-heading">{escape(data["title"])}</{heading}>',
        '<div class="workspace-topics">',
    ]
    index = {}

    def add_result(url, title, section, *keywords):
        if not url.startswith("/") or url.startswith("//") or "\\" in url or ".." in urlsplit(url).path.split("/"):
            raise ValueError(f"Invalid public workspace path: {url}")
        index[url] = dict(href=url, title=title, topic=section, keywords=" ".join(keywords))

    for item in data["topics"]:
        key = item["id"]
        anchor = HEADINGS[key]
        (action, target), *related = item["links"]
        title = item["title"]
        eyebrow = escape(item["eyebrow"]).replace(" · ", "&nbsp;· ")
        add_result(target, title, item["eyebrow"], action, item["description"], item.get("keywords", ""))
        parts += [
            f'<article class="workspace-topic" data-workspace-topic="{key}" aria-labelledby="{anchor}">',
            '<div class="workspace-topic-copy">',
            f'<p class="workspace-topic-meta">{eyebrow}</p>',
            f'<{subheading} id="{anchor}"><a class="project-title" href="{escape(target)}">{escape(title)}</a></{subheading}>',
            f'<p class="workspace-topic-description">{escape(item["description"])}</p></div>',
            f'<a class="workspace-topic-primary" href="{escape(target)}">{escape(action)} <span aria-hidden="true">→</span></a>',
            '<div class="workspace-topic-links">',
        ]
        for label, href in related:
            add_result(href, label, title)
            parts.append(f'<a class="workspace-topic-secondary" href="{escape(href)}">{escape(label)}</a>')
        parts.append('</div></article>')
    parts.append('</div>')
    # Both entrances share the cards. With scripts enabled the homepage redirects,
    # so keep its fallback videos inert and avoid fetching previews on the profile.
    cards = (root / "editorial/workspace-projects.html").read_text().strip()
    if page == "index.html":
        cards = re.sub(r'(<\/?)h([234])(?=[ >])', lambda m: m[1] + "h" + str(int(m[2]) + 1), cards)
        cards = "<noscript>" + cards + "</noscript>"
    parts.extend([cards, '</div>'])
    for entry in research["entries"]:
        add_result(entry["url"], entry["title"], entry["kind"], entry["date"], entry["summary"],
                   entry.get("keywords", ""), index.get(entry["url"], {}).get("title", ""))
    # Script data must stay inert even when the title contains markup.
    encoded = json.dumps(list(index.values()), ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    parts.append(f'<script type="application/json" id="workspace-index">{encoded}</script>')
    return '\n'.join(parts)


def sync_directory(root, page, text):
    fragment = render(root, page)
    result, count = MARKER.subn(lambda _: '<!-- workspace directory -->\n' + fragment + '\n<!-- /workspace directory -->', text)
    if count != 1:
        raise ValueError(f"Expected one workspace directory in {page}")
    fingerprint = sha256((root / "site/workspace-directory.css").read_bytes()).hexdigest()[:12]
    result, count = re.subn(r'href="/workspace-directory\.css(?:\?v=[^"]*)?"',
                           f'href="/workspace-directory.css?v={fingerprint}"', result)
    if count != 1:
        raise ValueError(f"Expected the shared workspace stylesheet in {page}")
    return result
