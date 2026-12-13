(() => {
  const masthead = document.querySelector('[data-sticky-masthead]');
  if (!masthead || !window.ResizeObserver) return;

  // Wrapped links or enlarged text can change the space an anchor needs.
  const updateClearance = () => {
    const height = Math.ceil(masthead.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--masthead-measured', `${height}px`);
  };

  const links = [...masthead.querySelectorAll('.site-nav a[href^="#"]')];
  const markLocation = () => {
    const target = document.getElementById(location.hash.slice(1));
    const section = target?.closest('main > section');
    for (const link of links) {
      if (section && link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  window.addEventListener('hashchange', markLocation);
  markLocation();
  updateClearance();
  new ResizeObserver(updateClearance).observe(masthead);
})();
