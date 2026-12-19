'use strict';
(() => {
  const get = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('en-US');
  function bindChoice(section, render) {
    const group = get(section).querySelector('.choices');
    const buttons = group.querySelectorAll('button');
    const choose = i => {
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
      render(i);
    };
    buttons.forEach((button, i) => button.addEventListener('click', () => choose(i)));
    choose(0);
    group.hidden = false;
  }
  function fill(node, n, label) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const el = document.createElement('span');
      el.setAttribute('aria-hidden', 'true');
      el.textContent = label(i);
      fragment.appendChild(el);
    }
    node.textContent = '';
    node.appendChild(fragment);
  }
  let stage = 0;
  const dtype = get('precision');
  function count(index) {
    stage = index;
    const width = 128, heads = 8, layers = 32;
    const bytes = Number(dtype.value);
    const key = width * bytes, allKeys = heads * key, layer = 2 * allKeys;
    const grid = get('zoom-picture');
    const description = [
      'Each square is one number. Eight rows of 16 make one 128-dimensional key.',
      'Each block is one key vector. All eight belong to the same layer.',
      'Eight keys above, eight values below. Both sets belong to one layer.',
      'Each block is one layer. The two halves are keys and values for the same token.'
    ][index];
    const arithmetic = [
      '128 numbers × ' + bytes + (bytes === 1 ? ' byte' : ' bytes'),
      '8 keys × ' + key + ' bytes',
      allKeys/1024 + ' KiB of K + ' + allKeys/1024 + ' KiB of V',
      '32 layers × ' + layer/1024 + ' KiB'
    ][index];
    const size = [key, allKeys, layer, layer * layers][index];
    grid.dataset.stage = String(index);
    grid.setAttribute('aria-label', description);
    fill(grid, [width,heads,2*heads,layers][index], i =>
      index === 0 ? '' : index === 3 ? String(i+1) : (i < heads ? 'K' : 'V') + (i % heads + 1));
    get('tile-key').textContent = description;
    get('zoom-calc').textContent = arithmetic;
    get('zoom-result').textContent = size < 1024 ? size + ' bytes' : fmt(size / 1024) + ' KiB';
    grid.hidden = false;
  }
  bindChoice('zoom', count);
  dtype.onchange = () => count(stage);
  dtype.parentElement.hidden = false;
  bindChoice('packing', index => {
    const tokens = 4096 * (2 ** index), mib = 128 * tokens / 1024;
    const n = 24 * 1024 / mib, perRow = n / 6;
    const grid = get('pack-grid');
    grid.dataset.across = String(perRow);
    grid.setAttribute('aria-label','Six rows of ' + perRow + (perRow===1 ? ' request.' : ' requests.'));
    fill(grid, n, i => String(i+1));
    get('single-cost').textContent = (mib < 1024 ? mib + ' MiB' : mib/1024 + ' GiB') + ' per request';
    get('pack-total').textContent = n + ' requests';
  });
  const links = Array.from(document.querySelectorAll('.outline a'));
  const sections = links.map(a => get(a.hash.slice(1)));
  let current = -1;
  function mark() {
    const active = sections.filter(s => s.getBoundingClientRect().top <= 150).length - 1;
    if (active === current) return;
    links.forEach((a, i) => {
      if (i === active) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    });
    current = active;
  }
  window.addEventListener('scroll',mark,{passive:true});
  mark();
})();

(() => {
  const figure = document.getElementById('kv-reuse');
  const group = figure.querySelector('.reuse-steps');
  const steps = group.querySelectorAll('button');
  const tokens = figure.querySelectorAll('thead th:not(:first-child)');
  const rows = figure.querySelectorAll('tbody tr');
  const descriptions = [
    'At “Mia”, Q₁ scores only K₁. The one available value, V₁, gets all the weight.',
    'At “likes”, Q₂ scores K₁ and K₂. The resulting weights tell the head how much of V₁ and V₂ to use.',
    'At “apples”, Q₃ scores K₁, K₂ and K₃. The head combines V₁, V₂ and V₃ without using Q₁ or Q₂.'
  ];
  function show(step) {
    steps.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === step));
      if (i === step) tokens[i].setAttribute('aria-current', 'step');
      else tokens[i].removeAttribute('aria-current');
    });
    rows.forEach((row, r) => {
      row.querySelectorAll('td').forEach((cell, i) => {
        const state = i > step ? 'future' : i === step
          ? (r === 0 ? 'active' : 'new') : (r === 0 ? 'done' : 'reused');
        const symbol = document.createElement('b');
        symbol.textContent = i > step ? '—' : 'QKV'[r] + '₁₂₃'[i];
        cell.dataset.state = state;
        cell.textContent = '';
        cell.append(symbol, ' ' + state);
      });
    });
    figure.querySelector('[data-read]').textContent = descriptions[step];
    figure.querySelector('[data-kib]').textContent = (step + 1) + ' × 128 KiB = ' + (step + 1) * 128 + ' KiB';
  }
  steps.forEach((button, i) => button.addEventListener('click', () => show(i)));
  group.hidden = false;
})();
