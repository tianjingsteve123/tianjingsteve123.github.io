// Only the Courses page needs the independently published lesson manifest.
(() => {
  const landing = document.getElementById('courses');
  const reader = document.getElementById('reader');
  const panel = document.getElementById('lesson-panel');
  const bridge = window.CourseBridge;
  if (!landing || !reader || !bridge) return;
  const isReading = () => location.hash === '#lab/lesson';
  function render() {
    const reading = isReading();
    landing.hidden = reading;
    reader.hidden = !reading;
    if (reading) {
      panel.innerHTML = bridge.panel();
    } else {
      panel.replaceChildren();
      const slot = document.getElementById('current-course');
      // Keep the published lesson readable while the manifest loads or fails.
      if (bridge.ready() || !slot.textContent.trim()) slot.innerHTML = bridge.summary();
    }
    bridge.mount();
  }
  function route() {
    render();
    const id = location.hash.slice(1);
    if (isReading()) {
      reader.querySelector('h1').focus({preventScroll:true});
      window.scrollTo(0, 0);
    } else if (id === 'home') {
      landing.querySelector('a[href="/digital-biology/course/"]')?.focus({preventScroll:true});
      window.scrollTo(0, 0);
    } else if (id) document.getElementById(id)?.scrollIntoView();
  }
  window.render = render;
  window.addEventListener('hashchange', route);
  route();
  bridge.load().then(() => {
    if (['#research', '#current-course'].includes(location.hash)) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  });
})();
