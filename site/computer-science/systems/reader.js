'use strict';
let data, current, traceIndex=0;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const paras = values => (Array.isArray(values) ? values : [values]).map(value => `<p>${esc(value)}</p>`).join('');
function bookText(ref) {
  if (typeof ref === 'string') return ref;
  return [ref.book || ref.book_id || ref.title, ref.chapter, Array.isArray(ref.sections) ? ref.sections.join('、') : ref.sections, ref.note].filter(Boolean).join(' · ');
}
const bookRefs = refs => (refs || []).map(bookText).join(' / ');
const lessonFor = id => data.lessons.find(lesson => lesson.id === id);
const unitFor = id => data.manifest.units.find(unit => unit.id === id);
const practiceCases = () => data.manifest.practice?.cases || [];
function readingTitle(id) {
  return data.manifest.practice?.titles?.[id] || lessonFor(id)?.title || unitFor(id)?.title || id;
}
const diagramFor = id => data.manifest.practice?.walkthroughs?.[id];

const sizeMenu = $('#type-settings');
function toggleType(show) {
  sizeMenu.hidden = !show;
  $('#type-toggle').setAttribute('aria-expanded', String(show));
}
function setType(size) {
  if (!['small','regular','large'].includes(size)) size = 'regular';
  document.documentElement.dataset.size = size;
  sizeMenu.querySelectorAll('[data-size]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.size === size));
  });
}
let preferredSize;
try { preferredSize = localStorage.getItem('systems-reader-type'); } catch {}
setType(preferredSize);
$('#type-toggle').addEventListener('click', () => toggleType(sizeMenu.hidden));
sizeMenu.addEventListener('click', event => {
  const size = event.target.closest('[data-size]')?.dataset.size;
  if (!size) return;
  setType(size);
  try { localStorage.setItem('systems-reader-type', size); } catch {}
});
function closeTypeOutside(event) {
  if (!event.target.closest('#type-toggle, #type-settings')) toggleType(false);
}
document.addEventListener('click', closeTypeOutside);
document.addEventListener('focusin', closeTypeOutside);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !sizeMenu.hidden) {
    toggleType(false);
    $('#type-toggle').focus();
  }
});
$('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  $('#reader').focus();
});
let destinations = [];
function updateLocation() {
  if (!destinations.length || $('#sections').offsetWidth === 0) return;
  const end = document.documentElement.scrollHeight - innerHeight - scrollY < 3;
  let index = end ? destinations.length - 1 : 0;
  for (let i = 1; i < destinations.length && !end; i++) {
    if (destinations[i].getBoundingClientRect().top > innerHeight * 0.32) break;
    index = i;
  }
  const buttons = $('#sections').querySelectorAll('button');
  if (buttons[index]?.hasAttribute('aria-current')) return;
  buttons.forEach(button => button.removeAttribute('aria-current'));
  buttons[index]?.setAttribute('aria-current','location');
}
function buildSectionNav() {
  const nav = $('#sections');
  destinations = [...$('#reader').querySelectorAll('[data-nav]')];
  nav.hidden = !destinations.length;
  nav.innerHTML = destinations.map(section =>
    `<button type="button" aria-controls="${section.id}">${esc(section.dataset.nav)}</button>`
  ).join('');
  updateLocation();
}
$('#sections').addEventListener('click', event => {
  const id = event.target.closest('button')?.getAttribute('aria-controls');
  if (!id) return;
  const section = document.getElementById(id);
  section.tabIndex = -1;
  section.focus({preventScroll:true});
  section.scrollIntoView({block:'start'});
});
window.addEventListener('scroll', updateLocation, {passive:true});
window.addEventListener('resize', updateLocation);

// Keep the original characters in program fragments, including <, &, and quotes.
function technicalText(text) {
  const fragments = /(#include <stdio\.h>|(?:print|add|printf|dis|int\.from_bytes|math\.isclose|range)\((?:[^()\n]|\([^()\n]*\))*\)|\b0x[\da-fA-F]+\b|\b(?:UINT_MAX|INT_MAX|INT_MIN)\b|-[EOScg](?:0)?(?=\s|[，。]))/g;
  return text.split(fragments).map((part, index) => index % 2 ? `<code>${esc(part)}</code>` : esc(part)).join('');
}
function lessonParagraphs(paragraphs) {
  return paragraphs.map(text => `<p>${technicalText(text)}</p>`).join('');
}

function tracePanel(lesson, diagram) {
  const title = diagram?.title || '逐步推演';
  const stages = lesson.trace.map((step, i) => {
    const [name, value] = diagram?.nodes[i] || [step.label];
    return `<button class="trace-button" type="button" data-step="${i}" aria-controls="trace-detail">
      <span class="trace-node">${esc(name)}</span>
      ${value ? `<code>${esc(value)}</code>` : ''}
    </button>`;
  }).join('');
  return `<section id="walkthrough" data-nav="逐步推演" class="trace-panel ${diagram ? 'signal' : 'timeline'}">
    <div class="row trace-head">
      <h2>${esc(title)}</h2>
      <div class="trace-controls">
        <button id="trace-prev" type="button" aria-label="上一步">←</button>
        <span id="trace-position"></span>
        <button id="trace-next" type="button" aria-label="下一步">→</button>
      </div>
    </div>
    <div class="trace-steps" id="trace-steps" role="group" aria-label="推演步骤">${stages}</div>
    <div id="trace-detail" class="trace-detail" aria-live="polite" aria-atomic="true"></div>
    ${diagram?.source_code ? `<details class="answer source-code"><summary>查看 C 源码</summary>
      <pre><code>${esc(diagram.source_code)}</code></pre></details>` : ''}
  </section>`;
}
function renderTrace(index = 0) {
  const steps = $('#trace-steps').querySelectorAll('button');
  traceIndex = Math.max(0, Math.min(index, steps.length - 1));
  steps.forEach((button, i) => {
    button.setAttribute('aria-pressed', String(i === traceIndex));
    button.classList.toggle('passed', i < traceIndex);
  });
  const step = current.trace[traceIndex];
  $('#trace-detail').innerHTML = `<strong>${esc(step.label)}</strong>${paras(step.detail)}`;
  $('#trace-position').textContent = `${traceIndex+1} / ${steps.length}`;
  $('#trace-prev').disabled = traceIndex === 0;
  $('#trace-next').disabled = traceIndex === steps.length - 1;
}
function mountTrace() {
  renderTrace();
  $('#trace-steps').addEventListener('click', event => {
    const button = event.target.closest('button[data-step]');
    if (button) renderTrace(Number(button.dataset.step));
  });
  $('#trace-steps').addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    renderTrace(Number(event.target.dataset.step) + (event.key === 'ArrowRight' ? 1 : -1));
    $('#trace-steps [aria-pressed=true]').focus();
  });
  $('#trace-prev').addEventListener('click', () => renderTrace(traceIndex - 1));
  $('#trace-next').addEventListener('click', () => renderTrace(traceIndex + 1));
}


function guides(lesson) {
  const videos = lesson.video_guides || [], assignments = lesson.assignments || [];
  if (!videos.length && !assignments.length) return '';
  return `<details class="answer resource-guides"><summary>相关视频和作业（选学）</summary><div><p class="field-hint">只选看与本课问题有关的片段。完整视频与外部作业不计入今天的 20 分钟。</p>${videos.length ? '<h3>相关视频</h3>' : ''}<ul class="sources">${videos.map(video => `<li><a href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">${esc(video.title)} ↗</a><p>${esc(video.focus)}</p></li>`).join('')}</ul>${assignments.length ? '<h3>配套作业</h3>' : ''}<ul class="sources">${assignments.map(assignment => `<li><a href="${esc(assignment.url)}" target="_blank" rel="noopener noreferrer">${esc(assignment.title)} ↗</a><p>环境：${esc(assignment.environment)}<br>练习内容：${esc(assignment.artifact)}</p></li>`).join('')}</ul></div></details>`;
}
function variation(lesson, diagram) {
  const cases = practiceCases().filter(item => item.link_ids.includes(lesson.id));
  return `<section id="variation" data-nav="换个条件" class="section">
    <h2>换个条件</h2>
    ${paras(lesson.transfer)}
    ${diagram ? `<div class="challenge">
      <p>${technicalText(diagram.challenge)}</p>
      <details class="answer"><summary>查看推导</summary><div>${paras(diagram.answer)}</div></details>
    </div>` : ''}
    <aside class="limits"><h3>${lesson.reading_zh ? '资料与实测范围' : '适用条件'}</h3>${paras(lesson.limits)}</aside>
    ${gpuLessonLink(lesson.id)}
    ${cases.map(item => `<a class="case-link" href="#case/${item.id}">设计题 · ${esc(item.title)} ↗</a>`).join('')}
  </section>`;
}
function publicLink(url, label) {
  try { const parsed = new URL(url); if (parsed.protocol !== 'https:') return esc(label); }
  catch (_) { return esc(label); }
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
}
function unitChips(ids) {
  return `<div class="unit-chips">${(ids || []).map(id => {
    const unit = unitFor(id); if (!unit) return '';
    return unit.status === 'ready' ? `<a href="#lesson/${encodeURIComponent(id)}">${esc(id)} · ${esc(readingTitle(id))}</a>` : `<span title="${esc(unit.title)}">${esc(id)} · 待编写</span>`;
  }).join('')}</div>`;
}
let gpuObserver;
// Optional, read-only GPU exercises. No progress, feedback or device APIs.
const gpuStudy = () => data.manifest.practice?.gpu_study;
const gpuSources = refs => `<div class="gpu-refs">${refs.map(r=>publicLink(r.url,r.title)).join('')}</div>`;
const gpuNumber = n => Number(n.toFixed(2)).toLocaleString('en-US');
function gpuLessonLink(id) {
  const study = gpuStudy();
  if (!study) return '';
  const entry = Object.entries(study.labs).find(([,lab]) => lab.link_ids.includes(id));
  const path = study.path.find(s => s.link_ids.includes(id));
  if (!entry && !path) return '';
  const [key, title] = entry ? [entry[0],entry[1].title] : ['path',path.title];
  return `<a class="gpu-lesson-link" href="#gpu/${esc(key)}">现代 GPU 编程 · ${esc(title)} →</a>`;
}
function gpuRoute(study) {
  const rows = study.path.map((part,i) => `<section class="gpu-stage" id="gpu-part-${i}" data-nav="${esc(['执行与布局','性能模型','读 TIRx','GEMM 作业','注意力与测量','推理请求'][i] || part.title)}">
      <span class="gpu-no">${String(i+1).padStart(2,'0')}</span><div>
      <h2>${esc(part.title)}</h2>
      ${paras(part.task)}
      <a class="case-link" href="#${esc(part.dest)}">${part.dest.startsWith('case/')?'试做设计题':'打开交互图'} →</a>
      <details class="answer"><summary>核对思路</summary><div>${paras(part.check)}</div></details>
      ${gpuSources(part.sources)}
      ${unitChips(part.link_ids)}
    </div></section>`);
  return `<header class="hero"><h1>从数组下标到一次推理请求</h1>
    <p class="question">按 MLC 中文教材和 CMU 机器学习系统课选读。每次选一个问题，花 15–20 分钟推一遍。代码和原讲义留作扩展。</p></header>
    ${rows.join('')}`;
}
function renderGpu(key) {
  const study = gpuStudy();
  if (!study) return renderMap();
  current = null;
  const labs = study.labs;
  const tabs = Object.entries(labs).map(([id,lab])=>[id,lab.tab]).concat([['path','阅读与作业']]);
  if (!tabs.some(([id])=>id===key)) key = 'roofline';
  const lab = labs[key];
  document.title = (lab?.title || '阅读与作业') + ' · 现代 GPU 编程';
  $('#reader').innerHTML = `<article class="gpu" data-lab="${esc(key)}">
    <div class="breadcrumb"><a href="#map">学习地图</a> / 现代 GPU 编程<span>MLC × CMU</span></div>
    <nav class="gpu-tabs" aria-label="现代 GPU 编程">${tabs.map(([id,name])=>
      `<a href="#gpu/${esc(id)}" ${key===id?'aria-current="page"':''}>${esc(name)}</a>`).join('')}</nav>
    ${lab ? `<header id="gpu-start" data-nav="${esc(lab.tab)}" class="hero"><h1>${esc(lab.title)}</h1>
      <p class="question">${esc(lab.lead)}</p></header>
      <figure id="gpu-plot" aria-label="${esc(lab.tab)}交互图"></figure>
      <section class="gpu-detail" id="gpu-how" data-nav="计算依据">${paras(lab.detail)}</section>
      <section class="gpu-check" id="gpu-check" data-nav="自己试算">
        <h2>${esc(lab.question)}</h2>
        <div class="gpu-options" role="group" aria-label="选择答案，页面内核对">
          ${lab.choices.map((label,i)=>`<button type="button" data-pick="${i}" aria-pressed="false">${esc(label)}</button>`).join('')}
        </div>
        <p role="status" id="gpu-feedback"></p>
        <details class="answer"><summary>查看推导</summary><div>${paras(lab.answer)}</div></details>
        <details class="answer"><summary>用 Python 核对图中的数值</summary><pre><code>${esc(lab.python)}</code></pre></details>
      </section>
      <section class="gpu-reading" id="gpu-more" data-nav="课文与出处"><h2>接着读</h2>
        ${unitChips(lab.link_ids)}${gpuSources(lab.sources)}
        <a href="#gpu/path">查看教材、讲义与作业的对应关系 →</a>
      </section>` : gpuRoute(study)}
    <footer class="gpu-sources">
      <details class="answer" ${lab?'':'open'}><summary>源码版本与 GPU 要求</summary>
        <div>${paras(study.toolchains)}${gpuSources(study.resources)}</div>
      </details>
      <div class="row"><span>核对于 ${esc(study.checked_at)} · 练习仅在当前页面计算</span>
        <a href="#map">回到课程目录 →</a></div>
    </footer></article>`;
  if (lab) {
    const plots = {roofline:rooflineChart,handoff:handoffChart,gemm:gemmChart,attention:attentionChart};
    plots[key]($('#gpu-plot'),lab);
    $('#gpu-plot').addEventListener('keydown',e=>{
      const btn = e.target.closest('[data-soft],[data-version]');
      if (!btn || !['ArrowLeft','ArrowUp','ArrowDown','ArrowRight','Home','End'].includes(e.key)) return;
      const list = [...btn.parentNode.querySelectorAll('button')];
      const pos = e.key==='Home'?0:e.key==='End'?list.length-1:
        list.indexOf(btn)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);
      e.preventDefault();
      list[pos]?.focus();
      list[pos]?.click();
    });
    $('.gpu-options').addEventListener('click', e=>{
      const button = e.target.closest('[data-pick]');
      if (!button) return;
      for (const node of $('.gpu-options').children) node.setAttribute('aria-pressed',String(node===button));
      const ok = Number(button.dataset.pick) === lab.correct;
      $('#gpu-feedback').textContent = ok ? '答对了。' + lab.answer : ({
        roofline:'再看水平段。把两次带宽乘以 400，分别与 2,000 比较。',
        handoff:'再看屏障的两项计数。线程已经到了，传输还差多少字节？',
        gemm:'打开第 5 步和第 6 步，看看还有哪些条件一起变了。',
        attention:'试着把旧分母 2 和新权重 1.5 直接相加，再用 12.5 除以这个和。'
      })[key];
    });
  }
  
}

// Logarithmic axes keep the low-intensity end legible; the slider itself is linear.
function rooflineChart(plot) {
  plot.innerHTML = `<div class="gpu-caption"><b>Roofline</b><span>理论上界 · 双对数坐标</span></div>
    <div class="gpu-metric" aria-live="polite" aria-atomic="true"></div>
    <svg id="roof-curve" role="img" aria-label="横轴为算术强度，纵轴为性能上限"></svg>
    <div class="gpu-settings">
      <div class="row"><label for="gpu-intensity">算术强度</label><output for="gpu-intensity"></output></div>
      <input id="gpu-intensity" type="range" min="1" max="1000" step="1" value="10">
      <div class="row"><div class="gpu-presets" role="group" aria-label="算术强度预设">
        ${[10,40,250,400].map(i=>`<button type="button" data-intensity="${i}">${i}</button>`).join('')}
      </div><label>HBM 带宽 <select id="gpu-bw">
        <option value="4">4 TB/s</option><option value="8" selected>8 TB/s</option><option value="16">16 TB/s</option>
      </select></label></div>
    </div><figcaption id="gpu-reading"></figcaption>`;
  const input = $('#gpu-intensity'), bw = $('#gpu-bw'), svg = $('#roof-curve');
  const peak = 2000;
  function draw() {
    const width = Math.max(215,svg.clientWidth);
    const top=37, end=width-21, left=48, bottom=203;
    const i = +input.value, b = +bw.value, knee = peak/b, p = Math.min(i*b,peak);
    const x = v => left + (end-left)*Math.log10(v)/3;
    const y = v => bottom - (bottom-top)*Math.log(v/4)/Math.log(peak/4);
    const label = (px,py,str,anchor='middle')=>`<text x="${px}" y="${py}" text-anchor="${anchor}">${str}</text>`;
    const pts = `M${left},${y(b)} L${x(knee)},${top} H${end}`;
    svg.setAttribute('viewBox',`0 0 ${width} 255`);
    svg.setAttribute('aria-label',`算术强度 ${i} FLOP/B，上限 ${p} TFLOP/s，拐点 ${knee} FLOP/B。`);
    svg.innerHTML = `<path class="roof-fill" d="${pts} V${bottom} H${left} Z"/>
      ${[4,10,100,1000,2000].map(v=>`<path class="roof-grid" d="M${left},${y(v)}H${end}"/>${label(left-9,y(v)+4,v,'end')}`).join('')}
      ${[1,10,100,1000].map(v=>`<path class="roof-grid" d="M${x(v)},${top}V${bottom}"/>${label(x(v),bottom+20,v)}`).join('')}
      ${label(1,16,'TFLOP/s','start')}${label(end,247,'算术强度 · FLOP/B','end')}
      <path d="M${x(knee)},${top} V${bottom}" class="roof-knee"/>
      ${label(x(knee),16,'拐点 '+knee)}
      <path class="roof-line" d="${pts}"/>
      <circle cx="${x(knee)}" cy="${top}" r="4" fill="#096658"/>
      <path d="M${left},${y(p)}H${x(i)}V${bottom}" class="roof-guide"/>
      <circle cx="${x(i)}" cy="${y(p)}" r="11" fill="#b5572730"/>
      <circle cx="${x(i)}" cy="${y(p)}" r="6" fill="#ac4b19" stroke="white" stroke-width="2"/>`;
    plot.querySelector('output').textContent = i+' FLOP/B';
    plot.querySelector('.gpu-metric').innerHTML = `<b>${gpuNumber(p)}</b> TFLOP/s <span>${i===knee?'两者相交':i<knee?'受带宽限制':'受计算限制'} · 峰值的 ${gpuNumber(100*p/peak)}%</span>`;
    $('#gpu-reading').textContent = `min(2000, ${b} × ${i}) = ${gpuNumber(p)} TFLOP/s。算术强度达到 ${gpuNumber(knee)} FLOP/B 后，曲线变平。`;
    for (const btn of plot.querySelectorAll('[data-intensity]')) btn.setAttribute('aria-pressed',String(btn.dataset.intensity===input.value));
  }
  input.oninput = bw.onchange = draw;
  $('.gpu-presets').onclick = e => {
    if (e.target.dataset.intensity) { input.value = e.target.dataset.intensity; draw(); }
  };
  draw();
  gpuObserver = new ResizeObserver(draw);
  gpuObserver.observe(svg);
}

function handoffChart(plot) {
  let mask = 0, phase = 0;
  plot.innerHTML = `<div class="gpu-caption"><b>Blackwell · 一轮交接</b><button type="button" id="again">重新开始 ↺</button></div>
    <div class="transfer" aria-label="数据流向">
      <div class="gpu-box" id="tile-box"><b>HBM → 共享内存</b><div class="gpu-pair">
        <button type="button" data-tile="1">送达 A</button><button type="button" data-tile="2">送达 B</button>
      </div><small>每块 2,048 B</small></div>
      <span class="gpu-arrow" aria-hidden="true"></span>
      <div class="gpu-box" id="mma-box"><b>Tensor Core</b><button type="button" id="mma">发起乘加</button><small></small></div>
      <span class="gpu-arrow" aria-hidden="true"></span>
      <div class="gpu-box" id="acc-box"><b>TMEM → 寄存器</b><button type="button" id="read-acc">读回结果</button><small></small></div>
    </div>
    <div class="gpu-counter" aria-live="polite"></div>
    <figcaption id="transfer-note" role="status"></figcaption>`;
  const tiles = plot.querySelectorAll('[data-tile]');
  const mma = $('#mma'), read = $('#read-acc');
  function update() {
    const pending = mask === 3 ? 0 : mask ? 2048 : 4096;
    tiles.forEach((btn,i)=>{
      const arrived = Boolean(mask & Number(btn.dataset.tile));
      btn.disabled = arrived;
      btn.textContent = arrived ? ['A 已到','B 已到'][i] : ['送达 A','送达 B'][i];
    });
    mma.disabled = mask !== 3 || phase > 1;
    mma.textContent = ['发起乘加','乘加完成','已完成','已完成'][phase];
    read.disabled = phase !== 2;
    read.textContent = phase===3?'已读回':'读回结果';
    $('#mma-box small').textContent = mask!==3?'等待输入': ['输入已齐','等待完成通知','已收到通知','已收到通知'][phase];
    $('#acc-box small').textContent = ['等待乘加','正在累加','可以读回','输出就绪'][phase];
    $('.gpu-counter').innerHTML = `<span>输入屏障</span><span>待到线程 <b>0</b></span>
      <span>待传输 <b>${gpuNumber(pending)} B</b></span><span>本轮等待 <b>${pending?'未通过':'已通过'}</b></span>`;
    $('#transfer-note').textContent = pending===4096?'提交线程已登记 4,096 字节并到达屏障。点 A 或 B，让第一块数据到达。':
      pending?`${mask===1?'A':'B'} 已在共享内存里，另一块还在路上。虽然线程都到了，乘加仍要等。`:
      ['两项计数都归零。等待本轮输入完成后，可以用这一对数据发起乘加。',
       '乘加已发出，并通过 tcgen05.commit 关联完成通知。结果还没准备好。点“乘加完成”模拟硬件发来通知。',
       '收到完成通知并通过等待后，按规定同步，再从 TMEM 读回累加器。',
       '读回指令也已完成，寄存器里的值可以使用了。再试一次，把 A 和 B 的到达次序对调。'][phase];
  }
  tiles.forEach(btn=>btn.onclick=()=>{mask |= Number(btn.dataset.tile);update();});
  mma.onclick=()=>{phase++; update();};
  read.onclick=()=>{phase=3;update();};
  $('#again').onclick=()=>{mask=phase=0;update();};
  update();
}

function gemmChart(plot,lab) {
  // Use positions on a logarithmic axis. An absent measurement has no dot.
  const axis = ms => (Math.log10(ms)+2)*25;
  const data = lab.steps;
  plot.innerHTML = `<div class="gpu-caption"><b>GEMM · FP16 · 4096³</b><span>B200 · 教材作者计时</span></div>
    <div class="gemm-head"><span>选择步骤</span><div>${['0.01','0.1','1','10','100'].map(v=>`<span>${v}</span>`).join('')}</div><span>毫秒</span></div>
    <div id="gemm-rows" role="group" aria-label="各版本耗时，横轴为对数刻度">
    ${data.map((step,i)=>`<button type="button" data-version="${i+1}" aria-controls="gemm-focus">
      <span><small>${i===9?'—':String(i+1).padStart(2,'0')}</small>${esc(step.label)}</span>
      <svg width="100%" height="20" aria-hidden="true">
        ${[0,25,50,75,100].map(x=>`<line x1="${x}%" x2="${x}%" y2="20" />`).join('')}
        ${step.ms==null?'':`<line class="elapsed" x2="${axis(step.ms)}%" y1="10" y2="10"/><circle cx="${axis(step.ms)}%" cy="10" r="4"/>`}
      </svg><span>${step.ms==null?'未列':esc(step.ms)}</span></button>`).join('')}
    </div>
    <div class="gpu-settings"><label>比较基准 <select id="gemm-base">
      ${data.map((s,i)=>s.ms==null?'':`<option value="${i}">${i===9?'cuBLAS':'第 '+(i+1)+' 步'} · ${esc(s.ms)} ms</option>`).join('')}
    </select></label><span>对数刻度 · 越靠左越快</span></div>
    <div id="gemm-focus" aria-live="polite"></div>
    <figcaption>固定时钟，每版计时 1,000 次。未列耗时的行不参加比较。作业第 8 步另加了 4 级流水线。</figcaption>`;
  let selected = 8;
  const buttons = plot.querySelectorAll('[data-version]'), base = $('#gemm-base');
  function selectRow(i) {
    selected = i;
    const step = data[i], ref = data[Number(base.value)];
    const homework = i===9?'库函数对照':`教材 ${i+1} · 作业 ${i+1+(i>=7?1:0)}`;
    buttons.forEach((btn,k)=>btn.setAttribute('aria-pressed',String(k===i)));
    const ratio = step.ms == null ? null : ref.ms / step.ms;
    const label = step.ms==null ? '无单独计时' :
      `${gpuNumber(2*4096**3/(step.ms*1e9))} TFLOP/s · 相对基准 ${ratio >= .1 ? gpuNumber(ratio) : Number(ratio.toPrecision(3))}×`;
    $('#gemm-focus').innerHTML = `<div class="row"><b>${homework}</b><span>${label}</span></div>${paras(step.why)}`;
  }
  buttons.forEach((b,i)=>b.onclick=()=>selectRow(i));
  base.onchange=()=>selectRow(selected);
  selectRow(selected);
}

function attentionChart(plot) {
  plot.innerHTML = `<div class="gpu-caption"><b>在线 Softmax · 单行</b><span>每块 2 个位置</span></div>
    <div id="soft-steps" role="group" aria-label="在线累加推演">
      ${['第一块','换尺度','加入第二块','归一化'].map((s,i)=>`<button type="button" data-soft="${i}">${i+1} · ${s}</button>`).join('')}
    </div>
    <div class="gpu-matrix" aria-label="两块输入和有效权重">
      <span>分数</span><b>0</b><b>0</b><b>ln 2</b><b>ln 4</b>
      <span>值 V</span><span>2</span><span>4</span><span>6</span><span>8</span>
      <span id="weight-kind">权重</span>${[0,1,2,3].map(()=>`<span class="gpu-weight"></span>`).join('')}
    </div>
    <div id="soft-result" aria-live="polite"></div>
    <div id="soft-compare" hidden>
      <label><input type="checkbox" id="skip-scale">对照实验 · 漏掉旧分母的缩放</label>
      <p id="soft-error" role="status"></p>
    </div>
    <div class="row soft-controls">
      <button type="button" id="soft-back">← 上一步</button>
      <button type="button" id="soft-next">下一步 →</button>
    </div>
    <figcaption>这四个数代表一行里的四个位置。下方估算把整个头的所有行都存下来需要多少空间。</figcaption>
    <div class="gpu-space"><div class="row"><label>序列长度 L <select id="seq-len">
      ${[4096,8192,16384,32768,65536,131072].map(n=>`<option ${n===131072?'selected':''} value="${n}">${gpuNumber(n)}</option>`).join('')}
      </select></label><label>每个分数 <select id="seq-bytes"><option value="2">BF16</option><option value="4">FP32</option></select></label>
    </div><p id="score-space" aria-live="polite"></p></div>`;
  const scores = [0,0,Math.log(2),Math.log(4)], values = [2,4,6,8];
  const chips = plot.querySelectorAll('[data-soft]'), back = $('#soft-back'), next = $('#soft-next');
  // State is (reference score, denominator, unnormalized weighted sum).
  // Rebase both accumulators before incorporating the new tile.
  const first = {m:scores[0], den:2, num:values[0]+values[1]};
  const m2 = Math.max(first.m,...scores.slice(2)), scale = Math.exp(first.m-m2);
  const rebased = {m:m2,den:first.den*scale,num:first.num*scale};
  const merged = scores.slice(2).reduce(({m,den,num},s,i)=>{
    const w = Math.exp(s-m);
    return {m,den:den+w,num:num+w*values[i+2]};
  },rebased);
  const compare = $('#skip-scale');
  compare.onchange = () => {
    const wrongDen = first.den + (merged.den-rebased.den);
    $('#soft-error').textContent = compare.checked ?
      `误算结果 ${merged.num} ÷ ${wrongDen} ≈ ${gpuNumber(merged.num/wrongDen)}。用错分母后，四个系数的和只有 ${gpuNumber(merged.den/wrongDen)}，小于 1。` : '';
  };
  let step = 0;
  function show(n) {
    step = n;
    chips.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===step)));
    back.disabled = n===0;
    next.textContent = n===3?'从头再看 ↺':'下一步 →';
    const {m,den,num} = [first,rebased,merged,merged][n];
    // Reconstruct individual weights only to draw the four bars.
    const weights = scores.map((s,i)=>n<2 && i>1 ? 0 : Math.exp(s-m));
    $('#soft-compare').hidden = n!==3;
    compare.checked = false;
    compare.onchange();
    $('#weight-kind').textContent = n===3?'概率':'权重';
    plot.querySelectorAll('.gpu-weight').forEach((cell,i)=>{
      const w = n===3 ? weights[i]/den : weights[i];
      cell.innerHTML = !w?'—':`<span>${Number(w.toFixed(4))}</span><svg width="100%" height="8" aria-hidden="true"><rect width="${w*100}%" height="6" rx="3"></rect></svg>`;
    });
    const explain = [
      '第一块的最大值为 0，两个权重都是 1。权重和为 2，加权和为 2 + 4 = 6。第二块还没加进来。',
      '第二块的最大值是 ln 4。旧权重同乘 exp(0 − ln 4) = ¼，原来的两项和也要一起缩小。',
      '新权重是 ½ 和 1。分母加上 1.5，加权和加上 ½ × 6 + 1 × 8 = 11。',
      `把加权和除以权重和，${num} ÷ ${den} = ${num/den}。整行直接计算也得到 (2 + 4 + 12 + 32) ÷ 8 = 6.25。`
    ];
    $('#soft-result').innerHTML = `<div class="gpu-counter"><span>参考值 m <b>${n?'ln 4':'0'}</b></span>
      <span>权重和 ℓ <b>${den}</b></span><span>加权和 u <b>${num}</b></span></div>
      <p>${explain[n]}</p>`;
  }
  chips.forEach((btn,i)=>btn.onclick=()=>show(i));
  back.onclick=()=>show(step-1);
  next.onclick=()=>show((step+1)%4);
  const len=$('#seq-len'), bytes=$('#seq-bytes');
  function storage() {
    const total = Number(len.value)**2 * Number(bytes.value);
    const size = total>=2**30?total/2**30+' GiB':total/2**20+' MiB';
    $('#score-space').innerHTML = `${gpuNumber(Number(len.value))}² × ${Number(bytes.value)} B = <b>${size}</b>。只算一个样本、一个头的一张稠密分数矩阵。KV 缓存和其他张量另计，实际节省量要看原实现。`;
  }
  len.onchange=bytes.onchange=storage;
  show(0);
  storage();
}


function caseLinks() {
  if (!practiceCases().length) return '';
  return `<section class="case-links">
    <h2>系统设计题</h2>
    ${practiceCases().map(item => `<a href="#case/${item.id}"><span>${esc(item.title)}</span><span>→</span></a>`).join('')}
  </section>`;
}

// Compute the three examples in the browser. Each control varies one of the stated assumptions.
function modelControls(id) {
  if (id === 'layout') {
    return `<label for="model-value">整列起始偏移（字节）</label>
      <input type="range" id="model-value" min="0" max="60" step="4" value="0">
      <output for="model-value" id="model-display"></output>`;
  }
  if (id === 'network') {
    return `<label for="model-value">有效带宽（Gbit/s）</label>
      <input type="range" id="model-value" min="40" max="200" step="5" value="100">
      <output for="model-value" id="model-display"></output>
      <label class="model-extra"><input type="checkbox" id="overlap" checked> 排队与传输重叠</label>`;
  }
  return `<label for="model-value">第一条旧请求的初始长度</label>
    <input type="range" id="model-value" min="1" max="32" step="1" value="15">
    <output for="model-value" id="model-display"></output>
    <label class="model-extra"><input type="checkbox" id="prefill-first"> 先做预填充</label>`;
}
function updateModel(id) {
  const value = Number($('#model-value').value);
  $('#model-display').textContent = value;
  const rows = $('#model-report');
  if (id === 'layout') {
    const lines = Math.floor((value + 127) / 64) + 1;
    const segments = Math.floor((value + 127) / 32) - Math.floor(value / 32) + 1;
    rows.innerHTML = `<p>从第 ${value} 字节读到第 ${value + 127} 字节，包含两个端点。</p>
      ${segmentStrip('CPU 缓存行', 64, value, lines)}
      ${segmentStrip('GPU 访问段', 32, value, segments)}`;
  } else if (id === 'network') {
    const transit = 2000 / value;
    const start = $('#overlap').checked ? Math.max(12, transit) : 12 + transit;
    const finish = start + 8;
    const decision = finish === 32 ? '两边打平' : finish < 32 ? '远端更早' : '本机更早';
    rows.innerHTML = `<p>传输耗时 ${transit.toFixed(1)} ms，远端从第 ${start.toFixed(1)} ms 开始解码。${decision}。</p>
      ${timeBar('本机', 32, 70)}${timeBar('远端', finish, 70)}`;
  } else {
    const prefill = $('#prefill-first').checked;
    const blocks = [value+1,17,33,8].map(n => Math.ceil(n/16));
    const total = blocks.reduce((sum, count) => sum + count, 0);
    const message = total > 7 ? '超出容量，两项工作无法全部完成。' :
      prefill ? '旧请求在第 16 ms 完成，超过时限 1 ms。' : '旧请求在第 10 ms 完成，新请求在第 16 ms 完成。两项都准时。';
    rows.innerHTML = `<p>共需 ${blocks.join(' + ')} = ${total} 块，容量为 7 块。${message}</p>
      ${total > 7 ? '' : timeBar('旧请求', prefill ? 16 : 10, 18) + timeBar('新请求', prefill ? 6 : 16, 18)}`;
  }
}
function segmentStrip(label, size, offset, count) {
  const start = Math.floor(offset/size);
  const chunks = Array.from({length:count}, (_, i) => {
    const base = (start+i)*size;
    const bytes = Math.min(base+size, offset+128) - Math.max(base,offset);
    return `<span><meter value="${bytes}" max="${size}" aria-label="第 ${i+1} 段"></meter>${bytes} B</span>`;
  }).join('');
  return `<div class="segments"><strong>${label} × ${count}</strong>${chunks}</div>`;
}
function timeBar(label, ms, max) {
  return `<div class="time-bar"><span>${label}</span><meter value="${ms}" max="${max}" aria-label="${label}完成时间"></meter>
    <strong>${Number(ms.toFixed(1))} ms</strong></div>`;
}
function renderCase(id) {
  current = null;
  const item = practiceCases().find(row => row.id === id);
  if (!item) return renderMap();
  const interactive = ['layout','network','serving'].includes(item.id);
  document.title = `${item.title} · 系统设计题`;
  $('#reader').innerHTML = `<header class="hero">
      <div class="breadcrumb"><a href="#map">学习地图</a> / 系统设计题</div>
      <h1>${esc(item.title)}</h1>
    </header>
    <article class="case-study">
      ${paras(item.setup)}
      <div class="reference-table"><table>
        <thead><tr>${item.headings.map(label => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
        <tbody>${item.rows.map(row => `<tr>${row.map(value => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${paras(item.question)}
      <details class="answer"><summary>查看推导</summary><div>${paras(item.solution)}</div></details>
      <section class="model"><h2>换个条件再算一次</h2>
        ${interactive ? `<div class="model-input">${modelControls(item.id)}</div>
          <div id="model-report" aria-live="polite"></div>` : ''}
        <details class="answer"><summary>为什么结果会变？</summary><div>${paras(item.variation)}</div></details>
      </section>
      <h2>独立核对</h2>${paras(item.check)}
      <ul class="sources">${item.sources.map(source => `<li>${publicLink(source.url,source.title)}
        <p>${esc(source.locator)}${source.checked_at ? ' · '+esc(source.checked_at) : ''}</p></li>`).join('')}</ul>
      ${unitChips(item.link_ids)}
    </article>`;
  if (interactive) {
    $('.model-input').addEventListener('input', () => updateModel(item.id));
    updateModel(item.id);
  }
  
}

const groups = [
  ['base','程序与硬件','从一次 print 调用开始，跟踪字节、地址和寄存器。'],
  ['cluster','GPU 集群','沿着 GPU 之间的路径，辨别机内互连与跨机网络。'],
  ['kernel','CUDA 与性能','跟踪一个矩阵块的搬运、计算和写回。'],
  ['inference','大模型推理','把一次请求拆成预填充、解码和缓存分配。']
];
function category(id) {
  if (!id.startsWith('INFRA-')) return 'base';
  const num=Number(id.slice(6));
  return num<24?'cluster':num<32?'kernel':'inference';
}
function renderMap(filter='all') {
  document.title='计算机体系课程 · Computer Systems';
  const tabs=[['all','全部'],...groups,['cases','系统设计题']];
  const active = tabs.some(([key])=>key===filter)?filter:'all';
  $('#reader').innerHTML = `<header class="hero">
    <div class="breadcrumb"><a href="../#notes">Computer Systems</a> / 中文课程</div>
    <h1>计算机体系课程</h1>
    <p class="question">Python 打印一个整数时，屏幕接收的是哪个字节？从这几行程序出发，逐步读到 GPU 怎样搬运数据、推理服务怎样调度请求。</p>
    <div class="row"><a href="#lesson/CS01" class="continue">从第一课开始 →</a>
    <span class="field-hint">${data.lessons.length} 节课 · 每次约 15–20 分钟</span></div>
    </header>
    <a class="gpu-banner" href="#gpu"><svg width="80" height="46" viewBox="0 0 80 46" aria-hidden="true">
      <path d="M4 42L45 5H76V42Z" fill="#d5ede3"/><path d="M4 42L45 5H76" fill="none" stroke="currentColor" stroke-width="2.5"/>
      <path d="M28 20V42" stroke="#ad542e" stroke-dasharray="3 2"/><circle cx="28" cy="20" r="4" fill="#ad542e"/>
    </svg><span><b>现代 GPU 编程</b><small>四张交互图 · Roofline、异步搬运、GEMM 和注意力</small></span><span>→</span></a>
    <nav class="chapter-tabs" aria-label="按主题筛选">${tabs.map(([k,t])=>`<a href="#map/${k}" ${k===active?'aria-current="page"':''}>${t}</a>`).join('')}</nav>
    <input type="search" id="query" aria-label="搜索课名或编号" placeholder="搜索课名、问题或编号">
    <div id="matches"></div>`;
  function filterRows() {
    const q=$('#query').value.trim().toLowerCase();
    const sections=groups.filter(([k])=>active==='all'||active===k).map(([k,title,intro])=>{
      const items=data.lessons.filter(l=>category(l.id)===k && [l.id,l.title,readingTitle(l.id),l.question,l.reading_zh?.question].join(' ').toLowerCase().includes(q));
      return !items.length?'':`<section class="map-stage" id="group-${k}" data-nav="${title}">
        <h2>${title}</h2><p>${intro}</p>${items.map(l=>`<article class="unit-card"><a href="#lesson/${esc(l.id)}">
        <span class="unit-code">${esc(l.id)}</span><h3>${esc(readingTitle(l.id))}</h3><span class="unit-state">${esc(l.minutes)} 分钟 →</span>
        </a></article>`).join('')}</section>`;
    }).join('');
    const cases = (active==='all'||active==='cases') ? practiceCases().filter(c=>[c.title,c.id,c.question].join(' ').toLowerCase().includes(q)):[];
    $('#matches').innerHTML=(sections+(cases.length?`<section id="challenges" data-nav="系统设计题" class="case-links">
      <h2>系统设计题</h2>${cases.map(c=>`<a href="#case/${esc(c.id)}">${esc(c.title)} <span>→</span></a>`).join('')}</section>`:'')) ||
      '<p class="public-notes">没有找到这节课。可以更换关键词，或查看<a href="#map">全部课程</a>。</p>';
    buildSectionNav();
  }
  $('#query').oninput=filterRows;
  filterRows();
}
function renderLibrary() {
  document.title='教材与作业 · 计算机体系课程';
  $('#reader').innerHTML=`<header class="hero"><div class="breadcrumb"><a href="#map">课程目录</a> / 参考资料</div>
    <h1>教材与作业</h1><p class="question">六本书按主题选读。原书、讲义和代码各自的授权以发布方说明为准。</p>
    <a href="#gpu/path">查看现代 GPU 编程的阅读路线与作业 →</a></header>
    <section class="public-notes" id="shelf" data-nav="基础教材">
      ${data.books.map(b=>`<article><h3>${esc(b.zh_title)} · 第 ${esc(b.edition)} 版</h3><p>${esc(b.title)}</p>${paras(b.purpose)}</article>`).join('')}</section>
    ${[['guides','大学课程与作业'],['open_books','公开教材与源码'],['articles','核心文章']].map(([key,label])=>
      `<section class="public-notes" id="${key}" data-nav="${label}"><h2>${label}</h2>
      ${data.resources[key].map(r=>`<article><h3>${publicLink(r.url,r.title)}</h3>${paras(r.reason || '')}
        <div class="resource-links">${r.repo_url?publicLink(r.repo_url,'源码'):''} ${r.exercises_url?publicLink(r.exercises_url,'练习与作业'):''}</div>
        </article>`).join('')}</section>`).join('')}`;
}
function renderLesson(lesson) {
  current=lesson;
  const id=lesson.id, guide=lesson.reading_zh, diagram=diagramFor(id), ex=lesson.experiment;
  const index=data.lessons.indexOf(lesson);
  const more=lesson.reading_zh?`<details class="answer"><summary>阅读英文讲解</summary><div lang="en">${paras([lesson.question,...lesson.explanation])}</div></details>`:'';
  const paragraphs=guide?.paragraphs || lesson.explanation;
  const adjacent=pos=>{
    const other=data.lessons[pos];
    return other?`<a href="#lesson/${esc(other.id)}">${pos<index?'上一节':'下一节'} · ${esc(readingTitle(other.id))} →</a>`:'<a href="#map">回到目录 →</a>';
  };
  document.title=readingTitle(id)+' · 计算机体系课程';
  $('#reader').innerHTML=`<header id="opening" data-nav="本课问题" class="hero lesson-header">
    <div class="breadcrumb"><a href="#map/${category(id)}">课程目录</a> / <span class="eyebrow">${esc(id)}</span><span class="time">${esc(lesson.minutes)} 分钟</span></div>
    <h1>${esc(readingTitle(id))}</h1><p class="question">${technicalText(guide?.question || lesson.question)}</p>
    </header>
    <section class="explanation">${lessonParagraphs(paragraphs.slice(0,1))}
      ${tracePanel(lesson,diagram)}
      <div id="mechanism" data-nav="原理详解">${lessonParagraphs(paragraphs.slice(1))}${more}</div>
    </section>
    <section class="section public-experiment lab-card" id="exercise" data-nav="动手实验"><h2>动手实验</h2>
      ${paras(ex.instruction)}
      ${ex.download?`<a download href="${esc(ex.download)}">下载 ${esc(ex.download)} ↓</a>
      <p class="field-hint">在脚本所在目录使用 Python 3 运行。涉及 C 的例子需要本地编译器。</p>`:''}
      ${ex.command?`<pre><code>${esc(ex.command)}</code></pre>`:''}
      <details class="answer"><summary>核对预期结果</summary><div>${paras(ex.expected)}</div></details>
      <details class="answer"><summary>查看解答</summary><div class="lesson-answer">${paras(lesson.answer)}</div></details>
    </section>
    ${variation(lesson,diagram)}
    <section class="section" id="references" data-nav="出处与阅读">
      <h2>出处与阅读</h2>${paras(bookRefs(lesson.book_refs))}
      <details class="answer"><summary>参考资料</summary><ul class="sources">
      ${lesson.sources.map(s=>`<li>${publicLink(s.url,s.title)}<p>${esc(s.locator)}${s.checked_at?' · '+esc(s.checked_at):''}</p></li>`).join('')}</ul></details>
      ${guides(lesson)}
    </section>
    <nav class="sequence" aria-label="章节导航">${adjacent(index-1)}${adjacent(index+1)}</nav>`;
  mountTrace();
}
function route() {
  if(!data) return;
  gpuObserver?.disconnect();
  gpuObserver=null;
  current=null;
  const [area,key] = location.hash.slice(1).split('/');
  const nav=['gpu','library'].includes(area)?area:'map';
  document.querySelectorAll('.topbar nav a').forEach(a=>{
    a.classList.toggle('active',a.id==='nav-'+nav);
    if(a.classList.contains('active')) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  if(area==='gpu') renderGpu(key);
  else if(area==='case') renderCase(key);
  else if(area==='library') renderLibrary();
  else if(area==='lesson' && lessonFor(key))renderLesson(lessonFor(key));
  else renderMap(area==='map'?key:'all');
  buildSectionNav();
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',()=>{route();$('#reader').focus({preventScroll:true});});
fetch('lessons.json?v=ead31be346cf').then(r=>{
  if(!r.ok) throw new Error('Unavailable');
  return r.json();
}).then(payload=>{data=payload;route();}).catch(()=>{
  $('#reader').innerHTML='<p>课程暂时无法加载，请刷新重试。</p><a href="../#notes">返回 Computer Systems</a>';
});

