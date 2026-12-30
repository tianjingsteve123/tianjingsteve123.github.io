"""Shared date picker and adjacent links for the two daily briefings."""
from datetime import date


def edition_controls(day, dates, *, base, latest, section):
    """Dates are ISO publication days in descending order."""
    position = dates.index(day)
    options = "".join(
        f'<option value="{base}{value}/"{" selected" if value == day else ""}>{date.fromisoformat(value):%b %d, %Y}</option>'
        for value in dates)
    older = (f'<a href="{base}{dates[position + 1]}/" rel="prev">← Previous brief</a>'
             if position + 1 < len(dates) else '<span aria-disabled="true">← Previous brief</span>')
    newer = (f'<a href="{base}{dates[position - 1]}/" rel="next">Next brief →</a>'
             if position else '<span aria-disabled="true">Next brief →</span>')
    return f'''<div class="edition-picker" data-{section}-edition-picker hidden>
<label for="{section}-edition-date">Select a date to open a brief</label>
<select id="{section}-edition-date" name="edition" autocomplete="off">{options}</select></div>
<div class="edition-adjacent"><a href="{latest}">Latest brief</a>{older}{newer}</div>'''
