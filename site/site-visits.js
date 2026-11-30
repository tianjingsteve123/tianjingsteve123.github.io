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
  const endpoint = `https://abacus.jasoncameron.dev/hit/${site}`;

  async function countVisit(key, output) {
    try {
      const response = await fetch(`${endpoint}/${key}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      });
      if (!response.ok) return;
      const { value } = await response.json();
      if (Number.isSafeInteger(value) && value >= 0) output.textContent = counts.format(value);
    } catch {
      // Keep the count unavailable when the service cannot be reached.
    }
  }

  countVisit('homepage-total', document.querySelector('[data-total-visits]'));
  countVisit(`homepage-day-${today}`, document.querySelector('[data-today-visits]'));
})();
