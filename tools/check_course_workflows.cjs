// Pass a local HTTP preview root, e.g. http://127.0.0.1:8000/computer-science/.
// An isolated browser context keeps the progress and notebook test off user profiles.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2];
if (!base || !base.endsWith('/')) throw new Error('Expected URL ending in /computer-science/');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    const count = {},
      all = new Set(),
      bad = [];
    for (const width of [1440, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 925 });
      for (const [page, id] of [
        ['vllm', 'engineMap'],
        ['course', 'sgMap'],
        ['notes', 'notesMap'],
      ]) {
        await p.goto(base + '#' + page);
        await p.waitForSelector('#' + id + ' .focus-stage:visible');
        const report = await p.evaluate((id) => {
          const host = document.getElementById(id),
            rows = [],
            errors = [];
          const panel = host.querySelector('.focus-stage'),
            get = (s) => [...host.querySelectorAll(s)];
          const check = () => {
            if (/undefined|NaN/.test(panel.innerText + host.innerHTML))
              errors.push([panel.dataset.step, 'invalid']);
            if (document.documentElement.scrollWidth > innerWidth + 1)
              errors.push([panel.dataset.step, 'screen overflow']);
            for (const node of get('button,b,span,strong,.tokens,.experiment,pre,p,div,output,small,h3,em')) {
              if (
                !node.matches('.stations button') &&
                node.clientWidth &&
                node.scrollWidth > node.clientWidth + 2
              )
                errors.push([
                  panel.dataset.step,
                  node.className || node.tagName,
                  node.textContent.slice(0, 16),
                  node.scrollWidth - node.clientWidth,
                ]);
            }
          };
          const picker = host.querySelector('.flow-select');
          for (const [i, tab] of get('.lanes button').entries()) {
            if (picker.offsetWidth) {
              picker.selectedIndex = i;
              picker.dispatchEvent(new Event('change'));
            } else {
              tab.click();
            }
            if (picker.selectedIndex !== i || tab.getAttribute('aria-pressed') !== 'true')
              errors.push([i, 'path selection']);
            for (const [j, btn] of get('.stations button').entries()) {
              btn.click();
              const step = panel.dataset.step;
              if (!location.hash.endsWith('/' + i + '-' + j) || btn.getAttribute('aria-pressed') !== 'true')
                errors.push([step, 'step']);
              const [a, l] = get('.flow-links a');
              if (!a?.href || !exerciseMap.has(l.hash.split('/')[1]))
                errors.push([step, 'bad link', l?.hash]);
              check();
              const choices = get('.ex-knob button'),
                outputs = new Set();
              if (!choices.length && !panel.querySelector('.gpu-reader'))
                errors.push([step, 'missing experiment']);
              for (const x of choices) {
                x.click();
                check();
                outputs.add(
                  panel.querySelector('.ex-chart').innerHTML + panel.querySelector('output').textContent,
                );
              }
              if (choices.length && outputs.size < 2) errors.push([step, 'unchanged']);
              for (const k of get('.gpu-reader details')) {
                k.open = true;
                check();
              }
              for (const sel of get('.focus-stage select')) {
                sel.selectedIndex = sel.length - 1;
                sel.dispatchEvent(new Event('change'));
                check();
              }
              rows.push(step);
            }
          }
          return { rows, errors: [...new Set(errors.map(JSON.stringify))] };
        }, id);
        count[page] = report.rows.length;
        report.rows.forEach((r) => all.add(r));
        if (report.errors.length) bad.push([width, page, report.errors.slice(0, 8)]);
      }
    }
    console.log(JSON.stringify({ count, unique: all.size, problems: bad }));
    assert.equal(all.size, 44);
    assert.equal(bad.length, 0);

    // The topic browser and Labs must point to the same lessons on both layouts.
    for (const width of [1440, 320]) {
      await p.setViewportSize({ width, height: 900 });
      const visited = new Set();
      for (const path of ['vllm/engine', 'vllm/ray', 'course/sglang', 'course/advanced']) {
        await p.goto(base + '#' + path);
        const group = path.split('/')[1];
        const root = p.locator('#path-' + group);
        await root.waitFor();
        for (const stage of await root.locator('.wf-stage').all()) {
          await stage.click();
          for (const topic of await root.locator('.wf-branch.is-current .wf-topic').all()) {
            const id = await topic.getAttribute('data-topic');
            await topic.click();
            const preview = p.locator('#wf-preview [data-diagram="' + id + '"]');
            await preview.locator('svg').waitFor();
            const lab = id.replace('episode-', 'cp-');
            assert.equal(await p.locator('.wf-actions .practice').getAttribute('href'), '#lab/' + lab);
            assert(!visited.has(lab));
            visited.add(lab);
            const valid = await preview.evaluate((fig) => {
              const states = [...fig.querySelectorAll('button')];
              const views = new Set();
              for (const control of states) {
                control.click();
                const svg = fig.querySelector('svg');
                if (control.getAttribute('aria-pressed') !== 'true' || !fig.querySelector('p').textContent ||
                    !svg.getAttribute('aria-label').includes(control.textContent) ||
                    document.documentElement.scrollWidth > innerWidth + 1) return false;
                views.add(svg.innerHTML);
              }
              return states.length >= 2 && views.size === states.length;
            });
            assert(valid, id + ' diagram');
          }
        }
      }
      const plan = await p.evaluate(() =>
        [...Object.values(studyPaths).flatMap(stages => stages.flatMap(s => s.ids)),
         ...examples.filter(x => x.track === 'daily').map(x => x.id)]);
      assert.deepEqual(plan.sort(), await p.evaluate(() => [...exerciseMap.keys()].sort()));
      assert.deepEqual([...visited].sort(), await p.evaluate(() =>
        examples.filter(x => Object.hasOwn(workflows, x.track)).map(x => x.id).sort()));
    }

    await p.setViewportSize({ width: 390, height: 920 });
    await p.goto(base + '#course');
    await p.waitForSelector('#sgMap:visible');
    await p.locator('#sgMap .ex-knob button').last().click();
    assert.match(await p.locator('#sgMap output').innerText(), /0 shared IDs/);
    await p.locator('#sgMap .flow-links a').first().click();
    await p.waitForSelector('#reader:visible');
    assert.equal(await p.locator('#reader .back').getAttribute('href'), '#course/map/0-0');
    await p.locator('#reader a.practice').click();
    await p.waitForSelector('#exercise:visible');
    assert.equal(await p.locator('#exercise .back').getAttribute('href'), '#course/map/0-0');
    await p.locator('#exercise .back').click();
    await p.waitForSelector('#sgMap:visible');
    assert.match(await p.locator('#sgMap output').innerText(), /0 shared IDs/);
    await p.locator('#sgMap .transport button').last().click();
    assert.equal(await p.locator('#sgMap .focus-stage').getAttribute('data-step'), 'advanced-03');
    await p.reload();
    await p.waitForSelector('#sgMap [data-step=advanced-03]');
    await p.locator('#sgMap button[title="Play workflow"]').click();
    await p.waitForSelector('#sgMap [data-step=batch]');
    await p.locator('#sgMap button[title="Pause workflow"]').click();
    await p.locator('#sgMap .transport button').first().click();
    await p.locator('#sgMap .flow-links a').first().click();
    await p.waitForSelector('#unitDone');
    await p.locator('#unitDone').check();
    await p.reload();
    assert(await p.locator('#unitDone').isChecked());
    await p.locator('#sgDetail a.back').click();
    await p.waitForSelector('#sgMap [data-step=advanced-03]');
    for (const [frag, sel] of [
      ['vllm/engine', '#path-engine'],
      ['vllm/ray', '#path-ray'],
      ['course/advanced', '#path-advanced'],
      ['course/5', '#episode5'],
      ['notes/guides', '#noteIndex'],
      ['notes/gpu', '#gpu .feature'],
      ['notes/books', '#books[open]'],
    ]) {
      await p.goto(base + '#' + frag);
      await p.waitForSelector(sel + ':visible');
    }
    await p.goto(base + '#vllm');
    await p.waitForSelector('#notebook');
    const dl = p.waitForEvent('download');
    await p.locator('#notebook').click();
    const book = JSON.parse(fs.readFileSync(await (await dl).path()));
    assert.equal(book.cells.filter((c) => c.cell_type === 'code').length, 17);
    await p.locator('#find').click();
    await p.locator('#query').fill('RadixAttention');
    assert((await p.locator('#matches a').count()) > 0);
    await p.keyboard.press('Escape');
    const results = await p.evaluate(() => {
      const bad = [],
        routes = new Set(),
        topics = new Set();
      for (const [pg, rows] of Object.entries(maps))
        for (const [i, row] of rows.entries())
          for (const [j, node] of row[3].entries()) {
            const key = node[0],
              [title, reading, lab] = stageInfo(key),
              tag = '/via-' + pg + '-' + i + '-' + j;
            for (const link of [reading, lab]) {
              if (!link.startsWith('#')) continue;
              history.replaceState(null, '', link + tag);
              route();
              const back = document.querySelector('#' + link.split('/')[0].slice(1) + ' .back');
              if (back?.getAttribute('href') !== '#' + pg + '/map/' + i + '-' + j)
                bad.push([pg, key, link, back?.getAttribute('href')]);
              if (link.startsWith('#lab/')) {
                if (!document.querySelector('#answer')) bad.push([pg, key, 'no exercise']);
                else document.querySelector('#answer').click();
              } else {
                if (!document.querySelector('.inline-figure .ex-chart'))
                  bad.push([pg, key, 'figure missing']);
                topics.add(link);
              }
              routes.add(link + tag);
            }
          }
      return { bad, routes: routes.size, topics: topics.size };
    });
    console.log(results);
    assert.deepEqual(results.bad, []);
    assert.equal(results.topics, 34);
    await p.goto(base);
    const courseLink = p.locator('#daily .course-link');
    await courseLink.waitFor();
    assert.equal(await courseLink.getAttribute('href'), 'systems/');
    for (const width of [1280, 390, 320]) {
      await p.setViewportSize({ width, height: 640 });
      const box = await courseLink.boundingBox();
      assert(box && box.y >= 0 && box.y + box.height <= 640 && box.x >= 0 && box.x + box.width <= width);
    }
    await courseLink.click();
    await p.waitForURL(base + 'systems/');
    await p.waitForSelector('#map-paths');
    for (const width of [1280, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 960 });
      for (let j = 0; j < 4; j++) {
        const btn = p.locator('#map-paths button').nth(j);
        await btn.click();
        const step = p.locator('#trace-steps button');
        assert((await step.count()) >= 4);
        await step.last().click();
        assert.equal(await step.last().getAttribute('aria-pressed'), 'true');
        assert((await p.locator('#trace-scene').innerHTML()).length > 250);
        await step.first().click();
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      }
    }
    await p.locator('#query').fill('CS01');
    assert.equal(await p.locator('.unit-card:visible').count(), 1);
    await p.locator('.unit-card:visible a').click();
    await p.waitForSelector('.lesson-header');
    await p.waitForTimeout(200);
    assert((await p.locator('#trace-scene').innerHTML()).length > 250);
    await p.goto(base + 'systems/#map');
    await p.waitForSelector('#map-demo');
    assert((await p.locator('.unit-card').count()) >= 122);
    console.log('Chinese Systems: 4 workflows, search, deep link OK', errors);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
