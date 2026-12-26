// Keep the homepage still until a preview is visible. User pauses persist
// across scrolling; reduced motion shows the poster unless Play is requested.
(() => {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map();
  const connection = navigator.connection;
  const conserve = connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType)
    || matchMedia('(prefers-reduced-data: reduce)').matches;

  // Native video lazy loading is not universal. In particular, some engines
  // request every poster even when the whole section is display:none.
  function showPoster(video) {
    if (!video?.dataset.poster || video.hasAttribute('poster')) return;
    video.removeAttribute('loading');
    video.poster = video.dataset.poster;
  }
  const posters = document.querySelectorAll('video[data-poster]');
  if (!('IntersectionObserver' in window)) {
    posters.forEach(showPoster);
    return;
  }
  const onApproach = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      showPoster(entry.target);
      onApproach.unobserve(entry.target);
    }
  }, { rootMargin: conserve ? '0px' : '200px 0px' });
  posters.forEach(video => onApproach.observe(video));

  function sync(state) {
    const { video, button } = state;
    const playing = !video.paused && !video.ended;
    button.querySelector('[data-motion-label]').textContent = playing ? 'Pause' : 'Play';
    button.querySelector('.motion-symbol').textContent = playing ? 'Ⅱ' : '▶';
    button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${state.name} animation`);
  }

  function update(state) {
    const shouldPlay = state.visible && !document.hidden && state.wantsPlay;
    if (!shouldPlay) {
      state.video.pause();
      sync(state);
      return;
    }
    // Safari requires the property as well as the muted attribute.
    state.video.muted = true;
    const pending = state.video.play();
    if (pending) pending.catch(() => sync(state));
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      state.visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
      update(state);
    }
  }, { threshold: [0, 0.15] });

  document.querySelectorAll('[data-demo-video]').forEach(video => {
    const button = video.parentElement.querySelector('.motion-toggle');
    const state = {
      video, button,
      name: video.dataset.demoVideo || video.closest('.demo').querySelector('h3').textContent.trim(),
      visible: false, wantsPlay: !motion.matches && !conserve
    };
    states.set(video, state);
    video.controls = false;
    button.hidden = false;
    video.addEventListener('play', () => sync(state));
    video.addEventListener('pause', () => sync(state));
    button.addEventListener('click', () => {
      state.wantsPlay = video.paused;
      update(state);
    });
    observer.observe(video);
  });

  document.addEventListener('visibilitychange', () => states.forEach(update));
  motion.addEventListener('change', event => {
    if (event.matches) states.forEach(state => {
      state.wantsPlay = false;
      update(state);
    });
  });
})();
