"""Publish a readable latest Inference Daily before JavaScript enhancement.

The HTML and browser app use the same dated JSON. Run during the Pages build,
after the issue sources have been validated; no network requests are needed.
"""
from datetime import date
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / 'site' / 'computer-science'
START = '<!-- cs-static:start -->'
END = '<!-- cs-static:end -->'
PROJECTS = ('vLLM', 'SGLang', 'Strata', 'Hugging Face', 'InferenceX')


def e(value):
    return escape(str(value), quote=True)


def slug(value):
    return re.sub(r'[^a-z0-9-]', '', value.lower().replace(' ', '-'))


def language(value):
    return ' lang="zh-CN"' if re.search(r'[\u4e00-\u9fff]', value) else ''


def references(refs):
    result = []
    for label, url in refs:
        if not re.fullmatch(r'https://[^\s<>"\\]+', url):
            raise ValueError(f'Invalid source URL: {url!r}')
        result.append(f'<a href="{e(url)}" rel="noopener noreferrer">{e(label)} ↗</a>')
    return '<div class="sources">' + ''.join(result) + '</div>'


def chart_table(chart):
    if not chart or not chart.get('rows'):
        return ''
    rows = chart['rows']
    intervals = chart.get('intervals')
    if intervals and len(intervals) != len(rows):
        raise ValueError('Chart rows and confidence intervals must agree')
    unit = chart.get('unit', '')
    head = '<th scope="col">Model / configuration</th><th scope="col">' + e(unit or 'Value') + '</th>'
    if intervals:
        head += '<th scope="col">95% interval</th>'
    body = []
    for i, row in enumerate(rows):
        label, value = row[:2]
        cells = f'<th scope="row">{e(label)}</th><td>{e(value)}</td>'
        if intervals:
            cells += '<td>' + '–'.join(e(v) for v in intervals[i]) + '</td>'
        body.append('<tr>' + cells + '</tr>')
    return ('<div class="static-table" role="region" tabindex="0" aria-label="' + e(chart.get('label', 'Reported comparison')) + '">'
            '<table><caption>' + e(chart.get('label', 'Reported comparison')) + '</caption><thead><tr>' + head +
            '</tr></thead><tbody>' + ''.join(body) + '</tbody></table></div>')


def render_report(data):
    day = date.fromisoformat(data['date']).isoformat()
    groups = []
    for name in PROJECTS:
        group = next((g for g in data.get('communities', [])
                      if ('InferenceX' if g['project'] == 'InferenceMAX' else g['project']) == name), None)
        if group:
            groups.append({**group, 'project': name})
    if not groups:
        raise ValueError('The latest issue must contain developer communities')
    # Match the app's handling of older mixed industry/developer editions.
    mixed = len(groups) != len(data.get('communities', [])) or data.get('events') or data.get('lessonArticles')
    meta = data.get('communityBrief', {}) if mixed else data
    cutoff = meta.get('cutoff')
    stamp = f'<time datetime="{day}">{day}</time>'
    if cutoff:
        stamp += ' · As of ' + e(cutoff) + ' UTC+8'
    parts = [f'<div id="report" aria-busy="false" data-static-day="{day}">',
             f'<p class="static-stamp">Published Inference Daily · {stamp}</p>',
             '<p class="lead"' + language(meta.get('lead', '')) + '>' + e(meta.get('lead', '')) + '</p>',
             '<nav class="projects static-projects" aria-label="Projects in the published issue">' +
             ''.join(f'<a href="#story-{slug(g["project"])}">{e(g["project"])} <span>{len(g.get("articles", []))}</span></a>' for g in groups) + '</nav>']
    for group in groups:
        project = slug(group['project'])
        parts.append(f'<section class="project" id="story-{project}" aria-labelledby="heading-{project}"><h2 id="heading-{project}">{e(group["project"])}</h2>')
        if group.get('note'):
            parts.append('<p class="project-note"' + language(group['note']) + '>' + e(group['note']) + '</p>')
        if group.get('trending'):
            snapshot = group['trending']
            parts.append('<p class="meta">Trending snapshot · ' + e(snapshot['observedAt']) + '</p><ul>')
            parts.extend(f'<li><a href="https://huggingface.co/{e(model)}">{e(model)}</a></li>' for model in snapshot.get('models', []))
            parts.append('</ul>')
        for article in group.get('articles', []):
            key = slug(article['id'])
            parts.append(f'<article class="event" id="story-{key}"' + language(article['body']) + '>')
            stamp = e(article.get('status', ''))
            if article.get('sourceDate'):
                stamp += f' · <time datetime="{e(article["sourceDate"])}">{e(article["sourceDate"])}</time>'
            parts.append(f'<div class="byline">{stamp}</div><h3>{e(article["title"])}</h3>')
            parts.append('<p>' + e(article['body']) + '</p>')
            parts.append(chart_table(article.get('chart')))
            parts.append('<p class="interpretation">' + e(article.get('implication', '')) + '</p>')
            parts.append(references(article.get('refs', [])) + '</article>')
        if not group.get('articles'):
            parts.append('<p>No verified update in this edition.</p>')
        parts.append('</section>')
    parts.append('<div class="sources static-reading"><a href="systems/">Computer Systems course →</a>'
                 '<a href="kv-cache/">KV cache tutorial →</a>'
                 f'<a href="daily/{day}.json">Dated source data ↗</a><a href="/feed.xml">RSS ↗</a></div></div>')
    return '\n'.join(parts)


def update(root=ROOT):
    dates = json.loads((root / 'issues.json').read_text())
    if not dates or dates != sorted(set(dates), reverse=True):
        raise ValueError('Issue index must be nonempty, unique and newest first')
    latest = dates[0]
    data = json.loads((root / 'daily' / (latest + '.json')).read_text())
    if data['date'] != latest:
        raise ValueError('Latest issue date does not match its path')
    target = root / 'index.html'
    text = target.read_text()
    if text.count(START) != 1 or text.count(END) != 1:
        raise ValueError('Expected exactly one static-render block')
    block = START + '\n' + render_report(data) + '\n    ' + END
    text = re.sub(re.escape(START) + '.*?' + re.escape(END), lambda _: block, text, flags=re.S)
    text = re.sub(r'(<select id="issueDate" disabled>).*?(</select>)',
                  lambda m: m[1] + f'<option value="{latest}">{latest}</option>' + m[2], text, flags=re.S)
    description = f'Inference Daily · {latest}. ' + data.get('lead', '')
    for attribute in ('name="description"', 'property="og:description"'):
        text = re.sub(r'(<meta ' + attribute + r' content=")[^"]*(">)',
                      lambda m: m[1] + e(description) + m[2], text)
    title = f'Inference Daily · {latest} | Computer Science · Tianjing Zhang'
    text = re.sub(r'<title>.*?</title>', '<title>' + e(title) + '</title>', text)
    text = re.sub(r'(<meta property="og:title" content=")[^"]*(">)', lambda m: m[1] + e(title) + m[2], text)
    for asset in ('app.js', 'static-daily.css'):
        digest = sha256((root / asset).read_bytes()).hexdigest()[:12]
        text = re.sub(re.escape(asset) + r'\?v=[a-f0-9]+', asset + '?v=' + digest, text)
    target.write_text(text)
    return latest


if __name__ == '__main__':
    print('Rendered static Inference Daily: ' + update())
