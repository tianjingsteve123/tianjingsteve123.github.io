"""Render the independently written anticancer-72 review; no upstream data mirror."""
from html import escape
from pathlib import Path
import re
from render_research_collection import page, render_hub, table, link

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'editorial/digital-biology/research-notes/anticancer-molecules-72.md'
DESTINATION = '/digital-biology/workspace/anticancer-molecules-72/'


def inline(text):
    """The source uses only links, emphasis and code spans; raw HTML is escaped."""
    pattern = r'\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`'
    parts, end = [], 0
    for match in re.finditer(pattern, text):
        parts.append(escape(text[end:match.start()]))
        if match.group(1) is not None:
            label, url = match.group(1), match.group(2)
            if not url.startswith(('https://', '/', '#')):
                raise ValueError('Unsupported link destination')
            parts.append(link(label, url))
        elif match.group(3) is not None:
            parts.append('<strong>' + escape(match.group(3)) + '</strong>')
        else:
            parts.append('<code>' + escape(match.group(4)) + '</code>')
        end = match.end()
    return ''.join(parts) + escape(text[end:])


def render():
    lines = SOURCE.read_text().strip().splitlines()
    title = lines.pop(0).removeprefix('# ')
    lead = next(line for line in lines if line.strip())
    lines.remove(lead)
    body, headings, section_open = [], [], False
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        if not line:
            index += 1
            continue
        if line.startswith('## '):
            if section_open:
                body.append('</section>')
            heading = line[3:]
            anchor = 'section-' + str(len(headings) + 1)
            headings.append((heading, '#' + anchor))
            body.append('<section id="' + anchor + '"><h2>' + escape(heading) + '</h2>')
            section_open = True
            index += 1
        elif line.startswith('|'):
            rows = []
            while index < len(lines) and lines[index].strip().startswith('|'):
                cells = [cell.strip() for cell in lines[index].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', cell) for cell in cells):
                    rows.append(cells)
                index += 1
            headers = rows.pop(0)
            if any(len(row) != len(headers) for row in rows):
                raise ValueError('Unequal table row widths')
            body.append(table(headers, [[inline(cell) for cell in row] for row in rows], headings[-1][0]))
        else:
            paragraph = []
            while index < len(lines) and lines[index].strip() and not lines[index].startswith(('## ', '|')):
                paragraph.append(lines[index].strip())
                index += 1
            body.append('<p>' + inline(' '.join(paragraph)) + '</p>')
    if section_open:
        body.append('</section>')
    toc = '<nav class="toc" aria-label="本页目录">' + ''.join(link(*item) for item in headings) + '</nav>'
    page(DESTINATION, title, lead, toc + ''.join(body), '2027-01-02')
    render_hub()
    print('Rendered anticancer-72 review and research collection.')


if __name__ == '__main__':
    render()
