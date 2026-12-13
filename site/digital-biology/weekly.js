// All stories and references are available without JavaScript.
(() => {
  const desk = document.getElementById('weekly');
  const reader = document.getElementById('reader');
  if (!desk || !reader) return;
  document.querySelectorAll('[data-course-link]').forEach(link => { link.href = '#lab/lesson'; });
  const fallback = '<a href="/digital-biology/course/lessons/current.html">Open the current lesson</a>';
  const clean = value => { try { return decodeURIComponent(value); } catch { return ''; } };
  const search = document.getElementById('search');
  const find = document.getElementById('find');

  // Keep queries on this device and search only the published edition.
  if (find && search?.showModal) {
    const field = document.getElementById('query');
    const results = search.querySelector('.matches');
    const status = search.querySelector('[role="status"]');
    const entries = Array.from(desk.querySelectorAll('.track .story'), story => ({
      story, title: story.querySelector('h3').textContent,
      topic: story.closest('.track').querySelector('h2').textContent
    }));
    function updateResults() {
      const terms = field.value.trim().toLowerCase().split(/\s+/);
      results.replaceChildren();
      for (const {story, title, topic} of entries) {
        const text = (topic + ' ' + story.textContent).toLowerCase();
        if (!terms.every(term => text.includes(term))) continue;
        const button = document.createElement('button');
        const caption = document.createElement('small');
        caption.textContent = topic;
        button.append(caption, title);
        button.addEventListener('click', () => {
          search.close();
          const detail = story.querySelector('details');
          if (detail) detail.open = true;
          const target = story.querySelector(detail ? 'summary' : 'h3');
          if (!detail) target.tabIndex = -1;
          target.focus({preventScroll:true});
          target.scrollIntoView({block:'center'});
        });
        results.append(button);
      }
      const count = results.childElementCount;
      status.textContent = count ? count + (count === 1 ? ' result' : ' results') : 'No matches in this issue.';
    }
    find.addEventListener('click', () => {
      field.value = '';
      updateResults();
      // WebKit doesn't focus a button on pointer activation. Give the native
      // dialog a return target when the reader dismisses it with Escape.
      find.focus({preventScroll:true});
      search.showModal();
      field.focus();
    });
    field.addEventListener('input', updateResults);
    field.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      // The focused summary would otherwise receive a second Enter action.
      event.preventDefault();
      results.firstElementChild?.click();
    });
  }

  function courseRoute() {
    return ['lab/lesson', 'lab/今日课程', 'course', 'lesson'].includes(clean(location.hash.slice(1)));
  }

  function render() {
    const showCourse = courseRoute();
    desk.hidden = showCourse;
    reader.hidden = !showCourse;
    if (find && search?.showModal) {
      find.hidden = showCourse;
      if (showCourse && search.open) search.close();
    }
    const topLink = document.querySelector('.foot a[href="#home"]');
    if (topLink) topLink.hidden = showCourse;
    const active = showCourse ? '#lab/lesson' : location.hash === '#research' ? '#research' : '#home';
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
