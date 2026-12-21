// All stories and references are available without JavaScript.
(() => {
  const desk = document.getElementById('weekly');
  if (!desk) return;
  const clean = value => { try { return decodeURIComponent(value); } catch { return ''; } };
  const search = document.getElementById('search');
  const find = document.getElementById('find');

  // Keep queries on this device and search only the published edition.
  if (find && search?.showModal) {
    find.hidden = false;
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
          const target = story.querySelector('h3');
          target.tabIndex = -1;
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
      event.preventDefault();
      results.firstElementChild?.click();
    });
  }

  // Keep bookmarks from the single-page workspace working.
  function route() {
    const hash = clean(location.hash.slice(1));
    if (['pipeline', 'investment'].includes(hash)) {
      const archived = location.pathname.match(/\/weeks\/(\d{4}-\d{2}-\d{2})\//);
      const target = archived ? '/digital-biology/deals/context/' + archived[1] + '/' : '/digital-biology/deals/';
      location.replace(target + '#' + hash);
      return;
    }
    if (['lab/lesson', 'lab/今日课程', 'course', 'lesson'].includes(hash)) {
      location.replace('/digital-biology/courses/#lab/lesson');
      return;
    }
    if (['research', 'workspace', 'local-notes'].includes(hash) || /^lab(?:\/|$)/.test(hash)) {
      location.replace('/digital-biology/workspace/' + (hash === 'local-notes' ? '#local-notes' : ''));
      return;
    }
    if (['current-course', 'courses'].includes(hash)) {
      location.replace('/digital-biology/courses/#' + hash);
      return;
    }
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
    if (/^intel(?:\/|$)/.test(hash)) {
      location.replace('#aidd');
    }
  }
  window.addEventListener('hashchange', route);
  route();

  // Mark the section currently being read without changing the URL on scroll.
  const links = Array.from(desk.querySelectorAll('.jump a:not(.jump-top)'));
  if (links.length) {
    const sections = links.map(a => document.getElementById(a.hash.slice(1)));
    function markTopic() {
      const edge = Math.min(180, innerHeight * .32);
      let index = 0;
      sections.forEach((node, i) => { if (node.getBoundingClientRect().top <= edge) index = i; });
      if (Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight) index = links.length-1;
      links.forEach((a,i) => {
        if (i === index) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    }
    markTopic();
    window.addEventListener('scroll', markTopic, {passive:true});
    window.addEventListener('resize', markTopic);
  }
})();
