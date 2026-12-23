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
    const entries = Array.from(desk.querySelectorAll('.story, .tw-metric, [data-tw-object]'), story => {
      const target = story.querySelector('h3, summary');
      const title = (story.querySelector('.tw-object-name') || target).textContent;
      const topic = story.closest('section')?.querySelector('h2')?.textContent ||
        story.closest('[data-tw-lane]')?.querySelector('h3')?.textContent || 'Research watch';
      const text = (topic + ' ' + story.textContent).normalize('NFKC').toLowerCase();
      return {story, target, title, topic, text};
    });
    function updateResults() {
      const terms = field.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
      results.replaceChildren();
      for (const {story, target, title, topic, text} of entries) {
        if (!terms.every(term => text.includes(term))) continue;
        const button = document.createElement('button');
        const caption = document.createElement('small');
        caption.textContent = topic;
        button.append(caption, title);
        button.addEventListener('click', () => {
          search.close();
          if (story.matches('[data-tw-object]')) {
            if (story.hidden) desk.querySelector('[data-tw-controls]')?.reset();
            story.open = true;
          } else target.tabIndex = -1;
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
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        search.close();
        return;
      }
      if (event.key !== 'Enter') return;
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
    // The illustrated courses now live only in the course directory.
    const course = hash.replace(/-title$/, '');
    if (['course-gallery', 'molecular-atlas', 'receptor-ligand', 'techbio-economics'].includes(course)) {
      const anchor = course === 'molecular-atlas' ? 'central-dogma-reference'
        : course === 'course-gallery' ? 'course-gallery-title' : course;
      location.replace('/digital-biology/courses/#' + anchor);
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

})();
