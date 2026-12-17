/* The course remains independently authored and served. Embed approved bytes. */
window.CourseBridge = (() => {
  let manifest = null;
  let error = '';
  let selected = '';
  let observer = null;
  const verified = new Set();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const base = new URL('/digital-biology/course/', location.href);
  const today = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const current = () => manifest?.lessons.find(row => row.href === selected) || manifest?.current;
  const link = row => new URL(row.href, base).href;
  const label = row => row.date === today() ? 'Today’s lesson' : 'Latest lesson';
  const metadata = row => `${row.date} · ${row.estimated_minutes} min · ${row.pillar}`;
  const valid = row => row && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
    /^[a-f0-9]{64}$/.test(row.content_sha256) && row.approval_status === 'approved' &&
    row.href === `lessons/${row.date}-${row.content_sha256.slice(0, 16)}.html` &&
    ['title', 'objective', 'pillar', 'object_id'].every(key => typeof row[key] === 'string') &&
    Number.isFinite(row.estimated_minutes) && row.estimated_minutes >= 10 && row.estimated_minutes <= 20;
  const refresh = () => { if (typeof render === 'function') render(); };
  async function request(url) {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }
  async function load() {
    error = '';
    try {
      const data = await (await request(new URL('current.json', base))).json();
      if (data.schema_version !== 'digital-bio-public-course.v1' || !valid(data.current) ||
          !Array.isArray(data.lessons) || !data.lessons.every(valid) ||
          !data.lessons.some(row => row.href === data.current.href)) throw new Error('Invalid course manifest');
      manifest = data;
    } catch (cause) {
      error = 'The lesson is temporarily unavailable. Please try again.';
    }
    refresh();
  }
  function summary() {
    const row = manifest?.current;
    if (!row) return '<section class="course-entry course-entry-pending"><div><h2>Digital Biology course</h2><p>' +
      (error || 'Loading the lesson…') + '</p></div><a class="btn" href="/digital-biology/course/lessons/current.html">Open full lesson</a></section>';
    const earlier = manifest.lessons.filter(item => item.href !== row.href);
    const list = earlier.length && !document.querySelector('.course-heading a[href="/digital-biology/course/"]') ? '<nav class="past-lessons" aria-label="Earlier lessons"><h3>Earlier lessons</h3>' +
      earlier.map(item => '<a href="' + escape(link(item)) + '">' + escape(item.title) +
        '<small>' + escape(item.date + ' · ' + item.estimated_minutes + ' min') + '</small></a>').join('') + '</nav>' : '';
    return '<section class="course-entry"><div><span class="course-kicker">' + label(row) + '</span><h2>' +
      escape(row.title) + '</h2><p>' + escape(metadata(row)) + '</p><p class="lesson-objective">' +
      escape(row.objective) + '</p></div><div class="lesson-actions"><a class="btn primary" href="#lab/lesson">Read lesson</a>' +
      '</div></section>' + list;
  }
  function panel() {
    const row = current();
    if (!row) return '<section class="course-message" role="status"><h2>Digital Biology course</h2><p>' +
      (error || 'Loading the lesson…') + '</p>' + (error ? '<button class="btn" data-course-retry>Try again</button>' : '') + '</section>';
    const options = manifest.lessons.map(item => '<option value="' + escape(item.href) + '" ' +
      (item.href === row.href ? 'selected' : '') + '>' + escape(item.date + ' · ' + item.title) + '</option>').join('');
    return '<section class="course-reading"><div class="course-toolbar"><label>Lesson<select id="course-lesson-select">' + options +
      '</select></label><a class="btn" href="' + escape(row.href === manifest.current.href ? '/digital-biology/course/lessons/current.html' : link(row)) + '" target="_blank" rel="noopener">Open full lesson ↗</a></div>' +
      '<p class="course-version">' + escape(metadata(row)) + '</p><p id="course-load-status" role="status">Checking the lesson…</p>' +
      '<iframe id="course-frame" title="' + escape(row.title) + '" data-lesson-href="' + escape(row.href) +
      '" hidden sandbox="allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox"></iframe></section>';
  }
  async function mount() {
    observer?.disconnect();
    const frame = document.getElementById('course-frame');
    if (!frame) return;
    const row = current();
    const status = document.getElementById('course-load-status');
    try {
      if (!verified.has(row.href)) {
        const bytes = await (await request(link(row))).arrayBuffer();
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
          .map(b => b.toString(16).padStart(2, '0')).join('');
        if (hash !== row.content_sha256) throw new Error('Lesson hash mismatch');
        verified.add(row.href);
      }
      if (!frame.isConnected) return;
      frame.onload = () => {
        if (!frame.isConnected) return;
        const doc = frame.contentDocument;
        const resize = () => { frame.style.height = Math.ceil(doc.body.getBoundingClientRect().height + 24) + 'px'; };
        observer = new ResizeObserver(resize);
        observer.observe(doc.body);
        resize();
      };
      frame.hidden = false;
      frame.src = link(row);
      status.textContent = '';
      frame.dataset.verifiedSha256 = row.content_sha256;
    } catch (cause) {
      if (frame.isConnected) status.textContent = 'The lesson could not be loaded or verified. Please try again.';
    }
  }
  document.addEventListener('change', event => {
    if (event.target.id === 'course-lesson-select') { selected = event.target.value; refresh(); }
  });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-course-retry]')) load();
  });
  return { summary, panel, mount, load };
})();
