(() => {
  const site = 'tianjingsteve123.github.io';
  if (location.hostname !== site) return;

  const dateParts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const date = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  const today = `${date.year}-${date.month}-${date.day}`;
  const counts = new Intl.NumberFormat('en');
  const endpoint = 'https://abacus.jasoncameron.dev';

  async function requestCount(action, key) {
    try {
      const response = await fetch(`${endpoint}/${action}/${site}/${key}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      });
      if (!response.ok) return null;
      const { value } = await response.json();
      return Number.isSafeInteger(value) && value >= 0 ? value : null;
    } catch {
      return null;
    }
  }

  async function countVisit(key, output) {
    // A failed response may follow a successful increment. Read without adding another hit.
    const value = await requestCount('hit', key) ?? await requestCount('get', key);
    if (value !== null) output.textContent = counts.format(value);
  }

  async function updateCounts() {
    await countVisit('homepage-total', document.querySelector('[data-total-visits]'));
    await countVisit(`homepage-day-${today}`, document.querySelector('[data-today-visits]'));
  }

  updateCounts();
})();
