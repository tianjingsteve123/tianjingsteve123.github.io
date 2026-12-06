(() => {
  const masthead = document.querySelector('[data-sticky-masthead]');
  if (!masthead || !window.ResizeObserver) return;

  // Wrapped links or enlarged text can change the space an anchor needs.
  const updateClearance = () => {
    const height = Math.ceil(masthead.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--masthead-measured', `${height}px`);
  };

  updateClearance();
  new ResizeObserver(updateClearance).observe(masthead);
})();
