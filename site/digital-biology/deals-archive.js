/* Enhance the complete HTML archive with an explicit date picker. */
document.querySelectorAll('[data-deal-edition-picker]').forEach((form) => {
  const select = form.querySelector('select');
  if (!select) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const destination = new URL(select.value, window.location.origin);
    if (destination.origin === window.location.origin &&
        /^\/digital-biology\/deals\/\d{4}-\d{2}-\d{2}\/$/.test(destination.pathname)) {
      window.location.assign(destination.href);
    }
  });
  form.hidden = false;
});
