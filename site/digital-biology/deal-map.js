/* One edition, categorical coordinates, no inferred monetary scale. */
(() => {
  const root = document.getElementById('deal-map');
  if (!root) return;
  const embedded = root.querySelector('[data-deal-map-payload]');
  let payload;
  try { payload = JSON.parse(embedded.textContent); } catch (_) { return; }
  if (!Array.isArray(payload.cases) || !payload.cases.length) return;
  const cases = new Map(payload.cases.map(row => [row.id, row]));
  const nodes = [...root.querySelectorAll('[data-map-id]')];
  const filters = [...root.querySelectorAll('[data-map-filter]')];
  const query = root.querySelector('#deal-map-search');
  const investorSelect = root.querySelector('[data-map-investor]');
  const fundIndex = new Map((payload.funds || []).map(fund => [fund.id, fund]));
  const detail = root.querySelector('[data-map-detail]');
  const status = root.querySelector('[data-map-status]');
  const chart = root.querySelector('.dm-chart');
  const viewButtons = [...root.querySelectorAll('[data-map-view]')];
  const panels = [...root.querySelectorAll('[data-map-panel]')];
  const comparisonBody = root.querySelector('[data-compare-body]');
  const comparisonRows = new Map([...root.querySelectorAll('[data-compare-id]')].map(row => [row.dataset.compareId, row]));
  const sortSelect = root.querySelector('[data-compare-sort]');
  const downloadButton = root.querySelector('[data-compare-download]');
  const economicsLabels = [['rights', 'Rights'], ['initial', 'Initial consideration'], ['contingent', 'Contingent payments'], ['royalties', 'Royalties'], ['financing', 'Financing']];
  const economicsMissing = 'Not separately recorded — see analysis';
  let activeType = 'all';
  let visibleRows = [];
  let selectedId = null;
  let announceTimer;
  const setText = (name, value) => {
    const element = detail.querySelector(`[data-detail-${name}]`);
    if (element) element.textContent = value || 'Not disclosed';
  };
  const selectCase = (id, userAction = false) => {
    const row = cases.get(id);
    if (!row) return;
    if (selectedId !== id) detail.querySelector('[data-detail-economics]').open = false;
    selectedId = id;
    nodes.forEach(node => node.setAttribute('aria-pressed', String(node.dataset.mapId === id)));
    detail.dataset.mapType = row.type;
    setText('index', String(row.index).padStart(2, '0') + ' /');
    setText('type', row.type_label);
    setText('asset', row.asset);
    setText('parties', row.parties);
    const date = detail.querySelector('[data-detail-date]');
    date.dateTime = row.event_date;
    date.textContent = row.event_date;
    setText('status', row.status);
    setText('amount', row.amount);
    setText('modality', row.modality);
    setText('stage', row.stage);
    setText('targets', row.targets.join(' · '));
    detail.querySelector('[data-detail-targets]').parentElement.hidden = !row.targets.length;
    setText('evidence', row.evidence_gate || row.watch);
    const finding = document.getElementById(id)?.querySelector('.evidence-note');
    detail.querySelector('.dm-finding')?.remove();
    if (finding) {
      // Keep the original text nodes available to both language versions.
      const note = document.createElement('p');
      note.className = 'dm-finding';
      note.append(row.review_finding, ' ');
      finding.querySelectorAll('a').forEach(link => {
        const copy = link.cloneNode(true);
        const ref = row.references.find(item => item.url === link.getAttribute('href'));
        if (ref) {
          copy.title = ref.label;
          copy.setAttribute('aria-label', ref.label);
        }
        note.append(copy);
      });
      detail.querySelector('.dm-detail-amount').after(note);
    }
    const economicsSection = detail.querySelector('[data-detail-economics]');
    const economicsList = detail.querySelector('[data-detail-economics-list]');
    economicsList.replaceChildren();
    economicsLabels.forEach(([key, label]) => {
      const value = row.economics && row.economics[key];
      if (typeof value !== 'string' || !value.trim()) return;
      const pair = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      pair.append(term, description);
      economicsList.append(pair);
    });
    economicsSection.hidden = !economicsList.children.length;
    const investorSection = detail.querySelector('[data-detail-funds]');
    const investorList = detail.querySelector('[data-detail-fund-list]');
    investorList.replaceChildren();
    const disclosedFunds = (row.fund_links || []).filter(link => fundIndex.has(link.fund_id));
    disclosedFunds.forEach(link => {
      const item = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = link.entity || fundIndex.get(link.fund_id).name;
      const role = document.createElement('span');
      role.textContent = link.role;
      item.append(name, role);
      try {
        const url = new URL(link.url);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          const source = document.createElement('a');
          source.href = url.href;
          source.rel = 'noreferrer';
          source.textContent = 'Participation disclosure ↗';
          item.append(source);
        }
      } catch (_) { /* The role remains text if a malformed link reaches the UI. */ }
      investorList.append(item);
    });
    investorSection.hidden = !disclosedFunds.length;
    detail.querySelector('[data-detail-analysis]').href = row.anchor;
    const source = detail.querySelector('[data-detail-source]');
    source.href = row.primary_source.url;
    source.title = row.primary_source.label;
    detail.hidden = false;
    if (userAction && window.matchMedia('(max-width: 58rem)').matches) {
      detail.scrollIntoView({block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    }
  };
  // Search either language, including after the reader switches with a filter active.
  const labels = JSON.parse(document.querySelector('[data-deals-translations]')?.textContent || '{}');
  const searchable = new Map(payload.cases.map(row => {
    const fields = [row.parties, row.title, row.asset, row.modality, ...row.targets,
      row.target_context, row.stage, row.status, row.evidence_gate, row.watch, row.review_finding,
      row.amount, row.terms, row.rationale, row.risk, row.competition,
      ...(row.fund_links || []).flatMap(link => [link.entity, link.role, fundIndex.get(link.fund_id)?.name])].filter(Boolean);
    return [row.id, fields.flatMap(value => [value, labels[value] || '']).join(' ').toLocaleLowerCase()];
  }));
  const updateComparison = () => {
    const order = sortSelect.value;
    visibleRows.sort((a, b) => {
      if (order === 'date') return b.event_date.localeCompare(a.event_date) || a.index - b.index;
      if (order === 'asset') return a.asset.localeCompare(b.asset, undefined, {sensitivity: 'base'}) || a.index - b.index;
      return a.index - b.index;
    });
    const ids = new Set(visibleRows.map(row => row.id));
    comparisonRows.forEach((element, id) => { element.hidden = !ids.has(id); });
    visibleRows.forEach(row => comparisonBody.append(comparisonRows.get(row.id)));
    root.querySelector('[data-compare-scroll]').hidden = !visibleRows.length;
    root.querySelector('[data-compare-empty]').hidden = !!visibleRows.length;
    downloadButton.disabled = !visibleRows.length;
  };
  const applyFilters = (announce = true) => {
    const needle = query.value.trim().toLocaleLowerCase();
    const investor = investorSelect ? investorSelect.value : 'all';
    const visible = [];
    visibleRows = [];
    nodes.forEach(node => {
      const row = cases.get(node.dataset.mapId);
      const investorMatches = investor === 'all' || (row.fund_links || []).some(link =>
        fundIndex.has(link.fund_id) && (investor === 'tracked' || link.fund_id === investor));
      const matches = investorMatches && (activeType === 'all' || row.type === activeType) && (!needle || searchable.get(row.id).includes(needle));
      node.hidden = !matches;
      if (matches) { visible.push(row.id); visibleRows.push(row); }
    });
    root.querySelectorAll('[data-map-focus]').forEach(band => {
      band.hidden = ![...band.querySelectorAll('[data-map-id]')].some(node => !node.hidden);
    });
    root.querySelectorAll('[data-map-cell]').forEach(cell => {
      const hasVisible = [...cell.querySelectorAll('[data-map-id]')].some(node => !node.hidden);
      cell.dataset.empty = String(!hasVisible);
      cell.querySelector('.dm-cell-nodes').dataset.allHidden = String(!hasVisible);
    });
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mapFilter === activeType)));
    chart.hidden = !visible.length;
    root.querySelector('[data-map-empty]').hidden = !!visible.length;
    const emptyMessage = investor === 'all'
      ? 'Try a different company, asset or target, or clear the filters.'
      : 'No verified cases match these filters in this edition. This does not establish that the investor is inactive. Try another investor or clear the filters.';
    root.querySelector('[data-map-empty-message]').textContent = emptyMessage;
    root.querySelector('[data-compare-empty-message]').textContent = emptyMessage;
    updateComparison();
    if (!visible.length) {
      detail.hidden = true;
      selectedId = null;
      nodes.forEach(node => node.setAttribute('aria-pressed', 'false'));
    } else if (!visible.includes(selectedId)) {
      selectCase(visible[0]);
    }
    const message = `Showing ${visible.length} of ${nodes.length} cases`;
    clearTimeout(announceTimer);
    if (announce) announceTimer = setTimeout(() => { status.textContent = message; }, 200);
    else status.textContent = message;
  };
  nodes.forEach(node => {
    node.setAttribute('role', 'button');
    node.setAttribute('aria-controls', 'deal-map-detail');
    node.setAttribute('aria-pressed', 'false');
    node.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectCase(node.dataset.mapId, true);
    });
    node.addEventListener('keydown', event => {
      if (event.key === ' ') { event.preventDefault(); node.click(); }
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const visible = nodes.filter(item => !item.hidden);
      const index = visible.indexOf(node);
      let next = index;
      if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % visible.length;
      if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index - 1 + visible.length) % visible.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = visible.length - 1;
      event.preventDefault();
      visible[next].focus();
      selectCase(visible[next].dataset.mapId);
    });
  });
  filters.forEach(button => button.addEventListener('click', () => {
    activeType = button.dataset.mapFilter;
    applyFilters();
  }));
  const setView = view => {
    viewButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mapView === view)));
    panels.forEach(panel => { panel.hidden = panel.dataset.mapPanel !== view; });
  };
  viewButtons.forEach(button => button.addEventListener('click', () => setView(button.dataset.mapView)));
  sortSelect.addEventListener('change', updateComparison);
  // Quote every cell; neutralize formulas even when preceded by whitespace or controls.
  const csvCell = value => {
    let text = String(value == null ? '' : value);
    if (/^[\s\u0000-\u001f\u007f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  downloadButton.addEventListener('click', () => {
    if (!visibleRows.length) return;
    const headers = ['Source order', 'Asset', 'Parties', 'Transaction type', 'Event date', 'Status', 'Rights', 'Stage / scope at disclosure', 'Initial consideration', 'Contingent payments', 'Royalties', 'Financing', 'Original source URL', 'Full analysis URL', 'Issue date', 'Issue cutoff'];
    const records = visibleRows.map(row => {
      const economics = row.economics || {};
      return [row.index, row.asset, row.parties, row.type_label, row.event_date, row.status,
        economics.rights || economicsMissing, row.stage, economics.initial || economicsMissing,
        economics.contingent || economicsMissing, economics.royalties || economicsMissing,
        economics.financing || economicsMissing, row.primary_source.url,
        new URL(row.permalink || row.anchor, window.location.href).href, payload.edition_date, payload.cutoff];
    });
    const csv = '\ufeff' + [headers, ...records].map(record => record.map(value => csvCell(
      typeof value === 'string' && window.DealsLanguage ? window.DealsLanguage.translate(value) : value)).join(',')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8;'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `deal-comparison-${String(payload.edition_date).replace(/[^0-9-]/g, '')}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  query.addEventListener('input', () => applyFilters());
  if (investorSelect) investorSelect.addEventListener('change', () => applyFilters());
  root.querySelectorAll('[data-map-reset]').forEach(button => button.addEventListener('click', () => {
    activeType = 'all';
    query.value = '';
    if (investorSelect) investorSelect.value = 'all';
    applyFilters();
    query.focus({preventScroll: true});
  }));
  // Collapse only the long mobile table of contents. The original links work
  // without scripts and on wider screens. Each option shares its case anchor.
  const index = document.getElementById('deal-index');
  if (index) {
    const label = document.createElement('label');
    label.className = 'deal-jump';
    label.append('In this brief');
    const picker = document.createElement('select');
    picker.add(new Option('Jump to a deal', ''));
    payload.cases.forEach(row => picker.add(new Option(row.title, row.anchor)));
    picker.addEventListener('change', () => {
      const anchor = picker.value;
      picker.value = '';
      if (!anchor) return;
      location.hash = anchor;
      document.getElementById(anchor.slice(1))?.focus({preventScroll:true});
    });
    index.prepend(label);
    label.append(picker);
  }
  root.classList.add('dm-enhanced');
  root.querySelector('[data-map-instruction]').textContent = 'Select a node to preview its evidence. Open the analysis for the complete case.';
  root.querySelector('[data-map-controls]').hidden = false;
  root.querySelector('[data-compare-controls]').hidden = false;
  setView('map');
  selectCase(payload.cases[0].id);
  applyFilters(false);
})();
