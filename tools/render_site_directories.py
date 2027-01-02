"""Keep the learning entrance and published-edition archive useful without JavaScript."""
from datetime import date
from html import escape
from pathlib import Path
import re

from render_biology_weekly import courses

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'site'
START = '<!-- published editions -->'
END = '<!-- /published editions -->'


def edition_directory(site, available=None):
    paths = (available if available is not None else
             [p.relative_to(site).as_posix() for kind in ('daily', 'deals')
              for p in (site / 'digital-biology' / kind).glob('????-??-??/index.html')])
    dates = {}
    for path in paths:
        found = re.fullmatch(r'digital-biology/(daily|deals)/(\d{4}-\d{2}-\d{2})/index.html', path)
        if found:
            kind, day = found.groups()
            date.fromisoformat(day)
            dates.setdefault(day, {})[kind] = '/' + path.removesuffix('index.html')
    if not dates:
        raise ValueError('No published editions to index')
    rows = []
    for day, entries in sorted(dates.items(), reverse=True):
        links = ' · '.join(f'<a href="{escape(entries[kind], quote=True)}">{label}</a>'
                           for kind, label in (('daily', 'Technology'), ('deals', 'Deals')) if kind in entries)
        rows.append(f'<li><time datetime="{day}">{day}</time> · {links}</li>')
    return ('<section class="source-note" id="published-editions" aria-labelledby="published-editions-title">'
            '<h2 id="published-editions-title">Published daily editions</h2>'
            '<p>Open a dated Technology or Deals edition. This directory lists the editions actually published; '
            'a missing date does not imply a missing file or a daily publication commitment.</p>'
            f'<p class="study-meta">Latest listed edition: <time datetime="{max(dates)}">{max(dates)}</time>. '
            'The older weekly collection continues below.</p>'
            '<ol class="edition-directory">' + ''.join(rows) + '</ol></section>')


def render_archive(site=SITE, available=None):
    path = site / 'digital-biology/archive/index.html'
    source = path.read_text()
    block = START + '\n' + edition_directory(site, available) + '\n' + END
    if source.count(START) != 1 or source.count(END) != 1:
        raise ValueError('Expected one archive directory slot')
    updated = re.sub(re.escape(START) + '.*?' + re.escape(END), lambda _: block, source, flags=re.S)
    path.write_text(updated)


def main():
    (SITE / 'digital-biology/courses/index.html').write_text(courses())
    render_archive()
    print('Rendered learning paths and published edition directory.')


if __name__ == '__main__':
    main()
