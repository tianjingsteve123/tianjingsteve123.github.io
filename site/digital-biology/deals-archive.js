/* The archive links work without JS. Reveal the picker once it can navigate. */
document.querySelectorAll('[data-deal-edition-picker], [data-technology-edition-picker]').forEach(picker => {
  const isDeal = picker.hasAttribute('data-deal-edition-picker');
  const edition = isDeal ? /^\/digital-biology\/deals\/\d{4}-\d{2}-\d{2}\/$/
                         : /^\/digital-biology\/daily\/\d{4}-\d{2}-\d{2}\/$/;
  const select = picker.querySelector('select');
  const current = select?.querySelector('option[selected]')?.value;
  if (!current) return;
  // Returning from another issue can restore the last user-selected date.
  const restore = () => { select.value = current; };
  window.addEventListener('pageshow', restore);
  select.addEventListener('change', () => {
    const path = select.value;
    restore();
    if (path === current || !edition.test(path)) return;
    const destination = new URL(path, location.origin);
    const language = new URLSearchParams(location.search).get('lang');
    if (isDeal && (language === 'zh' || language === 'en')) destination.searchParams.set('lang', language);
    location.assign(destination.href);
  });
  picker.hidden = false;
});
