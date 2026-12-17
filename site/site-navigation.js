(() => {
  const masthead = document.querySelector('[data-sticky-masthead]');
  if (!masthead) return;

  // Use the actual header height, including wrapped links or enlarged text.
  const items = [...masthead.querySelectorAll('.site-nav a')].map(link => ({
    link, section: document.getElementById(link.hash.slice(1))
  })).filter(item => item.section);
  let clearance = 0;
  let active;
  function markLocation() {
    const edge = clearance + Math.min(100, innerHeight * .15);
    let current;
    for (const item of items) {
      if (item.section.getBoundingClientRect().top > edge) break;
      current = item.link;
    }
    if (active === current) return;
    active?.removeAttribute('aria-current');
    current?.setAttribute('aria-current', 'location');
    active = current;
  }

  function measure() {
    const height = Math.ceil(masthead.getBoundingClientRect().height);
    clearance = getComputedStyle(masthead).position === 'sticky' ? height : 0;
    document.documentElement.style.setProperty('--masthead-measured', height + 'px');
    markLocation();
  }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(masthead);
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', markLocation, { passive: true });
  window.addEventListener('pageshow', markLocation);

  // Build a local index from the published text and citations only on first use.
  const find = document.getElementById('find');
  const dialog = document.getElementById('search');
  if (!find || !dialog?.showModal) return;
  const field = dialog.querySelector('input');
  const results = dialog.querySelector('.matches');
  const status = dialog.querySelector('[role="status"]');
  const clean = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const label = element => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll('[aria-hidden]').forEach(el => el.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  let index;
  function buildIndex() {
    const sections = document.querySelectorAll('main .intro, .workspace-home, .about-topic, .demo, .story, .gallery-grid figure, .research-feature, .publication, .career-row, .education');
    return [...sections].map(node => {
      const group = node.closest('.section')?.querySelector('h2');
      const topic = group ? label(group) : node.matches('.intro') ? 'Profile' : 'Briefings';
      const title = label(node.querySelector('h1, h2, h3, figcaption strong, .company'));
      const ids = [...node.querySelectorAll('a[href*="doi.org/"], a[href*="arxiv.org/"]')].map(a => a.href);
      const aliases = node.closest('#background') ? 'CV career' : '';
      return { node, topic, title, key: clean(title), text: clean([topic, aliases, node.id, node.textContent, ...ids].join(' ')) };
    });
  }

  function update() {
    const query = clean(field.value);
    const terms = query.split(' ');
    const matches = field.value.trim() && !query ? [] : index.filter(row => terms.every(t => row.text.includes(t)));
    if (query) {
      const score = row => row.node.id === query ? 2 : Number(row.key.includes(query));
      matches.sort((a, b) => score(b) - score(a));
    }
    results.replaceChildren();
    for (const {node, topic, title} of matches) {
      const link = document.createElement('a');
      link.href = '#' + node.id;
      const category = document.createElement('small');
      category.textContent = topic;
      link.append(category, title);
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        dialog.close();
        node.tabIndex = -1;
        node.focus({ preventScroll: true });
      });
      results.append(link);
    }
    results.scrollTop = 0;
    status.textContent = matches.length
      ? matches.length + (matches.length === 1 ? ' result' : ' results')
      : 'No results on this page. Try a different word.';
  }

  find.hidden = false;
  find.addEventListener('click', () => {
    index ??= buildIndex();
    field.value = '';
    update();
    find.focus({ preventScroll: true });
    dialog.showModal();
    field.focus();
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  field.addEventListener('input', update);
  field.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      results.firstElementChild?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      results.firstElementChild?.click();
    }
  });
})();
