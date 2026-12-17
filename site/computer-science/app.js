'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[s]);
const num = (n,d=2) => n.toLocaleString('en-US', {maximumFractionDigits:d});
const pad = n => String(n).padStart(2,'0');
const src = pairs => (pairs || []).map(([title,url]) => /^https:\/\/[^\s]+$/.test(url)
  ? `<a rel="noopener noreferrer" href="${esc(url)}" target="_blank">${esc(title)}&nbsp;↗</a>` : '').join('');
const chapters = 'https://zero-to-sglang.datawhale.cc/eng/';
const series = [
  ['0.1','Nov 2','03:08','Ethics in open source','part0/Part0-Coding-Ethics-and-Open-Source-Spirit','Document a performance claim with its source, software version, measurement scope, and limitations.',['profile']],
  ['0.2','Nov 6','06:25','Deploy your first SGLang server','part0/Part0-Deploy-Your-First-SGLang-Server','Bind the server to localhost, send one request, and run a reproducible serving benchmark.',['serve']],
  ['I','Nov 10','16:34','How language models run inference','part1/Chapter2_Introduction%20to%20Inference','Trace a batch through prefill and decode. Identify the matrix shapes at each stage and the units of work an SM schedules.',['warp','hbm','tensor']],
  ['II','Nov 13','36:29','KV caching, continuous batching, RadixAttention, and speculative decoding','part2/Chapter1_mini-sglang-What-an-Inference-Engine-Looks-Like','Test physical paging and logical prefix matching separately. Compare time to first token with the interval between subsequent tokens.',['kv','paged','radix','batch','speculate']],
  ['III','Nov 18','20:57','Advanced inference techniques','part3/Chapter1_Attention-Backends','For a single request, compare the bytes moved by tiled attention, cache retrieval across memory tiers, and transfers between servers.',['flash','pd','tier']],
  ['IV','Nov 19','12:07','Contributing to SGLang','part4/Chapter3_SGLang-PR-Workflow','Give reviewers a minimal example, a correctness test, and a performance comparison. Explain what changed and why.',['profile']]
];
const lessonMap = new Map([...gpuLessons,...inferenceLessons].map(l => [l.id,l]));
const groups = [
  ['Deployment and GPU basics',['serve','warp','hbm','tensor']],
  ['KV cache and attention',['kv','paged','radix','flash']],
  ['Scheduling and performance',['batch','pd','tier','speculate','profile']]
];
const order = groups.flatMap(g => g[1]);
const labLink = id => ['warp','hbm','tensor'].includes(id) ? '#lab/warp' : '#lab/kv';
const chapterLink = id => `<a href="#notes/${id}">${esc(lessonMap.get(id).title)}&nbsp;→</a>`;
const key = 'tz.cs.sglang.v1';
let done = [];
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved)) done = series.map((_,i)=>i).filter(i=>saved.includes(i));
} catch {}
function updateProgress() {
  $('progress').textContent = `${done.length} of ${series.length} complete`;
}
function renderCourse() {
  updateProgress();
  $('episodes').innerHTML = series.map(([part,date,time,title,path,task,ids],i) => `
    <article class="episode" id="episode${i}">
      <div><span class="kicker">PART ${part}</span><div class="stamp">${date} · ${time}</div></div>
      <div><h2>${title}</h2><p>${task}</p>
        <div class="sources"><a href="${chapters}${path}.html">Read chapter ↗</a>${ids.map(chapterLink).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" value="${i}" aria-label="Done · ${esc(title)}" ${done.includes(i)?'checked':''}> Done</label>
    </article>`).join('');
}
$('episodes').addEventListener('change', e => {
  const id = Number(e.target.value);
  done = done.filter(i => i!==id);
  if(e.target.checked) done.push(id);
  updateProgress();
  try { localStorage.setItem(key,JSON.stringify(done)); }
  catch { $('progress').textContent += ' · Saved for this session only'; }
});
function renderLesson(id) {
  if(!lessonMap.has(id)) id = order[0];
  const lesson = lessonMap.get(id), i = order.indexOf(id);
  const links = groups.map(([g,ids]) => `<h3>${g}</h3>`+ids.map(k =>
    `<a href="#notes/${k}" ${k===id?'aria-current="page"':''}><span>${pad(order.indexOf(k)+1)}</span>${esc(lessonMap.get(k).title)}</a>`).join('')).join('');
  $('toc').innerHTML = `<div class="contents">${links}</div><label class="smallToc">Choose a lesson<select id="choose">${order.map((k,j)=>`<option value="${k}" ${k===id?'selected':''}>${pad(j+1)} · ${esc(lessonMap.get(k).title)}</option>`).join('')}</select></label>`;
  $('choose').onchange = e => { location.hash = 'notes/'+e.target.value; };
  $('chapter').innerHTML = `<div class="kicker">LESSON ${pad(i+1)} / ${order.length}</div>
    <h2>${esc(lesson.title)}</h2><p class="lead">${esc(lesson.subtitle)}</p>
    <h3>How it works</h3><p>${esc(lesson.concept)}</p>
    <h3>Try it yourself</h3><p>${esc(lesson.procedure)}</p>
    <div class="code"><div class="row"><span>Example to run locally</span><button id="copyCode">Copy code</button></div>
      <pre tabindex="0"><code id="sample">${esc(lesson.code)}</code></pre></div>
    <h3>What to look for</h3><p>${esc(lesson.check)}</p>
    <div class="sources">${src(lesson.refs)}<a href="${labLink(id)}">Open lab →</a></div>
    <div class="turn row"><a href="${i?'#notes/'+order[i-1]:'#course'}">← ${i?'Previous':'Course'}</a><a href="${i+1<order.length?'#notes/'+order[i+1]:'#course'}">${i+1<order.length?'Next':'Course'} →</a></div>`;
  $('copyCode').onclick = async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(lesson.code); b.textContent='Copied'; }
    catch { const r=document.createRange(); r.selectNodeContents($('sample')); const s=getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent='Selected. Copy manually.'; }
  };
}
let dates=[];
const archive=new Map();
let requestId=0;
function lessonCard(l) {
  if(!l||!lessonMap.has(l.id)) return '';
  const episode = series[l.episode];
  const useWarp = ['hbm','tensor','warp','profile'].includes(l.id);
  return `<aside class="dailyLesson">
    <div class="lessonCopy">
      <div class="kicker">DAILY LESSON · ${episode?'SGLang '+episode[0]:'SYSTEMS'}</div>
      <h2>${esc(l.title)}</h2><p>${esc(l.body)}</p>
      <details class="task"><summary>Try it yourself</summary><p>${esc(l.task)}</p></details>
      <div class="sources"><a class="button" href="#notes/${l.id}">Lesson and code →</a>${episode?`<a href="#course/${l.episode}">Course episode →</a>`:''}${src(l.refs)}</div>
    </div>
    ${useWarp?`<div class="mini">
      <div class="row"><strong>WARP LOAD</strong><span>32 lanes · FP32</span></div>
      <div id="miniBytes"></div><div id="miniCells" aria-hidden="true"></div>
      <label>Stride (elements)<select id="miniStride"><option>1</option><option>2</option><option>4</option><option>8</option></select></label>
      <a href="#lab/warp" id="openWarp">View lane addresses →</a>
    </div>`:`<div class="mini">
      <div class="row"><strong>KV CACHE</strong><span>32 layers · BF16 · 8K</span></div>
      <div id="miniBytes"></div>
      <div id="miniCells" aria-hidden="true"></div>
      <label>KV heads<select id="miniHeads" aria-label="KV heads"><option value="1">MQA · 1</option><option selected value="8">GQA · 8</option><option value="32">MHA · 32</option></select></label>
      <a href="#lab/kv" id="openScenario">Open the KV cache lab →</a>
    </div>`}
  </aside>`;
}
function updateMini() {
  const h=Number($('miniHeads').value);
  $('miniBytes').innerHTML=`<b>${num(h/8,3)}</b> GiB <small>per request</small>`;
  $('miniCells').innerHTML=Array.from({length:32},(_,i)=>`<i class="${i<h?'on':''}"></i>`).join('');
}
function renderItem(e,i) {
  return `<details class="event" ${i===0?'open':''}><summary>
    <span class="number">${pad(i+1)}</span>
    <span class="eventTitle"><span class="meta">${esc(e.tag)} · ${esc(e.company)}</span><strong>${esc(e.title)}</strong></span>
    <span class="stamp">${esc(e.date)}</span>
    </summary><div class="inside">
      <p>${esc(e.fact)}</p><p><b>Why it matters.</b> ${esc(e.impact)}</p>
      <div class="sources">Published ${esc(e.date)} ${src(e.refs)}</div>
    </div></details>`;
}
async function renderIssue(date) {
  if(!dates.length) return;
  const day = dates.includes(date) ? date : dates[0];
  const ticket = ++requestId;
  $('issueDate').value=day;
  if(!archive.has(day)) {
    $('report').textContent='Loading the brief for '+day+'…';
    try {
      const result=await fetch('daily/'+day+'.json',{cache:'no-cache'});
      if(!result.ok) throw new Error('Missing issue');
      const data=await result.json();
      if(data.date!==day || !Array.isArray(data.events)||!Array.isArray(data.watch)) throw new Error('Invalid issue');
      archive.set(day,data);
    } catch {
      if(ticket===requestId) $('report').innerHTML='<p>This issue is unavailable. Choose another date or <a href="daily/'+day+'.json">check the source file</a>.</p>';
      return;
    }
  }
  if(ticket!==requestId) return;
  const d=archive.get(day);
  $('issueDate').value=d.date;
  // Keep records visible even if a future issue introduces another category.
  const byKind = new Map([['New today', []], ['Earlier reports', []], ['Other reports', []]]);
  for (const event of d.events) (byKind.get(event.kind) || byKind.get('Other reports')).push(event);
  let index = 0;
  const sections = Array.from(byKind).map(([group,entries])=>{
    if(!entries.length) return group==='New today' ? '<p class="meta">No new reports in this issue. See the coverage notes for details.</p>' : '';
    return `<h2 class="sectionTitle">${group}<span>${pad(entries.length)}</span></h2>`+entries.map(e=>renderItem(e,index++)).join('');
  }).join('');
  $('report').innerHTML=`<p class="lead">${esc(d.lead)}</p>
    <div class="meta">Reporting period · ${esc(d.start)} to ${esc(d.cutoff)} · Beijing time</div>
    ${lessonCard(d.lesson)}
    <div class="digest"><div>${sections}</div>
    <aside class="watch"><h2 class="sectionTitle">What to watch</h2>${d.watch.map(x=>`<div><p>${esc(x.text)}</p><div class="sources">${src(x.refs)}</div></div>`).join('')}
    <details open><summary>Coverage and limitations</summary><p>${esc(d.scope)} ${esc(d.gap)}</p><p>Publication dates follow each source’s local time. Event dates are noted separately. The next review starts at ${esc(d.cutoff)} Beijing time.</p></details></aside></div>`;
  if($('miniStride')) {
    const update=()=>{
      const count=warpModel({stride:Number($('miniStride').value),offset:0,active:32}).count;
      $('miniBytes').innerHTML=`<b>${count}</b> sectors <small>per warp</small>`;
      $('miniCells').innerHTML=Array.from({length:32},(_,i)=>`<i class="${i<count?'on':''}"></i>`).join('');
    };
    $('miniStride').onchange=update;
    update();
    $('openWarp').onclick=()=>{
      const f=$('warpForm'); f.reset(); f.elements.stride.value=$('miniStride').value;
      drawWarp();
    };
  }
  if($('miniHeads')) {
    $('miniHeads').onchange=updateMini;
    updateMini();
    $('openScenario').onclick=()=>{
      const f=$('kvForm'); f.reset(); f.elements.heads.value=$('miniHeads').value;
      drawKV();
    };
  }
}
$('issueDate').onchange=e=>{location.hash='daily/'+e.target.value;};

const GiB=2**30;
function kvModel({layers,heads,dim,bytes,seq,page,prefix,batch,budget,link}) {
  const unit=2*layers*heads*dim*bytes;
  const pages=Math.ceil(seq/page), shared=Math.floor(prefix/page);
  const physical=pages*batch-shared*(batch-1);
  const cache=physical*page*unit;
  return {unit,pages,shared,physical,cache,one:seq*unit,spare:budget*GiB-cache,
    saved:(batch-1)*shared*page*unit,waste:(page*pages-seq)*batch*unit,
    ms:seq*unit/(link*1e9)*1000};
}
function warpModel({stride,offset,active}) {
  const sectors=new Map();
  for(let lane=0;lane<active;lane++) {
    const word=offset/4+lane*stride, id=Math.floor(word/8);
    if(!sectors.has(id)) sectors.set(id,Array(8).fill(null));
    sectors.get(id)[word%8]=lane;
  }
  return {sectors,count:sectors.size,ratio:100*active/(8*sectors.size)};
}
const readForm = f=>Object.fromEntries(Array.from(new FormData(f),([key,val])=>[key,Number(val)]));
const size = b => {
  const power = Math.min(3,Math.max(0,Math.floor(Math.log2(Math.abs(b)||1)/10)));
  return num(b/1024**power,3)+' '+['B','KiB','MiB','GiB'][power];
};
const metric = (title,value) => `<div><dt>${title}</dt><dd>${value}</dd></div>`;
function drawKV() {
  const f=$('kvForm'), input=readForm(f), o=$('kvOut');
  f.elements.prefix.max=String(input.seq);
  if(!f.checkValidity()) {
    o.innerHTML='<p class="panel">Check the input ranges. The shared prefix must be between zero and the number of tokens per request.</p>';
    return;
  }
  const r=kvModel(input);
  o.innerHTML=`<div class="result">
    <div class="kicker">KV memory · ${num(r.physical)} physical ${r.physical===1?'page':'pages'}</div>
    <div class="primary">${size(r.cache)}</div>
    <progress aria-label="KV budget used" value="${Math.min(1,r.cache/(input.budget*GiB))}" max="1"></progress>
    <p class="${r.spare<0?'over':''}">${size(Math.abs(r.spare))} ${r.spare<0?'over budget':'available'} · ${num(100*r.cache/(input.budget*GiB),1)}% of budget used</p>
    <dl>${metric('Per token',size(r.unit))}${metric('KV per request',size(r.one))}
    ${metric('Prefix savings',size(r.saved))}${metric('Unused tail space',size(r.waste))}
    ${metric('Shared pages',num(r.shared))}${metric('Transfer per request',num(r.ms,5)+' ms')}</dl></div>
    <div class="explain short"><b>Physical page count</b><p>Each request uses ${num(r.pages)} ${r.pages===1?'page':'pages'}. Shared pages count only once.</p>
    <p>${num(r.shared)} + ${num(input.batch)} × (${num(r.pages)} − ${num(r.shared)}) = ${num(r.physical)}</p>
    <b>Transfer time</b><p>${num(r.one)} B ÷ (${num(input.link,6)} × 10⁹ B/s) assumes a dedicated link with no overlap between transfer and computation. Continuous batching can change queue times and bandwidth allocation.</p></div>`;
}
function drawWarp() {
  const input=readForm($('warpForm')), r=warpModel(input);
  $('activeN').textContent=input.active;
  const rows=Array.from(r.sectors,([id,slots])=>`<div class="sector"><b>S${pad(id)}</b>${slots.map(lane=>
    lane===null?'<span></span>':`<span class="used" title="lane ${lane} · offset ${input.offset+lane*4*input.stride} B">${pad(lane)}</span>`).join('')}</div>`).join('');
  $('warpOut').innerHTML=`<div class="result"><dl>
    ${metric('Sectors touched',r.count+' × 32 B')+metric('Useful bytes',input.active*4+' B')+metric('Bytes covered',r.count*32+' B')+metric('Utilization',num(r.ratio,2)+'%')}</dl>
    <p>Each row shows one 32-byte sector. Each blue cell holds the lane ID for a 4-byte read. Untouched sectors are omitted.</p>
    <div class="sectors">${rows}</div></div>
    <div class="panel flow"><h3>How data moves on Hopper</h3>
    <div class="path"><b>HBM</b><span>⇄</span><b>L2</b><span>→</span><b>SM</b></div>
    <p>A global load can reach a register through L1 or bypass it. A cache hit avoids another read from HBM.</p>
    <div class="path"><b>TMA</b><span>→</span><b>Shared</b><span>→</span><b>WGMMA</b></div>
    <p>TMA can load matrix tiles into shared memory asynchronously. Once the data are visible, four warps cooperate on a matrix multiply-accumulate operation and keep the results in registers. A single kernel can use both paths.</p></div>`;
}
for(const [name,fn] of [['kvForm',drawKV],['warpForm',drawWarp]]) {
  $(name).addEventListener('input',fn);
  $(name).addEventListener('reset',()=>setTimeout(fn,0));
  $(name).addEventListener('submit',e=>e.preventDefault());
}
function route() {
  let [page,id]=location.hash.slice(1).split('/');
  if(!['daily','course','notes','lab'].includes(page)) page='daily';
  for(const p of ['daily','course','notes','lab']) $(p).hidden=p!==page;
  document.querySelectorAll('.top nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  if(page==='daily') renderIssue(id);
  if(page==='notes') renderLesson(id);
  if(page==='lab') {
    const warp=id==='warp';
    $('kvLab').hidden=warp; $('warpLab').hidden=!warp;
    $('kvTab').setAttribute('aria-current',warp?'false':'page');
    $('warpTab').setAttribute('aria-current',warp?'page':'false');
    warp?drawWarp():drawKV();
  }
  const target = page==='course' && /^[0-5]$/.test(id) ? $('episode'+id) : null;
  document.querySelectorAll('.episode').forEach(el=>el.classList.toggle('focus',el===target));
  if(target) target.scrollIntoView({block:'center'});
  else window.scrollTo(0,0);
}
// Keep deep links intact when keyboard users skip the navigation.
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  $('content').focus({preventScroll:true});
  $('content').scrollIntoView({block:'start'});
});
renderCourse();
route();
window.addEventListener('hashchange',route);
fetch('issues.json',{cache:'no-cache'}).then(r=>{
  if(!r.ok) throw new Error('No archive');
  return r.json();
}).then(data=>{
  if(!Array.isArray(data)||!data.length) throw new Error('Empty archive');
  dates=data.filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d));
  if(!dates.length) throw new Error('No valid dates');
  $('issueDate').innerHTML=dates.map((d,i)=>`<option value="${esc(d)}">${esc(d)}${i?'':' · Latest'}</option>`).join('');
  renderIssue(location.hash.split('/')[1]);
}).catch(()=>{
  $('issueDate').innerHTML='<option>Unavailable</option>';
  $('report').innerHTML='<p>The daily brief could not load. Refresh the page or check the <a href="issues.json">issue index</a>. The course, notes, and labs are still available.</p>';
});
