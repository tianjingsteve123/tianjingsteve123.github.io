// All stories and references are available without JavaScript.
(() => {
  const desk = document.getElementById('weekly');
  if (!desk) return;
  const clean = value => { try { return decodeURIComponent(value); } catch { return ''; } };
  const search = document.getElementById('search');
  const find = document.getElementById('find');

  const daily = document.getElementById('daily');
  const tabs = daily?.querySelector('.day-tabs');
  if (tabs) {
    const nav = tabs.parentElement;
    const [newer, older] = nav.querySelectorAll('button');
    const all = daily.querySelector('.all-dates');
    const dates = Array.from(tabs.querySelectorAll('a'));
    const selected = tabs.querySelector('[aria-current]');
    const update = () => {
      newer.disabled = tabs.scrollLeft < 1;
      older.disabled = tabs.scrollLeft + tabs.clientWidth >= tabs.scrollWidth - 1;
    };
    const reveal = link => {
      const width = link.getBoundingClientRect().width;
      const left = link.offsetLeft;
      if (left < tabs.scrollLeft - 1 || left + width > tabs.scrollLeft + tabs.clientWidth + 1) {
        tabs.scrollLeft = left - Math.floor(tabs.clientWidth / width / 2) * width;
      }
      update();
    };
    const expand = open => {
      all.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('compact', !open);
      newer.hidden = older.hidden = open;
      if (!open) reveal(selected);
    };
    all.hidden = false;
    all.addEventListener('click', () => expand(all.getAttribute('aria-expanded') === 'false'));
    newer.addEventListener('click', () => tabs.scrollLeft -= tabs.clientWidth);
    older.addEventListener('click', () => tabs.scrollLeft += tabs.clientWidth);
    tabs.addEventListener('scroll', update);
    tabs.addEventListener('keydown', event => {
      const index = dates.indexOf(event.target);
      const target = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: dates.length - 1}[event.key];
      if (event.altKey || event.metaKey || event.ctrlKey || !dates[target]) return;
      event.preventDefault();
      dates[target].focus({preventScroll:nav.classList.contains('compact')});
      reveal(dates[target]);
    });
    expand(false);
    window.addEventListener('resize', () => reveal(selected));
  }

  // Keep queries on this device and search only the published edition.
  if (find && search?.showModal) {
    find.hidden = false;
    const field = document.getElementById('query');
    const results = search.querySelector('.matches');
    const status = search.querySelector('[role="status"]');
    const entries = Array.from((daily || desk).querySelectorAll('.story, .tw-metric'), story => {
      const target = story.querySelector('h3');
      const title = target.textContent;
      const topic = story.closest('section').querySelector('h2').textContent;
      const text = (topic + ' ' + story.textContent).normalize('NFKC').toLowerCase();
      return {target, title, topic, text};
    });
    function updateResults() {
      const terms = field.value.trim().normalize('NFKC').toLowerCase().split(/\s+/);
      results.replaceChildren();
      for (const {target, title, topic, text} of entries) {
        if (!terms.every(term => text.includes(term))) continue;
        const button = document.createElement('button');
        const caption = document.createElement('small');
        caption.textContent = topic;
        button.append(caption, title);
        button.addEventListener('click', () => {
          search.close();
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
    const watch = document.getElementById(hash)?.closest('.watch-index');
    if (watch) watch.open = true;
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
