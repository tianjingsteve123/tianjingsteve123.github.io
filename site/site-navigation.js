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
  // Keep separated and joined spellings of hyphenated names (Fold-CP, FoldCP).
  const searchable = text => {
    const joined = text.replace(/([\p{L}\p{N}])[-‐‑–/](?=[\p{L}\p{N}])/gu, '$1');
    return clean(joined === text ? text : text + ' ' + joined);
  };
  const label = element => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll('[aria-hidden]').forEach(el => el.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  let index;
  function buildIndex() {
    const sections = document.querySelectorAll('main .intro, .workspace-home, .lab-preview, #biology-weekly, .about-topic, .demo, .story, .gallery-grid figure, .research-feature, .publication, [data-daily-briefs] a');
    return [...sections].map(node => {
      // The generator emits a time before each date change. Shared dates apply
      // to both stories, even when their destination URLs have different dates.
      const briefs = node.closest('[data-daily-briefs]');
      if (briefs) {
        const date = node.previousElementSibling?.matches('time')
          ? node.previousElementSibling : briefs.querySelector('time');
        const field = node.getAttribute('aria-label')?.split(' · ')[0] || 'Briefing';
        const topic = field + ' · ' + label(date);
        const title = label(node);
        const text = searchable([topic, date.dateTime, title].join(' '));
        return { node, topic, title, key: searchable(title), id: '', href: node.getAttribute('href'), text };
      }
      const group = node.closest('.section')?.querySelector('h2');
      const topic = group ? label(group) : node.matches('.intro') ? 'Profile' :
        node.id === 'biology-weekly' ? 'Digital Biology · Technology' : 'Briefings';
      const heading = node.querySelector('h1, h2, h3, figcaption strong, #cs-graphic, #discovery-title');
      const title = heading ? label(heading) : node.querySelector('img')?.alt || node.id;
      const ids = [...node.querySelectorAll('a[href*="doi.org/"], a[href*="arxiv.org/"]')].map(a => a.href);
      const kind = node.matches('.publication') ? 'papers publications' : '';
      const text = searchable([topic, kind, node.id, title, node.textContent, ...ids].join(' '));
      return { node, topic, title, key: searchable(title), id: clean(node.id), text };
    });
  }

  function update() {
    const query = clean(field.value);
    const terms = query.split(' ');
    const matches = field.value.trim() && !query ? [] : index.filter(row => terms.every(t => row.text.includes(t)));
    if (query) {
      // An exact title wins over a slug in another section (Digital Biology).
      // Keep explicit fragment searches such as #digital-biology unambiguous.
      const fragment = field.value.trim().startsWith('#');
      const score = row => {
        if (fragment && row.id === query) return 4;
        if (row.key === query) return 3;
        return row.id === query ? 2 : Number(row.key.includes(query));
      };
      matches.sort((a, b) => score(b) - score(a));
    }
    results.replaceChildren();
    for (const {node, topic, title, href} of matches) {
      const link = document.createElement('a');
      link.href = href || '#' + node.id;
      const category = document.createElement('small');
      category.textContent = topic;
      link.append(category, title);
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        dialog.close();
        if (href) return;
        if (!node.matches('a[href]')) node.tabIndex = -1;
        node.focus({ preventScroll: true });
      });
      results.append(link);
    }
    results.scrollTop = 0;
    status.textContent = matches.length
      ? matches.length + (matches.length === 1 ? ' result' : ' results')
      : 'No results on this page. Try a different word.';
  }

  const viewport = window.visualViewport;
  function fitSearch() {
    if (!viewport || viewport.scale !== 1) return;
    dialog.style.setProperty('--search-height', viewport.height + 'px');
    dialog.style.setProperty('--search-top', viewport.offsetTop + 'px');
  }
  function openSearch() {
    if (dialog.open) return;
    index ??= buildIndex();
    field.value = '';
    update();
    fitSearch();
    viewport?.addEventListener('resize', fitSearch);
    viewport?.addEventListener('scroll', fitSearch);
    dialog.showModal();
  }
  dialog.addEventListener('close', () => {
    viewport?.removeEventListener('resize', fitSearch);
    viewport?.removeEventListener('scroll', fitSearch);
  });
  find.hidden = false;
  find.addEventListener('click', () => {
    find.focus({ preventScroll: true });
    openSearch();
  });
  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
    if (event.target.isContentEditable || event.target.matches('input, textarea, select')) return;
    event.preventDefault();
    openSearch();
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  results.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target.closest('a');
    if (!link) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      link.nextElementSibling?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      (link.previousElementSibling || field).focus();
    }
  });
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

// Keep each photo link usable without the viewer, including in a new tab.
(() => {
  const dialog = document.getElementById('photo-viewer');
  const photos = [...document.querySelectorAll('#days-off .photo-strip a')];
  if (!dialog?.showModal || !photos.length) return;

  const stage = dialog.querySelector('.photo-stage');
  const status = dialog.querySelector('[role="status"]');
  let current, opener, touch;

  function show(index) {
    current = (index + photos.length) % photos.length;
    const link = photos[current];
    // Keep the preview visible while the original loads, even on a slow connection.
    const preview = link.querySelector('img').cloneNode();
    preview.loading = 'eager';
    stage.replaceChildren(preview);
    const image = new Image();
    image.alt = preview.alt;
    image.onload = () => preview.replaceWith(image);
    image.src = link.href;
    status.textContent = (current + 1) + ' / ' + photos.length;
  }

  photos.forEach((link, index) => {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      show(index);
      dialog.showModal();
    });
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-previous]').addEventListener('click', () => show(current - 1));
  dialog.querySelector('[data-next]').addEventListener('click', () => show(current + 1));
  dialog.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft') show(current - 1);
    if (event.key === 'ArrowRight') show(current + 1);
  });
  stage.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener('touchend', event => {
    if (!touch || window.visualViewport?.scale > 1) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(end.clientY - touch.clientY)) {
      show(current + (dx < 0 ? 1 : -1));
    }
    touch = null;
  });
  dialog.addEventListener('close', () => {
    stage.replaceChildren();
    opener.focus({ preventScroll: true });
  });
})();
