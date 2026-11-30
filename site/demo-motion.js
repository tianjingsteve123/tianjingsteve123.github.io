// Keep the homepage still until a preview is visible. User pauses persist
// across scrolling; reduced motion shows the poster unless Play is requested.
(() => {
  if (!('IntersectionObserver' in window)) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map();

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
      name: video.closest('.demo').querySelector('h3').textContent.startsWith('cuPotential') ? 'cuPotential' : 'RFD4',
      visible: false, wantsPlay: !motion.matches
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
