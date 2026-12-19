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
  ['I','Nov 10','16:34','How language models run inference','part1/Chapter2_Introduction%20to%20Inference','For two 128-token prompts of width 4,096, compare the hidden-state shapes before and after prefill. How many warps does a 48-thread block need?',['warp','hbm','tensor']],
  ['II','Nov 13','36:29','KV caching, continuous batching, RadixAttention, and speculative decoding','part2/Chapter1_mini-sglang-What-an-Inference-Engine-Looks-Like','Test physical paging and logical prefix matching separately. Compare time to first token with the interval between subsequent tokens.',['kv','paged','radix','batch','speculate']],
  ['III','Nov 18','20:57','Advanced inference techniques','part3/Chapter1_Attention-Backends','Estimate the ideal transfer time for 1 GiB of KV data over a 50 GB/s link. Compare the result with recomputing the prompt or restoring its cache locally.',['flash','pd','tier']],
  ['IV','Nov 19','12:07','Contributing to SGLang','part4/Chapter3_SGLang-PR-Workflow','Give reviewers a minimal example, a correctness test, and a performance comparison. Explain what changed and why.',['profile']]
];
const lessonMap = new Map([...gpuLessons,...inferenceLessons].map(l => [l.id,l]));
const groups = [
  ['Deployment and GPU basics',['serve','warp','hbm','tensor']],
  ['KV cache and attention',['kv','paged','radix','flash']],
  ['Scheduling and performance',['batch','pd','tier','speculate','profile']]
];
const order = groups.flatMap(g => g[1]);
const chapterLink = id => `<a href="#notes/${id}">${esc(lessonMap.get(id).title)}&nbsp;→</a>`;
const key = 'tz.cs.sglang.v1';
let done = [];
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved)) done = series.map((_,i)=>i).filter(i=>saved.includes(i));
} catch {}
function updateProgress() {
  $('progress').textContent = `${done.length} of ${series.length} episodes complete`;
}
function renderCourse() {
  updateProgress();
  $('episodes').innerHTML = series.map(([part,date,time,title,path,task,ids],i) => `
    <article class="episode" id="episode${i}">
      <div><span class="kicker">PART ${part}</span><div class="stamp">${date} · ${time}</div></div>
      <div><h2>${title}</h2><p>${task}</p>
        <div class="sources"><a href="${chapters}${path}.html">${i===3?'Mini-SGLang overview':i===4?'Attention backends':'Read chapter'} ↗</a>${practiceLink('cp-'+i,title)}${ids.map(chapterLink).join('')}</div>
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
  const links = groups.map(([g,ids]) => `<h2>${g}</h2>`+ids.map(k =>
    `<a href="#notes/${k}" ${k===id?'aria-current="page"':''}><span>${pad(order.indexOf(k)+1)}</span>${esc(lessonMap.get(k).title)}</a>`).join('')).join('');
  $('toc').innerHTML = `<div class="contents">${links}</div><label class="smallToc">Choose a lesson<select id="choose">${order.map((k,j)=>`<option value="${k}" ${k===id?'selected':''}>${pad(j+1)} · ${esc(lessonMap.get(k).title)}</option>`).join('')}</select></label>`;
  $('choose').onchange = e => { location.hash = 'notes/'+e.target.value; };
  $('chapter').innerHTML = `<div class="kicker">Note ${pad(i+1)} / ${order.length}</div>
    <h1>${esc(lesson.title)}</h1><p class="lead">${esc(lesson.subtitle)}</p>
    ${id==='kv'?'<div class="sources"><a class="button" href="kv-cache/">Work through 128 KiB per token →</a></div>':''}
    <p>${esc(lesson.concept)}</p>
    <div class="sources">${src(lesson.refs)}</div>
    <a class="practice button" href="#lab/note-${id}">Practice in Labs →</a>
    <div class="turn row"><a href="#notes/${order[i-1]||'guides'}">← ${i?'Previous note':'All notes'}</a>
      <a href="#notes/${order[i+1]||'guides'}">${i+1<order.length?'Next note':'All notes'} →</a></div>`;
}

const paths={
  engine:{page:'vllm',title:'vLLM Engine',version:'v0.35.0',intro:'Follow one request through the V1 source code, then investigate a slowdown that only shows up at the 99th percentile.'},
  ray:{page:'vllm',title:'Ray',version:'v2.61.0',intro:'Take the same model from one GPU worker to a distributed service. Follow the Anyscale talks alongside each case.'},
  advanced:{page:'course',title:'SGLang in production',version:'v1.0.0',intro:'Read four changes from the 1.0 release and check the assumptions behind each one.'}
};
const units=Object.entries(inferenceCourses).flatMap(([group,items])=>items.map((x,i)=>{
  const id=group+'-'+pad(i+1);
  return {...x,i,id,group,url:'#'+paths[group].page+'/'+id};
}));
const unitMap=new Map(units.map(x=>[x.id,x]));
const readingKey='tz.cs.reading.v1';
let read=new Set();
try {
  const saved=JSON.parse(localStorage.getItem(readingKey));
  if(Array.isArray(saved)) read=new Set(saved.filter(id=>unitMap.has(id)));
} catch {}
const trackItems=group=>units.filter(u=>u.group===group);
function trackList(group){
  const path=paths[group], list=trackItems(group);
  const count=list.filter(l=>read.has(l.id)).length;
  return `<section class="track" id="path-${group}">
    <div class="track-intro"><div class="kicker">${path.version}</div>
      <h2>${path.title}</h2><p>${path.intro}</p>
      <span class="counter">${count} of ${list.length} complete</span>
      <progress max="${list.length}" value="${count}" aria-label="${path.title} progress"></progress>
    </div>
    <div>${list.map(x=>`<div class="unit">
      <span class="stamp">${read.has(x.id)?'<span class="visually-hidden">Read</span>✓':pad(x.i+1)}</span>
      <div><h3><a href="${x.url}">${esc(x.title)}</a></h3><p>${esc(x.lead)}</p></div>
      ${practiceLink(x.id,x.title)}</div>`).join('')}</div>
  </section>`;
}
function renderPaths(){
  $('vllm').innerHTML=`<div class="heading">
    <div><div class="kicker">Inference systems · ${inferenceCourses.engine.length+inferenceCourses.ray.length} lessons</div><h1>vLLM &amp; Ray</h1></div>
    <nav class="jump" aria-label="Course tracks"><a href="#vllm/engine">vLLM Engine</a><a href="#vllm/ray">Ray</a></nav>
    </div>
    <div class="road">
      <div><h2>From a single token to a cluster</h2>
      <p>Trace the code behind a chat response. Then see how Ray routes requests across replicas. The Python exercises run on a CPU.</p>
      <div class="actions"><a class="button" href="${(units.find(x=>x.group!=='advanced'&&!read.has(x.id))||units[0]).url}">${units.every(x=>x.group==='advanced'||read.has(x.id))?'Review the course':units.some(x=>x.group!=='advanced'&&read.has(x.id))?'Continue reading':'Start the course'} →</a>
        <button type="button" id="notebook">Download notebook ↓</button>
      </div>
      </div>
      <figure class="flowchart">
        <svg viewBox="0 0 404 174" role="img" aria-label="Ray Serve routes requests to vLLM replicas. Each replica schedules work on its own GPUs.">
          <g fill="none" stroke="#8ab8df" stroke-width="1.4">
            <path d="M16 87H154V42H197M154 87V132H197M304 42H328M304 132H328"/>
            <rect x="15" y="63" width="111" height="48" rx="5" fill="#223f61"/>
            <rect x="197" y="18" width="107" height="48" rx="5" fill="#204675"/>
            <rect x="197" y="108" width="107" height="48" rx="5" fill="#204675"/>
          </g>
          <g font-family="monospace" fill="#fff" font-size="15" text-anchor="middle">
            <text x="71" y="92">Ray Serve</text><text x="250" y="47">vLLM</text><text x="250" y="137">vLLM</text>
          </g>
          <g fill="#79e1cb">
            <circle cx="154" cy="87" r="4"/><path d="M187 37l10 5-10 5zm0 90l10 5-10 5z"/>
            <rect x="328" y="18" width="26" height="22" rx="2"/><rect x="358" y="18" width="26" height="22" rx="2"/>
            <rect x="328" y="44" width="26" height="22" rx="2"/><rect x="358" y="44" width="26" height="22" rx="2"/>
            <rect x="328" y="108" width="26" height="22" rx="2"/><rect x="358" y="108" width="26" height="22" rx="2"/>
            <rect x="328" y="134" width="26" height="22" rx="2"/><rect x="358" y="134" width="26" height="22" rx="2"/>
          </g>
        </svg>
        <figcaption>Two replicas · Four GPUs each</figcaption>
      </figure>
    </div>${trackList('engine')}${trackList('ray')}`;
  $('notebook').onclick=downloadNotebook;
}
function renderUnit(el,x){
  const path=paths[x.group], list=trackItems(x.group);
  const prev=list[x.i-1], next=list[x.i+1];
  const back='#'+path.page+'/'+x.group;
  const readings=x.refs.filter(([,url])=>!url.startsWith('https://www.youtube.com/'));
  const films=x.refs.filter(([,url])=>url.startsWith('https://www.youtube.com/'));
  el.innerHTML=`<div class="lesson">
    <div class="row"><a class="back" href="${back}">← ${path.title}</a><span class="stamp">${x.i+1} / ${list.length}</span></div>
    <h1>${esc(x.title)}</h1><p class="lead">${esc(x.lead)}</p>
    <div class="trace"><div class="kicker">${path.title} · ${path.version}</div>${esc(x.trace)}</div>
    ${x.body.map(p=>`<p>${esc(p)}</p>`).join('')}
    <h2>Read the source</h2><div class="sources">${src(readings)}</div>
    ${films.length?`<h2>Anyscale</h2><div class="sources">${src(films)}</div>`:''}
    ${x.id==='advanced-01'?'<a class="back" href="#vllm/ray-04">Deploy SGLang with Ray Serve →</a>':''}
    <div class="step row">
      <a class="button practice" href="#lab/${x.id}">Practice · ${esc(x.tasktitle)} →</a>
      <label class="check"><input type="checkbox" id="unitDone" ${read.has(x.id)?'checked':''}>Lesson complete</label>
    </div><small id="readStatus" role="status">Progress stays in this browser.</small>
    <div class="row turn"><a href="${prev?.url||back}">← ${prev?'Previous lesson':'All lessons'}</a>
      <a href="${next?.url||(x.group==='engine'?'#vllm/ray':back)}">${next?'Next lesson':x.group==='engine'?'Continue to Ray':'All lessons'} →</a></div>
    </div>`;
  $('unitDone').onchange=e=>{
    if(e.target.checked) read.add(x.id);
    else read.delete(x.id);
    try {localStorage.setItem(readingKey,JSON.stringify([...read]));}
    catch {$('readStatus').textContent='Saved for this session only.';}
  };
}
// Build a portable notebook from the same public lessons. Optional server setup
// stays on the web so Run All needs only Python's standard library.
function downloadNotebook(){
  const cells=[];
  const markdown=(id,source)=>cells.push({id,cell_type:'markdown',metadata:{},source});
  const root='https://tianjingsteve123.github.io/computer-science/';
  markdown('start',`# vLLM & Ray\n\n[Tianjing Zhang](${root}#vllm) · vLLM V1 (0.35.0) · Ray 2.61.0\n\nRun these examples in a Python 3 kernel. They use the standard library and small illustrative inputs. Each example runs independently. Predict the result, run the cell and compare it with the explanation. For optional experiments with a server or a local Ray runtime, open the linked labs.`);
  for(const x of units.filter(u=>u.group==='engine'||u.group==='ray')){
    const links=x.refs.map(([name,url])=>`[${name}](${url})`).join(' · ');
    markdown(x.id,`## ${paths[x.group].title} ${pad(x.i+1)} · ${x.title}\n\n*${x.lead}*\n\n> ${x.trace}\n\n${x.body.join('\n\n')}\n\n${links}\n\n### ${x.tasktitle}\n\n${x.task}`);
    cells.push({id:x.id+'-code',cell_type:'code',execution_count:null,outputs:[],metadata:{},source:x.code});
    markdown(x.id+'-check',`**Check your result**\n\n${x.check}\n\n[Lesson](${root}${x.url}) · [Lab](${root}#lab/${x.id})`);
  }
  const notebook={nbformat:4,nbformat_minor:5,metadata:{
    kernelspec:{display_name:'Python 3',language:'python',name:'python3'}
  },cells};
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(notebook,null,2)],{type:'application/x-ipynb+json'}));
  link.download='vllm-and-ray.ipynb';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
// Each dated URL points to the same project and story even when tomorrow's issue lands.
const archive = new Map();
const firstDeveloperIssue = '2026-12-17';
const projects = ['vLLM','SGLang','Strata','Hugging Face','InferenceX'];
const projectKey = name => name === 'InferenceMAX' ? 'InferenceX' : name;
const projectSlug = name => name.toLowerCase().replaceAll(' ', '-');
let dates = [];
let issueError = false;
const slug = value => value.toLowerCase().replace(/[^a-z0-9-]/g, '');
const dateLabel = day => new Date(day+'T12:00Z').toLocaleDateString('en-US',{
  timeZone:'UTC', month:'short', day:'numeric', year:'numeric'
});
const issueReady = fetch('issues.json',{cache:'no-cache'}).then(async r=>{
  if (!r.ok) throw new Error();
  dates = (await r.json()).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)));
  const briefs=dates.filter(day=>day>=firstDeveloperIssue);
  if (!briefs.length) throw new Error();
  $('issueDate').innerHTML=briefs.map(d=>`<option value="${d}">${dateLabel(d)}</option>`).join('');
  $('issueDate').disabled=false;
}).catch(()=>{
  issueError=true;
  $('issueDate').innerHTML='<option>Unavailable</option>';
});
// One input for both the reader and search. Older feeds may include an
// unrelated front page and tuck the original developer lead into communityBrief.
function developerBrief(issue) {
  if(issue.date<firstDeveloperIssue && Array.isArray(issue.events)) return issue;
  if(!Array.isArray(issue.communities)) throw new Error('No developer brief');
  const groups=projects.flatMap(project=>{
    const group=issue.communities.find(g=>projectKey(g.project)===project);
    return Array.isArray(group?.articles) ? [{project,note:group.note,articles:group.articles}] : [];
  });
  if(!groups.length) throw new Error('No supported project');
  const mixed=issue.communities.length!==groups.length || issue.events || issue.lessonArticles;
  const meta=mixed ? issue.communityBrief : issue;
  return {date:issue.date,lead:meta?.lead || '',cutoff:meta?.cutoff,communities:groups};
}
function readIssue(day) {
  if(!archive.has(day)){
    const promise=fetch('daily/'+day+'.json',{cache:'no-cache'}).then(async response=>{
      if(!response.ok) throw new Error();
      const issue=await response.json();
      if(issue.date!==day) throw new Error();
      return developerBrief(issue);
    }).catch(error=>{archive.delete(day);throw error;});
    archive.set(day,promise);
  }
  return archive.get(day);
}

function comparison(chart) {
  if(!chart?.rows?.length) return '';
  const max=Math.max(...chart.rows.map(r=>r[1]));
  if(!(max>0) || chart.rows.some(r=>!Number.isFinite(r[1]) || r[1]<0)) return '';
  return `<figure class="comparison"><figcaption>${esc(chart.label)}</figcaption>
    ${chart.rows.map(([label,n])=>`<div><span>${esc(label)}</span>
      <svg viewBox="0 0 120 7" preserveAspectRatio="none" aria-hidden="true">
        <rect width="120" height="7" fill="#3b5276"/><rect width="${120*n/max}" height="7" fill="currentColor"/>
      </svg><b>${num(n,3)} ${esc(chart.unit)}</b></div>`).join('')}
    </figure>`;
}
// Style only explicit flags and trace field names. Never insert author HTML.
function reportText(value) {
  return esc(value).replace(/--[a-z]+(?:-[a-z]+)+|\b[a-z]+(?:_[a-z]+)+\b/g,'<code>$&</code>');
}
function news(day, item) {
  const id=slug(item.id);
  const stamp=item.sourceDate ? `<time datetime="${esc(item.sourceDate)}">${dateLabel(item.sourceDate).split(',')[0]}</time>` : '';
  return `<article id="story-${id}" class="event">
    <div class="byline"><span>${esc(item.status)}</span>${stamp}
      <a href="#daily/${day}/${id}" rel="bookmark" aria-label="Permanent link to ${esc(item.title)}"><svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/></svg></a></div>
    <h3>${esc(item.title)}</h3>
    <p>${reportText(item.body)}</p>
    ${comparison(item.chart)}
    <p class="interpretation">${reportText(item.implication)}</p>
    <div class="sources">${src(item.refs)}</div>
  </article>`;
}
function dailyHTML(data) {
  const day=data.date;
  const lead=data.lead ? `<p class="lead">${esc(data.lead)}</p>` : '';
  if(!data.communities){
    // Only an explicit, pre-brief bookmark can open an old industry issue.
    return lead+`<div class="legacy">${data.events.map(e=>`<article class="event">
      <div class="meta">${esc(e.company)} · ${esc(e.date)}</div><h2>${esc(e.title)}</h2>
      <p>${esc(e.fact)}</p><p>${esc(e.impact)}</p><div class="sources">${src(e.refs)}</div></article>`).join('')}</div>`;
  }
  const groups=data.communities.filter(g=>g.articles.length);
  if(!groups.length) return lead;
  const total=groups.reduce((n,g)=>n+g.articles.length,0);
  const cutoff=data.cutoff ? `<span>As of ${esc(data.cutoff.slice(11))} UTC+8</span>` : '';
  return lead+`<div class="brief-grid">
    <nav class="projects" aria-label="Projects in this issue">
      <div class="brief-count"><b>${total} ${total===1?'report':'reports'}</b>${cutoff}</div>
      ${groups.map(({project,articles})=>`<a href="#daily/${day}/${projectSlug(project)}">
        ${esc(project)} <span>${pad(articles.length)}<span class="visually-hidden"> ${articles.length===1?'report':'reports'}</span></span></a>`).join('')}
    </nav>
    <div class="columns">${groups.map(({project,note,articles})=>{
      const id=projectSlug(project);
      const alias=project==='InferenceX' ? '<small>formerly InferenceMAX</small>' : '';
      const families=articles.filter(a=>a.family);
      const paired=articles.length>3;
      const stories=articles.map(a=>news(day,a));
      return `<section class="project" aria-labelledby="heading-${id}" id="story-${id}">
        <h2 id="heading-${id}">${esc(project)}${alias}</h2>
        ${note?`<p class="project-note">${esc(note)}</p>`:''}
        ${families.length>1?`<nav class="model-index" aria-label="Model families">
          ${families.map(a=>`<a href="#daily/${day}/${slug(a.id)}">${esc(a.family)}</a>`).join('')}
        </nav>`:''}
        <div class="stories${paired?' paired':''}">
          ${paired||stories.length===1 ? stories.join('') :
            `${stories[0]}<div class="related">${stories.slice(1).join('')}</div>`}
        </div></section>`;
    }).join('')}</div></div>`;
}
$('issueDate').addEventListener('change',e=>{location.hash='daily/'+e.target.value;});
async function renderIssue(day,story,ticket) {
  await issueReady;
  if(ticket!==routeNumber) return;
  try {
    if(issueError) throw new Error();
    if(day && !dates.includes(day)){
      delete $('report').dataset.day;
      $('issueDate').selectedIndex=-1;
      $('report').innerHTML='<p>This issue is unavailable. <a href="#daily">Read the latest issue →</a></p>';
      return;
    }
    day=day || dates[0];
    $('issueDate').value=day;
    if($('report').dataset.day!==day){
      $('report').textContent='Loading the brief…';
      delete $('report').dataset.day;
      const data=await readIssue(day);
      if(ticket!==routeNumber) return;
      $('dailyLabel').textContent=data.communities?'Training & inference':'Industry archive · '+dateLabel(day);
      $('issueTitle').textContent=data.communities?'Inference Daily':'AI Infrastructure Daily';
      $('report').innerHTML=dailyHTML(data);
      $('report').dataset.day=day;
      indexIssue(data);
    }
    document.title=$('issueTitle').textContent+' · '+dateLabel(day)+' | Tianjing Zhang';
    const target=story ? $('story-'+(story==='inferencemax'?'inferencex':story)) : null;
    const section=target?.closest('.project');
    for(const a of $('report').querySelectorAll('.projects a')){
      if(section && a.hash.endsWith('/'+section.id.slice(6))) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
    if(target) goTo(target);
  } catch {
    if(ticket!==routeNumber) return;
    $('report').innerHTML='<p>This issue could not load. <button type="button" id="retryIssue">Retry</button></p>';
    $('retryIssue').onclick=()=>location.reload();
  }
}
const parts=[
  ['Understanding the GPU','Trace the work of a warp and follow a tile through memory.'],
  ['TIRx','Describe a layout and map coordinates to physical storage.'],
  ['GEMM','Build a tiled kernel, overlap loads and compute, then split the work across warps.'],
  ['FlashAttention 4','Combine two matrix products with an online softmax.']
];
const mlc='https://mlc.ai/modern-gpu-programming-for-mlsys/';
const slides='https://mlsyscourse.org/slides/';
const faCode='https://github.com/mlc-ai/TIRx-kernels/blob/main/tirx_kernels/ported/flashattention/flash_attention4_tileop.py';
const chapterId=i=>'gpu-'+pad(i+1);
function practiceLink(id, name) {
  return `<a class="practice" href="#lab/${id}" aria-label="Practice ${esc(name)}">Practice →</a>`;
}
function renderLibrary(){
  $('syllabus').innerHTML=parts.map(([part,summary],i)=>`
    <section class="part">
      <div><div class="kicker">Part ${i+1}</div><h3>${part}</h3><p>${summary}</p></div>
      <div>${gpuChapters.map((ch,j)=>ch.part===i+1?`
        <div class="chapter-link" id="unit-${chapterId(j)}">
          <span>${pad(j+1)}</span><a href="${esc(ch.url)}">${esc(ch.title)} ↗</a>
          ${practiceLink(chapterId(j),ch.title)}
        </div>`:'').join('')}</div>
    </section>`).join('')+`
    <div class="reading-links">
      <h3>Kernel references</h3>
      <div class="sources">${src([['TIRx reference',mlc+'tirx_guide/language_reference/index.html'],
        ['Profiling',mlc+'appendix/benchmarking_gpu_kernels.html'],['Compiler internals',mlc+'tirx_guide/arch/index.html'],
        ['Warp debugging',mlc+'appendix/debugging_warp_specialized.html'],['FlashAttention code',faCode]])}</div>
      <h3>CMU lectures</h3>
      <div class="sources">${src([['Data layout',slides+'data_layout/'],['Modern GEMM',slides+'modern-gpu-gemm/'],
        ['Blackwell and TIRx',slides+'tirx-gemm/'],['Course schedule','https://mlsyscourse.org/schedule']])}</div>
    </div>`;
  $('shelf').innerHTML=books.map((b,i)=>`<article class="book" id="unit-book-${b.id}">
    <div class="book-index"><span>${pad(i+1)}</span>${esc(b.subject)}</div>
    <div><h3><a href="${esc(b.original)}">${esc(b.title)} ↗</a></h3>
    <p class="meta">${esc(b.author)}</p><p>${esc(b.intro)}</p>
    <div class="sources">${src(b.refs)}</div></div>
    ${practiceLink('book-'+b.id,b.title)}</article>`).join('');
  $('noteIndex').innerHTML=groups.map(([title,ids])=>`<section>
    <h3>${title}</h3>${ids.map(id=>`<div class="chapter-link">
      <span>${pad(order.indexOf(id)+1)}</span>${chapterLink(id)}
      ${practiceLink('note-'+id,lessonMap.get(id).title)}</div>`).join('')}</section>`).join('');
}

const tracks={engine:'vLLM Engine',ray:'Ray',sglang:'SGLang',advanced:'SGLang 1.0',systems:'Systems notes',mlc:'MLC GPU',books:'Books',daily:'Daily practice'};
const examples = [
  ...units.map(x=>({id:x.id,track:x.group,extra:x.extra,title:x.tasktitle,task:x.task,check:x.check,code:x.code,
    refs:x.refs.filter(([,url])=>!url.startsWith('https://www.youtube.com/')),
    source:paths[x.group].title+' · '+x.title, origin:x.url,tool:['engine-03','engine-04','advanced-03'].includes(x.id)?'kv':null})),
  ...series.map(([part,date,time,title,path,task,ids],i)=>({
    id:'cp-'+i,track:'sglang',title,task,check:courseChecks[i],
    origin:'#course/'+i,source:'SGLang course · '+part,
    refs:[['Read chapter',chapters+path+'.html']],notes:ids
  })),
  ...order.map(id=>{
    const l=lessonMap.get(id);
    return {id:'note-'+id,track:'systems',title:l.title,task:l.procedure,
      check:l.check,code:l.code,origin:'#notes/'+id,source:'Read the note',refs:l.refs,
      tool:['warp','hbm'].includes(id)?'warp':['kv','paged','pd','radix'].includes(id)?'kv':null};
  }),
  ...gpuChapters.map((ch,i)=>({...ch,id:chapterId(i),track:'mlc',origin:'#notes/'+chapterId(i),
    source:'Computer Systems · Chapter '+pad(i+1),refs:[['MLC chapter',ch.url]],
    tool:i===0?'warp':null})),
  ...books.map(b=>({id:'book-'+b.id,track:'books',title:b.tasktitle,context:b.title,code:b.code,
    task:b.task,check:b.check,refs:b.refs,origin:'#notes/book-'+b.id,source:'Book and reading guide'})),
  ...dailyExercises.map(d=>({id:'daily-'+d.date,track:'daily',context:d.body,title:d.title,task:d.task,
    check:d.id==='kv'?'Four times as many KV heads take four times as much memory and four times as long to transfer at a fixed bandwidth.':lessonMap.get(d.id).check,code:lessonMap.get(d.id).code,
    refs:d.refs,notes:[d.id],source:'Brief · '+dateLabel(d.date),origin:'#daily/'+d.date,
    tool:d.id==='kv'?'kv':'warp'}))
];
const exerciseMap=new Map(examples.map(x=>[x.id,x]));
const progressKey='tz.cs.labs.v1';
let labDone=new Set();
try {
  const saved=JSON.parse(localStorage.getItem(progressKey));
  if(Array.isArray(saved)) labDone=new Set(saved.filter(id=>exerciseMap.has(id)));
} catch {}
function labIndex(track){
  const list=examples.filter(x=>!track || x.track===track);
  const links=[['','All'],...Object.entries(tracks)];
  $('labIndex').innerHTML=`<div class="heading"><h1>Labs</h1>
    <span class="counter">${labDone.size} of ${examples.length} exercises complete</span></div>
    ${track?'':`<div class="tools">
      <a href="#lab/kv"><span>KV cache calculator →</span>Estimate GPU memory, prefix savings and transfer time.</a>
      <a href="#lab/warp"><span>Warp access simulator →</span>Trace 32 lanes through memory as you vary stride and alignment.</a>
    </div>`}
    <nav class="jump filters" aria-label="Filter exercises">${links.map(([id,label])=>
      `<a href="#lab${id?'/'+id:''}" ${id===track?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
    ${Object.keys(tracks).filter(k=>!track||k===track).map(k=>`<section class="exercise-group"><h2>${tracks[k]}</h2>
      <div>${list.filter(x=>x.track===k).map((x,i)=>`<a class="exercise-row" href="#lab/${x.id}">
        <span>${k==='daily'?x.id.slice(-5):pad(i+1)}</span>${esc(x.title)}
        ${labDone.has(x.id)?'<b aria-label="Completed">✓</b>':'<span aria-hidden="true">→</span>'}</a>`).join('')}</div>
    </section>`).join('')}`;
}
function renderExercise(x){
  const siblings=examples.filter(y=>y.track===x.track);
  const i=siblings.indexOf(x);
  const previous=siblings[i-1], next=siblings[i+1];
  const tool=x.tool?`<a href="#lab/${x.tool}">${x.tool==='warp'?'Warp access simulator':'KV cache calculator'} →</a>`:'';
  $('exercise').innerHTML=`
    <div class="row"><a class="back" href="#lab/${x.track}">← Labs · ${tracks[x.track]}</a>
      <span class="stamp">${i+1} / ${siblings.length}</span></div>
    <h1>${esc(x.title)}</h1>
    <div class="sources"><a href="${x.origin}">${esc(x.source)} →</a>${tool}${(x.notes||[]).map(chapterLink).join('')}</div>
    ${x.context?`<p class="context">${esc(x.context)}</p>`:''}
    <h2>${x.track==='mlc'?'Self-check · no GPU needed':'Try it yourself'}</h2>
    <p>${esc(x.task)}</p>
    ${x.code?`<div class="code"><div class="row"><span>${paths[x.track]?'Python 3 · CPU only':'Run locally'}</span><button id="copyCode" aria-label="Copy code for the exercise">Copy code</button></div>
      <pre tabindex="0" aria-label="Example code"><code id="sample">${esc(x.code)}</code></pre></div>`:''}
    <button type="button" id="answer" aria-expanded="false" aria-controls="check">Show answer</button>
    <div id="check" hidden><p>${esc(x.check)}</p></div>
    ${x.extra?`<section class="extension">
      <h2>${esc(x.extra.title)}</h2><p>${esc(x.extra.text)}</p>
      <div class="code"><div class="row"><span>${esc(x.extra.label)}</span><button id="copyExtra" aria-label="Copy code for the optional example">Copy code</button></div>
        <pre tabindex="0" aria-label="Optional example"><code id="extraCode">${esc(x.extra.code)}</code></pre></div>
      <p>${esc(x.extra.result)}</p>
    </section>`:''}
    ${x.problems?`<section class="problems"><h2>MLC exercises</h2>
      <ol>${x.problems.map(p=>`<li>${esc(p)}</li>`).join('')}</ol>
      <a href="${x.exercise}">Open all ${x.problems.length} original questions ↗</a></section>`:''}
    <div class="sources">${src(x.refs)}</div>
    <label class="check"><input id="complete" type="checkbox" ${labDone.has(x.id)?'checked':''}>Exercise complete</label>
    <small id="storage" role="status">Progress stays in this browser.</small>
    <div class="row turn">
      ${previous?`<a href="#lab/${previous.id}">← Previous exercise</a>`:'<a href="#lab">← All labs</a>'}
      ${next?`<a href="#lab/${next.id}">Next exercise →</a>`:'<a href="#lab">All labs →</a>'}
    </div>`;
  $('answer').onclick=()=>{
    const show=$('check').hidden;
    $('check').hidden=!show;
    $('answer').setAttribute('aria-expanded',String(show));
    $('answer').textContent=show?'Hide answer':'Show answer';
  };
  $('complete').onchange=e=>{
    if(e.target.checked) labDone.add(x.id);
    else labDone.delete(x.id);
    try {localStorage.setItem(progressKey,JSON.stringify([...labDone]));}
    catch {$('storage').textContent='Saved for this session only.';}
  };
  function enableCopy(button,sample){
    $(button).onclick=async e=>{
      const b=e.currentTarget;
      const el=$(sample);b.removeAttribute('aria-label');
      try {await navigator.clipboard.writeText(el.textContent);b.textContent='Copied';}
      catch {
        const r=document.createRange();r.selectNodeContents(el);
        const s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected. Copy manually.';
      }
    };
  }
  if(x.code) enableCopy('copyCode','sample');
  if(x.extra) enableCopy('copyExtra','extraCode');
}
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
// Keep route fragments stable so saved notes, labs and dated briefs can be shared.
let routeNumber=0;
function goTo(el){
  if(!el) return;
  el.setAttribute('tabindex','-1');
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'start'});
}
function startPage(){
  $('content').focus({preventScroll:true});
  window.scrollTo(0,0);
}
const pages={daily:'Inference Daily',course:'SGLang',vllm:'vLLM & Ray',notes:'Computer Systems',lab:'Labs'};
function route(){
  const ticket=++routeNumber;
  let [page,id='',story]=location.hash.slice(1).split('/');
  if(!Object.hasOwn(pages,page)) page='daily';
  for(const k of Object.keys(pages)) $(k).hidden=k!==page;
  document.querySelectorAll('.top nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  const unit=unitMap.get(id);
  let target=null,title=pages[page];
  $('exercise').replaceChildren();
  $('sgDetail').replaceChildren();
  $('vllm').replaceChildren();
  if(page==='daily'){
    $('report').setAttribute('aria-busy','true');
    renderIssue(id,story,ticket).finally(()=>{
      if(ticket===routeNumber) $('report').setAttribute('aria-busy','false');
    });
  }
  if(page==='vllm'){
    if(unit&&paths[unit.group].page===page){
      renderUnit($('vllm'),unit);
      title=unit.title;
    } else {
      renderPaths();
      if(['ray','engine'].includes(id)) target=$('path-'+id);
    }
  }
  if(page==='course'){
    const lesson=unit?.group==='advanced';
    $('sglang').hidden=lesson;
    $('sgDetail').hidden=!lesson;
    if(lesson){
      renderUnit($('sgDetail'),unit);
      title=unit.title;
    }else{
      $('advanced').innerHTML=trackList('advanced');
      target=id==='advanced'?$('path-advanced'):/^[0-5]$/.test(id)?$('episode'+id):null;
      document.querySelectorAll('.episode').forEach(el=>el.classList.toggle('focus',el===target));
    }
  }
  if(page==='notes'){
    const note=lessonMap.get(id);
    $('library').hidden=!!note;
    $('reader').hidden=!note;
    if(note){renderLesson(id);title=note.title;}
    else target=['books','gpu','guides'].includes(id)?$(id):$('unit-'+id);
  }
  if(page==='lab'){
    const calc=['kv','warp'].includes(id), exercise=exerciseMap.get(id);
    $('labIndex').hidden=calc||!!exercise;
    $('exercise').hidden=!exercise;
    $('calculators').hidden=!calc;
    if(calc){
      const warp=id==='warp';
      $('kvLab').hidden=warp; $('warpLab').hidden=!warp;
      $('kvTab').setAttribute('aria-current',warp?'false':'page');
      $('warpTab').setAttribute('aria-current',warp?'page':'false');
      warp?drawWarp():drawKV();
      title=warp?'Warp access simulator':'KV cache calculator';
    }else if(exercise){renderExercise(exercise);title=exercise.title;}
    else labIndex(Object.hasOwn(tracks,id)?id:'');
  }
  document.title=title+' | Tianjing Zhang';
  if(target) goTo(target);
  else startPage();
}
const dialog=$('search'),query=$('query');
const catalog=[];
let reports=[];
function entry(label,title,url,terms=''){
  catalog.push({label,title,url,text:[title,label,terms].join(' ').toLowerCase()});
}
entry('Systems tutorial','Why one token takes 128 KiB of KV cache','kv-cache/','128 KiB 4096 32768 32K 24 GiB 48 requests KV heads head dimension GQA BF16 FP8 query key value attention QKV bandwidth');
entry('Labs','KV cache calculator','#lab/kv','prefill memory transfer');
entry('Labs','Warp access simulator','#lab/warp','memory stride sectors');
entry('Computer Systems','Modern GPU Programming for ML Systems','#notes/gpu','mlc');
entry('Courses','Ray on vLLM','#vllm/ray','Anyscale');
entry('Courses','Building SGLang from Scratch','#course');
for(const u of units) entry(paths[u.group].title,u.title,u.url,[u.lead,...u.body,u.trace,...u.refs.map(r=>r[0])].join(' '));
series.forEach((s,i)=>entry('SGLang',s[3],'#course/'+i,s[5]));
for(const n of lessonMap.values()) entry('Systems note',n.title,'#notes/'+n.id,n.concept);
gpuChapters.forEach((c,i)=>entry('MLC',c.title,'#notes/'+chapterId(i),parts[c.part-1][0]));
for(const b of books) entry('Book',b.title,'#notes/book-'+b.id,b.author+' '+b.subject);
for(const x of examples) entry('Lab · '+tracks[x.track],x.title,'#lab/'+x.id,[x.task,x.context,...(x.problems||[])].join(' '));
function match(){
  const terms=query.value.trim().toLowerCase().replace(/(\d),(?=\d)/g,'$1').split(/\s+/);
  const inBrief=!$('daily').hidden && reports.length;
  const entries=inBrief ? [...reports,...catalog] : [...catalog,...reports];
  const list=entries.filter(c=>terms.every(t=>c.text.includes(t)));
  const rank=c=>terms.filter(t=>c.title.toLowerCase().includes(t)).length;
  if(terms[0]) list.sort((a,b)=>rank(b)-rank(a));
  dialog.querySelector('[role=status]').textContent=terms[0]?list.length+' result'+(list.length===1?'':'s'):'Quick links';
  $('matches').scrollTop=0;
  $('matches').innerHTML=list.slice(0,terms[0]?list.length:5).map(c=>
    `<a href="${esc(c.url)}"><small>${esc(c.label)}</small>${esc(c.title)}</a>`).join('');
}
let indexedDay;
function indexIssue(issue){
  if(indexedDay===issue.date) return;
  indexedDay=issue.date;
  reports=[];
  for(const g of issue.communities || []){
    const name=g.project==='InferenceX'?'InferenceX InferenceMAX':g.project;
    for(const a of g.articles){
      const chart=a.chart;
      const terms=[name,projectSlug(g.project),a.family,a.title,a.status,a.body,a.implication,a.sourceDate,
        chart?.label,chart?.unit,...(chart?.rows.flat() || []),...a.refs.map(([label])=>label)];
      reports.push({label:g.project+' · '+dateLabel(issue.date),title:a.title,
        url:'#daily/'+issue.date+'/'+slug(a.id),
        text:terms.join(' ').toLowerCase().replace(/(\d),(?=\d)/g,'$1')});
    }
  }
  if(dialog.open) match();
}
function fitSearch() {
  const v=window.visualViewport;
  if(!v || v.scale!==1) return;
  dialog.style.setProperty('--available',v.height+'px');
  dialog.style.setProperty('--pan',v.offsetTop+'px');
}
if(dialog.showModal){
  dialog.addEventListener('close',()=>{
    window.visualViewport?.removeEventListener('resize',fitSearch);
    window.visualViewport?.removeEventListener('scroll',fitSearch);
  });
  $('find').hidden=false;
  $('find').onclick=async()=>{
    fitSearch();
    window.visualViewport?.addEventListener('resize',fitSearch);
    window.visualViewport?.addEventListener('scroll',fitSearch);
    $('find').focus({preventScroll:true});
    query.value=''; match(); dialog.showModal(); query.focus();
    await issueReady;
    if(!issueError && !indexedDay) readIssue(dates[0]).then(data=>{
      if(!indexedDay) indexIssue(data);
    }).catch(()=>{});
  };
  dialog.querySelector('button').onclick=()=>dialog.close();
  query.oninput=match;
  query.onkeydown=e=>{
    const first=$('matches').querySelector('a');
    if(e.key==='Escape'&&!e.isComposing){e.preventDefault();dialog.close();return;}
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();first?.click();}
    if(e.key==='ArrowDown' && first && !e.isComposing){e.preventDefault();first.focus();}
  };
  $('matches').onkeydown=e=>{
    if(e.isComposing || !e.target.matches('a') || e.altKey || e.metaKey || e.ctrlKey) return;
    if(e.key==='ArrowDown'){e.preventDefault();e.target.nextElementSibling?.focus();}
    if(e.key==='ArrowUp'){e.preventDefault();(e.target.previousElementSibling || query).focus();}
  };
  dialog.onclick=e=>{
    if(e.target.closest('a')&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey) dialog.close();
    if(e.target===dialog){
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
    }
  };
}
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#"]');
  if(!link||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey) return;
  if(link.hash==='#content'){e.preventDefault();startPage();}
  else if(link.hash===location.hash){e.preventDefault();route();}
});
renderCourse();
renderLibrary();
route();
window.addEventListener('hashchange',()=>{if(dialog.open) dialog.close();route();});
