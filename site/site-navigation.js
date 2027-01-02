(() => {
  const masthead = document.querySelector('[data-sticky-masthead]');
  if (!masthead) return;

  // A fresh URL alone leaves the browser's cached copy of / intact.
  // Only an explicit refresh link should fetch that document a second time.
  if (location.pathname === '/' && location.search === '?refresh=1') {
    fetch('/', { cache: 'reload' }).then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) return;
      await response.text();
      history.replaceState(history.state, '', '/' + location.hash);
    }).catch(() => { /* Keep the fresh page usable if revalidation fails. */ });
  }

  const links = [...masthead.querySelectorAll('.site-nav a')];
  const menu = document.getElementById('menu-panel');
  const toggle = document.getElementById('menu-toggle');
  if (menu?.showModal && toggle) {
    const nav = masthead.querySelector('.site-nav');
    const desktop = matchMedia('(min-width: 768px)');
    function placeNav() {
      menu.close();
      toggle.hidden = desktop.matches;
      if (desktop.matches) masthead.insertBefore(nav, document.getElementById('find'));
      else menu.append(nav);
    }
    toggle.addEventListener('click', () => {
      menu.showModal();
      toggle.setAttribute('aria-expanded', 'true');
    });
    menu.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
    menu.addEventListener('click', event => {
      if (event.target.closest('button, a') || event.clientX > menu.getBoundingClientRect().right) menu.close();
    });
    window.addEventListener('hashchange', () => menu.close());
    desktop.addEventListener('change', placeNav);
    placeNav();
  }
  const panels = [...document.querySelectorAll('main > .section, main > .intro, main > .features')];
  const sectionTop = document.querySelector('.site-footer a[href="#top"]');
  function selectSection(event) {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* Unknown fragment */ }
    if (id === "main") return;
    const target = document.getElementById(id === 'demos' ? 'workspace' : id);
    const section = target?.closest('main > .section')?.id || 'profile';
    if (sectionTop) sectionTop.href = '#' + section;
    for (const panel of panels) {
      const key = panel.classList.contains('features') ? 'profile' : panel.id;
      panel.classList.toggle('inactive', key !== section);
      if (key !== section) panel.querySelectorAll('video, audio').forEach(media => media.pause());
    }
    for (const link of links) {
      if (link.hash === '#' + section) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    // The profile is already visible on first load. Leave focus at the start
    // of the page so Tab still reaches the skip link and navigation.
    if (!event && id === 'profile') return;
    // Native fragment navigation may have run while the destination was hidden.
    if (target && panels.some(panel => panel.contains(target))) {
      if (!target.matches('a, button, input, [tabindex]')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
      if (target.id === section) window.scrollTo(0, 0);
      else target.scrollIntoView({ block: 'start' });
    } else if (!id || id === 'top') window.scrollTo(0, 0);
  }
  function measure() {
    document.documentElement.style.setProperty('--masthead-measured', Math.ceil(masthead.offsetHeight) + 'px');
  }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(masthead);
  // Show the subject of each link, including on touch screens without tooltips.
  const papers = document.querySelector('.publications');
  if (papers) {
    const chart = document.createElement('nav');
    chart.className = 'paper-years';
    chart.setAttribute('aria-label', 'Selected publications by year');
    const subjects = {
      'paper-fold-cp': 'Fold-CP', 'paper-proteina': 'Proteína', 'paper-t1': 'Cardiac T1',
      'paper-covid': 'COVID-19', 'paper-amyloidosis': 'Amyloidosis',
      'paper-dissection': 'Aortic dissection', 'paper-tb': 'Tuberculosis'
    };
    const years = new Map();
    for (const paper of papers.children) {
      const year = paper.querySelector('.paper-copy h3 + p')?.textContent.match(/· (\d{4}) ·/)?.[1];
      if (!year) continue;
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(paper);
    }
    for (const year of [...years.keys()].sort().reverse()) {
      const group = document.createElement('div');
      group.append(year);
      for (const paper of years.get(year)) {
        const mark = document.createElement('a');
        mark.href = '#' + paper.id;
        mark.title = year + ' · ' + paper.querySelector('h3').textContent.trim();
        mark.textContent = subjects[paper.id] || paper.querySelector('h3').textContent.trim();
        group.append(mark);
      }
      chart.append(group);
    }
    papers.before(chart);
  }

  // Place the paper index before scrolling to a deep-linked citation.
  selectSection();
  document.getElementById('main').classList.add('ready');
  window.addEventListener('hashchange', selectSection);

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
    const sections = document.querySelectorAll('main .intro, .workspace-home, .lab-preview, #biology-weekly, .about-topic, .story, .gallery-grid figure, .research-feature, .publication, [data-home-brief] a, .feature-links a, .field-link');
    const items = [...sections].map(node => {
      const briefs = node.closest('[data-home-brief]');
      if (briefs) {
        const date = briefs.querySelector('time');
        const topic = label(briefs.querySelector('span'));
        const title = label(node);
        const href = node.getAttribute('href');
        const text = searchable([topic, date.dateTime, title, node.dataset.originalTitle, href.split('/').pop()].join(' '));
        return { node, topic, title, key: searchable(title), id: '', href, text };
      }
      if (node.matches('.feature-links a, .field-link')) {
        const title = label(node);
        const topic = label(node.closest('section').querySelector('h2'));
        const href = node.getAttribute('href');
        return { node, topic, title, key: searchable(title), id: '', href,
          text: searchable([topic, title, href, node.getAttribute('aria-label')].join(' ')) };
      }
      const group = node.closest('.section')?.querySelector('h2');
      const topic = group ? label(group) : node.matches('.intro') ? 'Profile' :
        node.id === 'biology-weekly' ? 'Digital Biology · Technology' : 'Briefings';
      const heading = node.querySelector('h1, h2, h3, figcaption strong, #cs-graphic, #discovery-title');
      const title = heading ? label(heading) : node.querySelector('img')?.alt || node.id;
      const ids = [...node.querySelectorAll('a[href*="doi.org/"], a[href*="arxiv.org/"]')].map(a => a.href);
      const kind = node.matches('.publication') ? 'papers publications' : '';
      const text = searchable([topic, kind, node.id, title, node.textContent, ...ids].join(' '));
      const href = node.querySelector('.workspace-home-cta, .kv-chart')?.getAttribute('href')
        || (node.matches('a') ? node.getAttribute('href') : null);
      return { node, topic, title, key: searchable(title), id: clean(node.id), text, href };
    });
    const directory = document.getElementById('workspace-index');
    if (directory) {
      for (const {title, topic, href, keywords} of JSON.parse(directory.textContent)) {
        items.push({ topic, title, href, key: searchable(title), id: '',
          text: searchable([topic, title, keywords, href].join(' ')) });
      }
    }
    // The three earlier projects keep their searchable study links.
    for (const [id, title] of [['rfd4', 'RFD4-Proteina'], ['openmm', 'OpenMM × cuPotential'], ['cardiac-eam', '3D cardiac mapping']]) {
      items.push({ topic: 'Digital Biology', title, href: '/digital-biology/workspace/#' + id,
        key: searchable(title), id: '', text: searchable(id + ' ' + title) });
    }
    return items;
  }

  // Keep the immediate, offline index. Fetch recent editions only on search,
  // and use the same dates and permalinks as RSS readers.
  let editions, loadingEditions = false;
  async function addEditions() {
    const response = await fetch('/feed.xml');
    if (!response.ok) throw new Error('Feed unavailable');
    const rss = new DOMParser().parseFromString(await response.text(), 'application/xml');
    const items = rss.querySelectorAll('channel > item');
    if (!items.length) throw new Error('Empty feed');
    for (const item of items) {
      const read = name => item.querySelector(name)?.textContent.trim() || '';
      const url = new URL(read('link'));
      if (url.origin !== 'https://tianjingsteve123.github.io') continue;
      const day = new Date(read('pubDate'));
      const iso = day.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
      const date = day.toLocaleDateString('en-US', { timeZone: 'Asia/Shanghai', month:'short', day:'numeric', year:'numeric' });
      const title = read('title');
      const topic = read('category') + ' · ' + date;
      const text = searchable([topic, iso, title, read('description')].join(' '));
      const href = url.pathname + url.hash;
      const story = index.find(row => row.node?.matches('.story') &&
        row.node.querySelector('.story-entry')?.pathname === url.pathname);
      if (story) {
        story.text += ' ' + text;
        continue;
      }
      index.push({ topic, title, text, key: searchable(title), id:'', href, edition:true });
      // A date still opens the whole issue. Match specific queries to a
      // published report, even when its title isn't the issue headline.
      if (!/^\/computer-science\/#(?:daily|training|robotics)\/\d{4}-\d{2}-\d{2}$/.test(href)) continue;
      for (const link of item.getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'link')) {
        const target = link.getAttribute('href') || '';
        const name = link.getAttribute('title') || '';
        if (link.getAttribute('rel') !== 'related' || !target.startsWith(url.href + '/')) continue;
        const id = target.slice(url.href.length + 1);
        const split = name.indexOf(' · ');
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || split < 1) continue;
        const project = name.slice(0, split), heading = name.slice(split + 3);
        const path = href + '/' + id;
        const detail = searchable(name + ' ' + id);
        const headline = index.find(row => row.href === path);
        if (headline) {
          headline.text += ' ' + detail;
          headline.parentIssue = href;
          continue;
        }
        index.push({ topic: project + ' · ' + topic, title: heading, key: searchable(heading),
          text: searchable(topic + ' ' + iso) + ' ' + detail, detail, parentIssue:href, id:'', href:path, edition:true });
      }
    }
  }

  function update() {
    const query = clean(field.value);
    const terms = /^\d{4} \d{2} \d{2}$/.test(query) ? [query] : query.split(' ');
    const matches = field.value.trim() && !query ? [] : index.filter(row =>
      (!row.edition || query) && (!row.detail || terms.some(t => row.detail.includes(t))) &&
      terms.every(t => row.text.includes(t)));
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
    // Prefer the direct article over an identical RSS headline. Leave the
    // edition available for searches matching only its date or summary.
    const direct = new Set(matches.filter(row => row.parentIssue).map(row =>
      row.parentIssue + ' ' + clean(row.node?.dataset.originalTitle || row.title)));
    const shown = new Set();
    for (const {node, topic, title, href, id} of matches) {
      if (href && direct.has(href + ' ' + clean(title))) continue;
      const link = document.createElement('a');
      if (node?.hreflang) link.hreflang = node.hreflang;
      const useFragment = id && field.value.trim().startsWith('#') && id === query;
      link.href = !useFragment && href ? href : '#' + node.id;
      if (shown.has(link.href)) continue;
      shown.add(link.href);
      const category = document.createElement('small');
      category.textContent = topic;
      const heading = document.createElement('span');
      if (/[一-鿿]/.test(title)) heading.lang = 'zh';
      heading.textContent = title;
      link.append(category, heading);
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        dialog.close();
        if (href && !useFragment) return;
        if (!node.matches('a[href]')) node.tabIndex = -1;
        node.focus({ preventScroll: true });
      });
      results.append(link);
    }
    results.scrollTop = 0;
    status.textContent = shown.size
      ? shown.size + (shown.size === 1 ? ' result' : ' results')
      : loadingEditions ? 'Checking recent editions…' : 'No matches. Try a title, a topic or a date.';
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
    if (!editions) {
      loadingEditions = true;
      editions = addEditions().catch(() => { editions = null; }).finally(() => {
        loadingEditions = false;
        if (dialog.open && field.value && document.activeElement === field) update();
      });
    }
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
  if (!dialog?.showModal) return;

  const stage = dialog.querySelector('.photo-stage');
  const status = dialog.querySelector('[role="status"]');
  const caption = dialog.querySelector('.photo-caption span');
  const full = dialog.querySelector('.photo-caption a');
  let current, opener, touch, photos;

  function show(index) {
    current = (index + photos.length) % photos.length;
    const link = photos[current];
    // Keep the preview visible while the original loads, even on a slow connection.
    const thumb = link.querySelector('img');
    caption.textContent = thumb.alt;
    full.href = link.href;
    const preview = thumb.cloneNode();
    preview.removeAttribute('srcset');
    preview.removeAttribute('sizes');
    preview.removeAttribute('fetchpriority');
    preview.src = thumb.currentSrc || thumb.src;
    preview.loading = 'eager';
    stage.replaceChildren(preview);
    const image = new Image();
    image.alt = preview.alt;
    image.onload = () => preview.replaceWith(image);
    image.onerror = () => {
      if (stage.contains(preview)) status.textContent = 'Preview only';
    };
    image.src = link.href;
    status.textContent = (current + 1) + ' / ' + photos.length;
  }

  const links = [...document.querySelectorAll('#gallery a[href*=".jpg"], .finding-figure, .paper-figure')];
  links.forEach(link => {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      const group = link.closest('figure, #protein-design, .publications');
      photos = links.filter(a => a.closest('figure, #protein-design, .publications') === group);
      dialog.querySelectorAll('[data-previous],[data-next]').forEach(b => { b.hidden = photos.length === 1; });
      show(photos.indexOf(link));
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
    touch = null;
    opener.focus({ preventScroll: true });
  });
})();
