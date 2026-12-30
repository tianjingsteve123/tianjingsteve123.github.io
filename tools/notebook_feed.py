"""Build a small RSS feed from public pages only. No drafts or browser state."""
from datetime import date, datetime, timedelta, timezone
from email.utils import format_datetime
from html import unescape
import json
import re
import xml.etree.ElementTree as ET

HOME = 'https://tianjingsteve123.github.io/'
ESSAYS = ('digital-biology/biomni-swarm-zh/', 'digital-biology/ai-discovered-zh/',
          'digital-biology/pairformer-zh/',
          'research/context-memory/', 'luv-sic/en/', 'research/imaging-notes/', 'coffee/')
ATOM = 'http://www.w3.org/2005/Atom'


def public_page(page, category, day=None):
    html = page.read_text(encoding="utf-8")
    title = unescape(re.search(r'<title>([^<]+)</title>', html)[1])
    title = re.split(r' [·|—] (?:Daily deals|Tianjing Zhang)', title)[0]
    description = unescape(re.search(r'<meta name="description" content="([^"]+)"', html)[1])
    if category == 'Technology':
        # The permanent URL identifies a week. The report can be updated midweek.
        day = date.fromisoformat(re.search(r'data-through="(\d{4}-\d\d-\d\d)"', html)[1])
    elif not day:
        day = date.fromisoformat(re.search(r'<time datetime="(\d{4}-\d\d-\d\d)"', html)[1])
    return day, category, title, description


def entries(site):
    for path in ESSAYS:
        yield (*public_page(site / path / 'index.html', 'Notebook'), HOME + path, ())
    for path, category in [('deals', 'Deals'), ('weeks', 'Technology')]:
        pages = (site / 'digital-biology' / path).glob('????-??-??/index.html')
        for page in sorted(pages, reverse=True)[:14]:
            day = date.fromisoformat(page.parent.name)
            yield (*public_page(page, category, day), HOME + page.parent.relative_to(site).as_posix() + '/', ())
    cs = site / 'computer-science'
    for category, index, route in [('Inference Daily', 'issues.json', 'daily'),
                                   ('Training Daily', 'training-issues.json', 'training'),
                                   ('Robotics Daily', 'robotics-issues.json', 'robotics')]:
        for stamp in json.loads((cs / index).read_text())[:14]:
            day = date.fromisoformat(stamp)
            issue = json.loads((cs / f'{route}/{day}.json').read_text())
            stories = [(g['project'], a) for g in issue.get('communities', []) for a in g['articles']]
            if stories:
                yield day, category, stories[0][1]['title'], issue['lead'], HOME + f'computer-science/#{route}/{day}', stories


def render_feed(site):
    ET.register_namespace('atom', ATOM)
    rss = ET.Element('rss', version='2.0')
    channel = ET.SubElement(rss, 'channel')
    for field, text in [('title', 'Tianjing Zhang · Notes and briefings'), ('link', HOME),
                        ('description', 'AI systems, digital biology and personal essays by Tianjing Zhang.'),
                        ('language', 'en')]:
        ET.SubElement(channel, field).text = text
    ET.SubElement(channel, f'{{{ATOM}}}link', href=HOME + 'feed.xml', rel='self', type='application/rss+xml')
    for day, category, title, description, link, stories in sorted(entries(site), key=lambda row: row[0], reverse=True):
        item = ET.SubElement(channel, 'item')
        # Entries have edition dates only. Normalize to the start of the issue day in Shanghai.
        published = datetime.combine(day, datetime.min.time(), timezone(timedelta(hours=8)))
        for field, value in [('title', title), ('link', link), ('category', category),
                             ('description', description), ('pubDate', format_datetime(published))]:
            ET.SubElement(item, field).text = value
        ET.SubElement(item, 'guid', isPermaLink='true').text = link
        # Keep one subscription item per issue. Search uses these permalinks
        # without fetching the individual daily JSON files or indexing drafts.
        for project, article in stories:
            ET.SubElement(item, f'{{{ATOM}}}link', rel='related',
                          href=link + '/' + article['id'], title=project + ' · ' + article['title'])
    ET.indent(rss)
    return ET.tostring(rss, encoding='utf-8', xml_declaration=True).decode('utf-8') + '\n'

