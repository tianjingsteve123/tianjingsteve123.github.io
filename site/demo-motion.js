// Keep the homepage still until a preview is visible. User pauses persist
// across scrolling; reduced motion shows the poster unless Play is requested.
(() => {
  if (!('IntersectionObserver' in window)) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map();
  const connection = navigator.connection;
  const conserve = connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType)
    || matchMedia('(prefers-reduced-data: reduce)').matches;

  // Warm only the posters for a section the reader is about to visit.
  // The recordings themselves still wait for Play.
  if (!conserve && connection?.effectiveType !== '3g') {
    document.querySelectorAll('.site-nav a[href="#workspace"], .site-nav a[href="#gallery"]').forEach(link => {
      const warm = () => {
        document.querySelectorAll(link.hash + ' video[loading]').forEach(video => video.removeAttribute('loading'));
      };
      for (const event of ['pointerenter', 'focus', 'click']) {
        link.addEventListener(event, warm, { once: true });
      }
    });
  }

  // Only the short, silent loops can buffer on approach. The playback
  // observer below still owns visibility, reduced motion and manual pauses.
  const nearby = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || document.hidden || !states.get(target).wantsPlay) continue;
      nearby.unobserve(target);
      target.preload = 'auto';
    }
  }, { rootMargin: '120px 0px' });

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
    if (!conserve && !motion.matches) nearby.observe(video);
  });

  document.addEventListener('visibilitychange', () => states.forEach(update));
  motion.addEventListener('change', event => {
    if (event.matches) states.forEach(state => {
      state.wantsPlay = false;
      update(state);
    });
  });
})();
