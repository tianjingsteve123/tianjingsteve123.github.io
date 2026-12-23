// Size of a single BF16 request and a single dense BF16 pair representation.
function contextBytes(n) {
  return {
    kv: n * 2 * 32 * 8 * 128 * 2,
    pair: n ** 2 * 128 * 2,
    extra: (2 * n + 1) * 128 * 2
  };
}

function initComparison() {
  const box = document.querySelector('#compare');
  const controls = box.querySelector('fieldset');
  const mib = 2 ** 20;
  const format = n => n.toLocaleString('en-US');
  const size = bytes => bytes >= 1024 * mib ? bytes / (1024 * mib) + ' GiB' : bytes / mib + ' MiB';
  const write = (id, text) => { document.getElementById(id).textContent = text; };
  function update() {
    const n = Number(controls.querySelector(':checked').value);
    const {kv, pair, extra} = contextBytes(n);
    const tiles = n / 512;
    box.style.setProperty('--count', tiles);
    write('length', format(n));
    write('kv', size(kv));
    write('pair', size(pair));
    write('row', tiles === 1 ? '1 tile' : tiles + ' tiles in a row');
    write('square', tiles === 1 ? '1 tile' : tiles + ' × ' + tiles + ' tiles');
    write('ratio', kv === pair ? 'Both take the same space.' :
      'The pair tensor takes ' + pair / kv + ' times as much space.');
    write('increment', format(2 * n + 1) + ' new pairs × 256 = ' + format(extra) + ' bytes');
    write('next', format(extra / 1024) + ' KiB');
    write('python-n', n);
    write('answer', '# ' + (kv / mib).toFixed(1) + ' ' + (pair / mib).toFixed(1) + ' ' + extra);
  }
  controls.hidden = false;
  controls.addEventListener('change', update);
  window.addEventListener('pageshow', update);
  update();
}

if (typeof document === 'undefined') module.exports = contextBytes;
else initComparison();
