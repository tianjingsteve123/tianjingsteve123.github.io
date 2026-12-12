(() => {
  const container = document.getElementById('local-notes');
  if (!container) return;

  const storageKey = 'helix-digital-biology-records-v1';
  const noteFields = [
    ['note', 'Note'], ['summary', 'Summary'], ['snapshot', 'Saved review'],
    ['fact', 'Finding'], ['impact', 'Implications'], ['action', 'Action'],
    ['next', 'Next step'], ['error', 'Recorded error']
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
    addText(container, 'summary', 'My saved notes (' + records.length + ' ' + label + ')');
    addText(container, 'p', 'These records from the earlier workspace are stored in this browser.');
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
      const date = typeof record.date === 'string' ? record.date + ' · ' : '';
      addText(details, 'summary', date + record.title);
      for (const [key, description] of noteFields) {
        if (typeof record[key] === 'string' && record[key].trim()) {
          const paragraph = document.createElement('p');
          addText(paragraph, 'strong', description + ' ');
          paragraph.append(document.createTextNode(record[key]));
          details.append(paragraph);
        }
      }
      if (details.children.length === 1) {
        addText(details, 'p', 'The JSON download includes the complete record.');
      }
    }
    container.open = wasOpen;
  }

  renderNotes();
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) renderNotes();
  });
})();
