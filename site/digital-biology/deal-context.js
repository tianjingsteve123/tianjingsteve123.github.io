/* Progressive navigation only: all context text and archive links are native HTML. */
document.querySelectorAll('[data-deal-context-picker]').forEach((form) => {
  const edition = form.querySelector('[name="context"]');
  const topic = form.querySelector('[name="topic"]');
  if (!edition || !topic) return;
  const syncTopic = () => {
    const section = window.location.hash.slice(1);
    if (section === 'pipeline' || section === 'investment') topic.value = section;
  };
  syncTopic();
  window.addEventListener('hashchange', syncTopic);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!edition.value || !['pipeline', 'investment'].includes(topic.value)) return;
    const destination = new URL(edition.value, window.location.origin);
    if (destination.origin !== window.location.origin ||
        !/^\/digital-biology\/deals\/context\/\d{4}-\d{2}-\d{2}\/$/.test(destination.pathname)) return;
    destination.hash = topic.value;
    window.location.assign(destination.href);
  });
  form.hidden = false;
});
