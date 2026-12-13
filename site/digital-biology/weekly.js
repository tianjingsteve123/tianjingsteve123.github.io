// The weekly edition is readable as static HTML. Only the embedded course
// and old bookmarks need browser-side routing.
(() => {
  const desk = document.getElementById('weekly');
  const reader = document.getElementById('reader');
  if (!desk || !reader) return;
  document.querySelectorAll('[data-course-link]').forEach(link => { link.href = '#lab/lesson'; });
  const fallback = '<a href="/digital-biology/course/lessons/current.html">Open the current lesson</a>';
  const clean = value => { try { return decodeURIComponent(value); } catch { return ''; } };

  function courseRoute() {
    return ['lab/lesson', 'lab/今日课程', 'course', 'lesson'].includes(clean(location.hash.slice(1)));
  }

  function render() {
    const showCourse = courseRoute();
    desk.hidden = showCourse;
    reader.hidden = !showCourse;
    const topLink = document.querySelector('.foot a[href="#home"]');
    if (topLink) topLink.hidden = showCourse;
    const active = showCourse ? '#lab/lesson' : location.hash === '#research' ? '#research' :
      /^#sources(?:-|$)/.test(location.hash) ? '#sources' : '#home';
    for (const item of document.querySelectorAll('.nav a')) {
      if (item.hash === active) item.setAttribute('aria-current', 'location');
      else item.removeAttribute('aria-current');
    }
    const bridge = window.CourseBridge;
    if (showCourse) {
      document.getElementById('lesson-panel').innerHTML = bridge?.panel() || fallback;
      // Disconnect previous resize observers even if the visible lesson changed.
      bridge?.mount();
    } else {
      document.getElementById('lesson-panel').replaceChildren();
      const summary = document.getElementById('current-course');
      if (summary && bridge) summary.innerHTML = bridge.summary();
      bridge?.mount();
    }
  }
  // CourseBridge calls this hook after validating a manifest or changing lesson.
  window.render = render;
  function route() {
    let hash = clean(location.hash.slice(1));
    if (/^(review|muse)\/\d{4}-\d{2}-\d{2}$/.test(hash)) {
      const date = new Date(hash.split('/')[1] + 'T12:00:00Z');
      if (Number.isFinite(date.getTime())) {
        date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
        location.replace('/digital-biology/archive/#week-' + date.toISOString().slice(0,10));
        return;
      }
    }
    if (['intel/archive','intel/历史周报','archive','review','muse'].includes(hash)) {
      location.replace('/digital-biology/archive/');
      return;
    }
    if (/^(lab|intel)(?:\/|$)/.test(hash) && !courseRoute()) {
      hash = hash.startsWith('intel') ? 'aidd' : 'research';
      history.replaceState(null, '', '#' + hash);
    }
    render();
    if (courseRoute()) {
      reader.querySelector('h1').focus({preventScroll:true});
      window.scrollTo(0, 0);
    } else if (hash) {
      document.getElementById(hash)?.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', route);
  route();
  window.CourseBridge?.load();
})();
