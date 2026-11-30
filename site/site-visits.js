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

  function showCount(selector, value) {
    if (value !== null) document.querySelector(selector).textContent = counts.format(value);
  }

  async function updateCounts() {
    const totalKey = 'homepage-total';
    const todayKey = `homepage-day-${today}`;
    const total = await requestCount('hit', totalKey);

    // Count today only after the total increment is confirmed. Read uncertain hits without repeating them.
    showCount('[data-total-visits]', total ?? await requestCount('get', totalKey));
    const daily = total === null ? null : await requestCount('hit', todayKey);
    showCount('[data-today-visits]', daily ?? await requestCount('get', todayKey));
  }

  updateCounts();
})();
