"""Shared date picker and adjacent links for the two daily briefings."""
from datetime import date


def time_label(day):
    d = date.fromisoformat(day)
    return f'<time datetime="{d}">{d:%b} {d.day}, {d.year}</time>'


def edition_navigation(day, dates, *, base, latest, section):
    """Show the same native picker and collapsed date list in both publications."""
    dates = sorted({date.fromisoformat(value).isoformat() for value in dates}
                   | {date.fromisoformat(day).isoformat()}, reverse=True)
    links = "".join(
        f'<li><a href="{base}{value}/"' + (' aria-current="page"' if value == day else '')
        + f'>{time_label(value)}</a></li>'
        for value in dates)
    position = dates.index(day)
    options = "".join(
        f'<option value="{base}{value}/"{" selected" if value == day else ""}>{date.fromisoformat(value):%b %d, %Y}</option>'
        for value in dates)
    older = (f'<a href="{base}{dates[position + 1]}/" rel="prev">← Previous brief</a>'
             if position + 1 < len(dates) else '<span aria-disabled="true">← Previous brief</span>')
    newer = (f'<a href="{base}{dates[position - 1]}/" rel="next">Next brief →</a>'
             if position else '<span aria-disabled="true">Next brief →</span>')
    return f'''<nav class="deal-archive" aria-label="{section.capitalize()} editions">
<div class="edition-picker" data-{section}-edition-picker hidden>
<label for="{section}-edition-date">Select a date to open a brief</label>
<select id="{section}-edition-date" name="edition" autocomplete="off">{options}</select></div>
<div class="edition-adjacent"><a href="{latest}">Latest brief</a>{older}{newer}</div>
<details class="edition-dates"><summary>All published dates ({len(dates)})</summary><ul>{links}</ul></details>
</nav>'''
