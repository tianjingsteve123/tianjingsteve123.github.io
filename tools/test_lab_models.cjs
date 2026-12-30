// Run offline with node --test tools/test_lab_models.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const read = path => readFileSync(join(__dirname, '..', 'site', path), 'utf8');
const app = read('computer-science/app.js');

// Only load the calculator definitions. The rest of app.js needs the DOM.
function model(name) {
  const definitions = app.match(new RegExp(`^function ${name}\\([^\\n]+\\) *\\{[\\s\\S]*?^\\}`, 'gm'));
  assert.equal(definitions?.length, 1, `Expected one definition of ${name}`);
  const unit = app.match(/^const GiB\s*=\s*2\s*\*\*\s*30;/gm);
  assert.equal(unit?.length, 1);
  return vm.runInNewContext(`${unit[0]}\n${definitions[0]}\n${name}`, Object.create(null), {
    contextCodeGeneration: { strings: false, wasm: false },
  });
}
const kvModel = model('kvModel');
const warpModel = model('warpModel');
const KiB = 1024, MiB = KiB * KiB, GiB = KiB * MiB;
const defaults = {
  layers: 32, heads: 8, dim: 128, bytes: 2, seq: 8192,
  page: 16, prefix: 0, batch: 8, budget: 32, link: 50,
};
const kv = changes => kvModel({ ...defaults, ...changes });

test('homepage chart links to the lab and reports single-request KV data', () => {
  const preview = read('index.html').match(/id="kv-cache-lab"[\s\S]*?<\/a>/)?.[0];
  assert.ok(preview);
  assert.match(preview, /href="\/computer-science\/#lab\/kv"/);
  assert.match(preview, /8,?192\s+tokens/i);
  const settings = preview.split('id="cs-settings">')[1].split('</a>')[0].replace(/<[^>]*>/g, '').trim();
  assert.equal(settings, '32 layers · 32 query heads · head dim 128 · BF16');
  const chart = preview.split('id="cs-values">')[1].split('id="cs-settings"')[0];
  const cells = [...chart.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1].trim());
  assert.equal(cells.length, 6);
  const cases = [['MHA', 32, 4 * GiB], ['GQA', 8, GiB], ['MQA', 1, 128 * MiB]];
  for (const [i, [kind, heads, bytes]] of cases.entries()) {
    assert.equal(cells[2 * i], `${kind} · ${heads} KV ${heads === 1 ? 'head' : 'heads'}`);
    const unit = bytes >= GiB ? 'GiB' : 'MiB';
    assert.equal(cells[2 * i + 1], `${bytes / (unit === 'GiB' ? GiB : MiB)} ${unit}`);
    assert.equal(kv({ heads, batch: 1 }).cache, bytes);
    assert.equal(kv({ heads }).one, bytes);
  }
});

test('KV transfer uses decimal GB/s and excludes page padding', () => {
  const r = kv();
  assert.equal(r.unit, 128 * KiB);
  assert.equal(r.cache, 8 * GiB);
  assert.equal(r.spare, 24 * GiB);
  assert.ok(Math.abs(r.ms - 21.47483648) < 1e-10);
  assert.equal(kv({ bytes: 1 }).unit, 64 * KiB);
  assert.equal(kv({ bytes: 1, link: 25 }).ms, r.ms);
  assert.ok(Math.abs(kv({ seq: 1 }).ms - 0.00262144) < 1e-12);
});

test('24 GiB worked examples distinguish logical growth from new pages', () => {
  const fit = (seq, batch, page = 16) => kv({ seq, batch, page, budget: 24 }).spare;
  assert.equal(fit(4096, 48), 0);
  assert.equal(fit(4096, 49), -512 * MiB);
  assert.equal(fit(4097, 48, 1), -6 * MiB);
  assert.equal(fit(4097, 48), -96 * MiB);
  assert.equal(fit(4098, 48), fit(4097, 48));
  assert.equal(fit(4112, 48), fit(4097, 48));
  assert.equal(fit(4113, 48), -192 * MiB);
  assert.equal(fit(5120, 38), 256 * MiB);
  assert.equal(fit(5120, 39), -384 * MiB);
  assert.equal(fit(8192, 24), 0);
});

test('only complete prefix pages are shared, even for identical requests', () => {
  for (const page of [1, 16, 32, 64, 128]) {
    for (const seq of [1, 2 * page - 1, 2 * page, 2 * page + 1]) {
      for (let prefix = 0; prefix <= seq; prefix++) {
        const batch = 3;
        const r = kv({ seq, page, batch, prefix });
        // Simulate ownership by page start rather than restating the page-count formula.
        const owners = new Set();
        let shared = 0, slack = 0, pages = 0;
        for (let start = 0; start < seq; start += page) {
          const common = start + page <= prefix;
          if (common) shared++;
          pages++;
          for (let request = 0; request < batch; request++) {
            owners.add(common ? start : `${request}/${start}`);
            slack += Math.max(0, start + page - seq);
          }
        }
        assert.equal(r.pages, pages);
        assert.equal(r.shared, shared);
        assert.equal(r.physical, owners.size);
        assert.equal(r.cache, owners.size * page * 128 * KiB);
        assert.equal(r.waste, slack * 128 * KiB);
        assert.equal(r.cache + r.saved, batch * r.one + r.waste);
      }
    }
  }
});

test('KV at the largest allowed shape with and without full sharing', () => {
  const shape = { layers: 512, heads: 32, dim: 1024, seq: 2 ** 22, batch: 1024, page: 128 };
  assert.equal(kv(shape).cache, 2 ** 58);
  const shared = kv({ ...shape, prefix: shape.seq });
  assert.equal(shared.cache, 2 ** 48);
  assert.equal(shared.saved, 1023 * 2 ** 48);
});

test('aligned, offset, and sparse reads touch 4, 5, and 32 sectors', () => {
  for (const [stride, offset, expected] of [[1, 0, 4], [1, 4, 5], [8, 0, 32], [16, 0, 32]]) {
    assert.equal(warpModel({ stride, offset, active: 32 }).count, expected);
  }
});

test('all 800 warp settings map every FP32 read to the correct sector and slot', () => {
  for (const stride of [1, 2, 4, 8, 16]) {
    for (const offset of [0, 4, 8, 16, 28]) {
      for (let active = 1; active <= 32; active++) {
        const r = warpModel({ stride, offset, active });
        const bytes = new Map();
        for (let lane = 0; lane < active; lane++) bytes.set(offset + 4 * stride * lane, lane);
        const ids = new Set([...bytes.keys()].map(addr => addr >>> 5));
        assert.equal(r.count, ids.size);
        assert.equal(r.sectors.size, ids.size);
        assert.equal(r.ratio, 100 * bytes.size * 4 / (32 * ids.size));
        for (const id of ids) {
          const row = Array.from({ length: 8 }, (_, i) => bytes.get(32 * id + 4 * i) ?? null);
          assert.deepEqual(Array.from(r.sectors.get(id)), row);
        }
      }
    }
  }
});

test('context note matches the KV lab and the exact marginal size of a dense pair tensor', () => {
  const context = require('../site/research/context-memory/memory.js');
  const html = read('research/context-memory/index.html');
  const lengths = Array.from(html.matchAll(/name="n" value="(\d+)"/g), match => Number(match[1]));
  assert.deepEqual(lengths, [512, 1024, 2048, 4096, 8192]);
  for (const n of lengths) {
    const {kv: cache, pair, extra} = context(n);
    assert.equal(cache, kv({seq:n, batch:1}).one);
    assert.equal(pair, (n/512)**2 * 64 * MiB);
    assert.equal(extra, context(n+1).pair-pair);
  }
  assert.equal(context(4096).extra, 2*MiB + 256);
});

const robot = vm.runInNewContext(
  read('computer-science/robot-lessons.js') + '\n' + read('computer-science/robot-rl.js') +
  '\n({graspModel, lessons:robotLessons, index:robotRL.index})', Object.create(null),
  {contextCodeGeneration:{strings:false,wasm:false}}
);

test('Robot RL compares returns and moves probability toward the better grasp', () => {
  const base=robot.graspModel(.9,true,0);
  assert.equal(base.a,.4);
  assert.ok(Math.abs(base.b-.9801)<1e-12);
  assert.equal(base.p,.5);
  assert.equal(robot.graspModel(.5,true,0).b,.1625);
  for(let i=0;i<=100;i++) for(const lift of [0,.4]) {
    const gamma=i/100;
    const sum=rewards=>rewards.reduceRight((g,r)=>r+gamma*g,0);
    const a=sum([lift,0,0,0,0]), b=sum([0,0,lift,0,1]);
    const r=robot.graspModel(gamma,lift>0,10);
    assert.ok(Math.abs(a-r.a)<1e-12 && Math.abs(b-r.b)<1e-12);
    assert.equal(Math.sign(r.p-.5),Math.sign(b-a));
    assert.ok(r.p>=0 && r.p<=1);
  }
});

test('Robot RL lesson links are discoverable in both languages', () => {
  const urls=new Set();
  robot.index((label,title,url)=>urls.add(url));
  for(const prefix of ['#robot-rl','#robot-rl/zh']){
    assert.ok(urls.has(prefix));
    for(const lesson of robot.lessons) {
      assert.ok(urls.has(prefix+'/'+lesson.id));
      assert.ok(lesson.refs.length && lesson.refs.every(([,url])=>url.startsWith('https://')));
      const t=lesson[prefix.endsWith('zh')?'zh':'en'];
      assert.ok(t.title && t.intro && t.sections.length && t.lab);
    }
  }
  assert.ok(urls.has('#robot-rl/lab-automation') && urls.has('#robot-rl/zh/lab-automation'));
  assert.equal(urls.size,2*(2+robot.lessons.length));
  assert.match(read('computer-science/index.html'),/href="#robot-rl"/);
  assert.match(read('index.html'),/href="\/computer-science\/#robot-rl"/);
});
