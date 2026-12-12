(() => {
  const site = 'tianjingsteve123.github.io';
  if (location.hostname !== site) return;

  const counter = document.querySelector('.site-visits');
  const totalDisplay = counter?.querySelector('[data-total-visits]');
  const dailyDisplay = counter?.querySelector('[data-today-visits]');
  if (!totalDisplay || !dailyDisplay) return;

  const doNotTrack = [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack];
  if (navigator.globalPrivacyControl === true || doNotTrack.some(value => value === '1' || value === 'yes')) {
    counter.hidden = true;
    return;
  }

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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`${endpoint}/${action}/${site}/${key}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      if (!response.ok) return null;
      const { value } = await response.json();
      return Number.isSafeInteger(value) && value >= 0 ? value : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  function showCount(display, value) {
    if (value !== null) display.textContent = counts.format(value);
  }

  async function updateCounts() {
    const totalKey = 'homepage-total';
    const todayKey = `homepage-day-${today}`;
    const total = await requestCount('hit', totalKey);

    // A timed-out increment might already have reached the provider. Only read it back.
    if (total === null) {
      await Promise.all([
        requestCount('get', totalKey).then(value => showCount(totalDisplay, value)),
        requestCount('get', todayKey).then(value => showCount(dailyDisplay, value))
      ]);
      return;
    }
    showCount(totalDisplay, total);
    const daily = await requestCount('hit', todayKey);
    showCount(dailyDisplay, daily ?? await requestCount('get', todayKey));
  }

  updateCounts();
})();
