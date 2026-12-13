(() => {
  const container = document.getElementById('local-notes');
  if (!container) return;

  const storageKey = 'helix-digital-biology-records-v1';
  const recordTypes = new Map([
    ['event', 'Industry notes'], ['topic', 'Projects'], ['task', 'Tasks'],
    ['report', 'Runs'], ['review', 'Reviews'], ['issue', 'Briefs']
  ]);
  const noteFields = [
    ['note', 'Note'], ['summary', 'Summary'], ['snapshot', 'Saved review'],
    ['fact', 'Finding'], ['impact', 'Implications'], ['action', 'Action'],
    ['next', 'Next step'], ['result', 'Result'], ['assumptions', 'Assumptions'],
    ['error', 'Recorded error']
  ];

  function readRecords() {
    try {
      const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(rows)) return [];
      return rows.map(row => row?.record).filter(record =>
        record && typeof record === 'object' && typeof record.id === 'string' &&
        typeof record.kind === 'string' && typeof record.title === 'string'
      );
    } catch {
      return [];
    }
  }

  function addText(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function exportRecords(records) {
    const backup = JSON.stringify({ schema_version: 1, records }, null, 2);
    const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'digital-biology-local-records.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function renderNotes() {
    const records = readRecords();
    const wasOpen = container.open;
    container.replaceChildren();
    container.hidden = records.length === 0;
    if (!records.length) return;

    const label = records.length === 1 ? 'record' : 'records';
    const summary = addText(container, 'summary', '');
    const heading = addText(summary, 'span', 'My saved notes (' + records.length + ' ' + label + ')');
    const counts = new Map();
    for (const record of records) {
      const type = recordTypes.get(record.kind) || 'Other';
      counts.set(type, (counts.get(type) || 0) + 1);
    }
    const breakdown = Array.from(counts, ([type, count]) => type + ':\u00a0' + count);
    addText(heading, 'small', 'Only in this browser · ' + breakdown.join(' · '));
    addText(container, 'p', 'These records come from the earlier workspace.');
    const button = addText(container, 'button', 'Download my records (JSON)');
    button.type = 'button';
    button.addEventListener('click', () => exportRecords(records));

    const list = document.createElement('ul');
    container.append(list);
    for (const record of records) {
      const item = document.createElement('li');
      list.append(item);
      const details = document.createElement('details');
      item.append(details);
      const date = typeof record.date === 'string' && record.date.trim() ? record.date + ' · ' : '';
      const row = addText(details, 'summary', '');
      const title = addText(row, 'span', date + (record.title.trim() || 'Untitled record'));
      let preview = '';
      for (const [key, description] of noteFields) {
        if (typeof record[key] === 'string' && record[key].trim()) {
          if (!preview) preview = record[key].trim().replace(/\s+/g, ' ');
          const paragraph = document.createElement('p');
          addText(paragraph, 'strong', description + ' ');
          paragraph.append(document.createTextNode(record[key]));
          details.append(paragraph);
        }
      }
      if (!preview) {
        preview = 'No text summary saved.';
        addText(details, 'p', 'The JSON download includes the complete record.');
      }
      addText(title, 'small', preview.length > 120 ? preview.slice(0, 120) + '…' : preview);
    }
    container.open = wasOpen;
  }

  renderNotes();
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) renderNotes();
  });
})();
