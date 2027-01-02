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
  ['0.1','Nov 2','03:08','Ethics in open source','part0/Part0-Coding-Ethics-and-Open-Source-Spirit','A benchmark result needs its source and software version. Spell out what the test measured and where the comparison stops.',['profile']],
  ['0.2','Nov 6','06:25','Deploy your first SGLang server','part0/Part0-Deploy-Your-First-SGLang-Server','A single request to localhost checks that the server responds. A repeatable benchmark measures how it handles a workload.',['serve']],
  ['I','Nov 10','16:34','How language models run inference','part1/Chapter2_Introduction%20to%20Inference','For two 128-token prompts of width 4,096, compare the hidden-state shapes before and after prefill. How many warps does a 48-thread block need?',['warp','hbm','tensor']],
  ['II','Nov 13','36:29','KV caching, continuous batching, RadixAttention, and speculative decoding','part2/Chapter1_mini-sglang-What-an-Inference-Engine-Looks-Like','Two requests can share a prefix even when their pages sit far apart. Test prefix matching and page placement separately, then compare the first-token wait with the gaps between later tokens.',['kv','paged','radix','batch','speculate']],
  ['III','Nov 18','20:57','Advanced inference techniques','part3/Chapter1_Attention-Backends','Would it be faster to recompute a prompt or restore its cache locally? Compare both with the ideal time to transfer 1 GiB of KV data over a 50 GB/s link.',['flash','pd','tier']],
  ['IV','Nov 19','12:07','Contributing to SGLang','part4/Chapter3_SGLang-PR-Workflow','Show reviewers what changed and why. A minimal example lets them reproduce it, a test checks correctness and a benchmark compares performance.',['profile']]
];
const lessonMap = new Map([...gpuLessons,...inferenceLessons].map(l => [l.id,l]));
const groups = [
  ['GPU execution',['warp','hbm','tensor','flash','profile']],
  ['KV memory',['kv','paged','radix','tier']],
  ['Inference',['serve','batch','pd','speculate']]
];
const order = groups.flatMap(g => g[1]);
const chapterLink = id => `<a href="#notes/${id}">${esc(lessonMap.get(id).title)}&nbsp;→</a>`;
const key = 'tz.cs.sglang.v1';
let done = [];
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved)) done = series.map((_,i)=>i).filter(i=>saved.includes(i));
} catch {}
function renderLesson(id) {
  if(!lessonMap.has(id)) id = order[0];
  const lesson = lessonMap.get(id), i = order.indexOf(id);
  const current=studyPaths.systems.find(step=>step.ids.includes('note-'+id));
  $('toc').innerHTML=`<div class="contents"><h2>${groups[current.index][0]}</h2>
    ${groups[current.index][1].map(k=>`<a href="#notes/${k}" ${k===id?'aria-current="page"':''}>${esc(lessonMap.get(k).title)}</a>`).join('')}
    </div><label class="smallToc">Choose a note<select id="choose">${groups.map(([name,ids])=>
      `<optgroup label="${name}">${ids.map(k=>`<option value="${k}" ${k===id?'selected':''}>${esc(lessonMap.get(k).title)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
  $('choose').onchange = e => { location.hash = 'notes/'+e.target.value; };
  $('notePath').innerHTML=studyNav('systems','#notes/guides',current);
  $('chapter').innerHTML = `
    <h1>${esc(lesson.title)}</h1><p class="lead">${esc(lesson.subtitle)}</p>
    ${id==='kv'?'<div class="sources"><a class="button" href="kv-cache/">Work through 128 KiB per token →</a></div>':''}
    <p class="reasoning">${esc(lesson.concept)}</p>
    ${id==='profile'?'<div class="sources"><a href="#notes/map/3-0">Read a real Nsight timeline →</a><a href="#notes/map/3-1">Inspect STREAM results →</a></div>':''}
    <div class="sources">${src(lesson.refs)}</div>
    <a class="practice button" href="#lab/note-${id}">Practice in Labs →</a>
    <div class="turn row"><a href="#notes/${order[i-1]||'guides'}">← ${i?'Previous note':'All notes'}</a>
      <a href="#notes/${order[i+1]||'guides'}">${i+1<order.length?'Next note':'All notes'} →</a></div>`;
  $('reader').querySelector('.back').href=locationOfStage('notes',id);
  $('reader').querySelector('.back').textContent='← Computer Systems';
  lessonExperiment($('chapter').querySelector('.lead'),id);
  if(id==='tensor') stopWorkflow=window.mountB300($('chapter'));
}

const paths={
  engine:{page:'vllm',title:'vLLM Engine',version:'v0.35.0',intro:'In the Python notebook, two slow requests are enough to push up p99 latency. Trace them through vLLM V1 and run the examples on a CPU.'},
  ray:{page:'vllm',title:'Ray',version:'v2.61.0',intro:'A single GPU worker is enough to start. As the service spreads across machines, the examples cover where to put replicas and what happens if a worker fails. Each lesson links to the relevant Anyscale talks.'},
  advanced:{page:'course',title:'SGLang in production',version:'v1.0.0',intro:'Start with the launch flags that changed in SGLang 1.0. The next examples cover tokenization, KV memory and speculative decoding.'}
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
// These groups follow the course order. Each branch opens one lesson or episode.
const workflows={
  engine:[
    ['Schedule','MessageSquare',['Chat request','Continuous batching']],
    ['Cache','Layers',['PagedAttention','Prefix caching']],
    ['Execute','Cpu',['Model runner','CUDA graph replay','GPU parallelism']],
    ['Evaluate','Activity',['Draft verification','Goodput','Tail latency']]
  ],
  ray:[
    ['Prepare','Rows3',['Backpressure','Data recovery']],
    ['Place','Network',['GPU placement']],
    ['Serve','Waypoints',['Engine selection','Warm replicas']],
    ['Operate','Activity',['Autoscaling','Training recovery']]
  ],
  sglang:[
    ['Set up','Monitor',['Reporting results','Local server']],
    ['Infer','Cpu',['Model inference']],
    ['Optimize','GitBranch',['RadixAttention','KV transfer']],
    ['Contribute','Combine',['Pull requests']]
  ],
  advanced:[
    ['Launch','Monitor',['Upgrade to 1.0']],
    ['Tokenize','Rows3',['First token']],
    ['Cache','Layers',['Layer budgets']],
    ['Verify','GitBranch',['Draft boundaries']]
  ]
};
let stopWorkflow=()=>{};
const episodes=series.map(([part,date,time,title,chapter,lead,notes],i)=>({
  id:'episode-'+i,group:'sglang',i,title,lead,part,date,time,chapter,notes
}));
const trackItems=group=>group==='sglang'?episodes:units.filter(u=>u.group===group);
const courseNames={engine:'vLLM Engine',ray:'Ray',sglang:'Foundations',advanced:'Production'};
const mapURL=x=>x.group==='sglang'?'#course/'+x.i:'#'+paths[x.group].page+'/'+x.group+'/'+x.id;
const completed=x=>x.group==='sglang'?done.includes(x.i):read.has(x.id);
function stages(group){
  const items=trackItems(group);
  let cursor=0;
  return workflows[group].map(([name,icon,labels])=>({name,icon,topics:labels.map(label=>({label,item:items[cursor++]}))}));
}
function stageTrail(x){
  return `<nav class="wf-trail" aria-label="Course workflow">${stages(x.group).map(s=>{
    const here=s.topics.some(t=>t.item.id===x.id);
    return `<a href="${mapURL(here?x:s.topics[0].item)}" ${here?'aria-current="step"':''}>${icon(s.icon)}${s.name}</a>`;
  }).join('')}</nav>`;
}
function diagram(id){
  return `<figure class="cf inline-figure" data-diagram="${id}" aria-busy="true"><div class="cf-canvas ex-chart"></div></figure>`;
}
// Only the current course downloads illustration data. Other pages make no figure requests.
const sgFigures=()=>import('./figures/sglang.js?v=03ffc6a3eb4f');
const figureFiles={
  engine:()=>import('./figures/engine.js?v=b3918c51d44e'),
  ray:()=>import('./figures/ray.js?v=5ed81dbf7472'),
  advanced:sgFigures,
  episode:sgFigures
};
function walkButtons(e,buttons,index){
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const n=buttons.length;
  const j=e.key==='Home'?0:e.key==='End'?n-1:(index+(e.key==='ArrowLeft'?-1:1)+n)%n;
  buttons[j].click();
  buttons[j].focus();
}
async function loadDiagram(root){
  const fig=root.querySelector('[data-diagram]');
  if(!fig) return;
  fig.setAttribute('aria-busy','true');
  const id=fig.dataset.diagram;
  try{
    const model=(await figureFiles[id.split('-')[0]]()).default[id];
    if(!fig.isConnected) return;
    const measured=id==='advanced-02';
    fig.innerHTML=`<div class="cf-canvas ex-chart"><svg viewBox="0 0 320 168" role="img"></svg></div>
      <figcaption><div class="cf-tag">${measured?`Reported benchmark · ${src(unitMap.get(id).refs.slice(0,1))}`:'Worked example'}</div>
        <strong>${esc(model.title)}</strong>
        <div class="cf-options" role="group" aria-label="${esc(model.title)}">${model.states.map(s=>`<button type="button">${esc(s.label)}</button>`).join('')}</div>
        <p aria-live="polite" aria-atomic="true"></p>
      </figcaption>`;
    const svg=fig.querySelector('svg'),buttons=Array.from(fig.querySelectorAll('button'));
    function show(i){
      const state=model.states[i];
      svg.innerHTML=model.draw(i);
      svg.setAttribute('aria-label',model.title+' · '+state.label+' · '+[...svg.querySelectorAll('text')].map(t=>t.textContent).join(' · '));
      fig.querySelector('p').textContent=state.caption;
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    }
    buttons.forEach((button,i)=>{
      button.onclick=()=>show(i);
      button.onkeydown=e=>walkButtons(e,buttons,i);
    });
    show(0);
  }catch{
    fig.innerHTML='<figcaption>Diagram unavailable. <button type="button">Retry</button></figcaption>';
    fig.querySelector('button').onclick=()=>loadDiagram(root);
  }finally{fig.setAttribute('aria-busy','false');}
}
function renderMap(el,group,selected,position){
  const sg=el.id==='course', guided=!group;
  const tabs=sg?['sglang','advanced']:['engine','ray'];
  const page='#'+el.id;
  const list=guided?tabs.flatMap(trackItems):trackItems(group);
  const count=list.filter(completed).length;
  const label=guided?(sg?'SGLang':'vLLM and Ray'):courseNames[group];
  el.innerHTML=`<div class="wf-heading">
    <div class="kicker">${sg?'SGLang course':'Inference systems'}</div>
    <h1>${sg?'Building SGLang from Scratch':'vLLM &amp; Ray'}</h1>
    ${sg?'':`<button type="button" id="notebook" aria-label="Download notebook for vLLM and Ray"><span>Download </span>notebook ↓</button>`}
  </div>
  <div class="wf-bar">
    <nav class="wf-tabs" aria-label="Course tracks">
      <a href="${page}" ${guided?'aria-current="page"':''}>Workflows</a>
      ${tabs.map(k=>`<a href="${page}/${k}" ${k===group?'aria-current="page"':''}>${courseNames[k]}</a>`).join('')}
    </nav>
    <div class="wf-progress"><span role="status">${count} of ${list.length} complete</span><progress value="${count}" max="${list.length}" aria-label="${label} progress"></progress></div>
  </div>`;
  if(!sg) $('notebook').onclick=downloadNotebook;
  if(guided){
    const host=document.createElement('div');
    host.id=sg?'sgMap':'engineMap';
    el.append(host);
    stopWorkflow=mountMap(el.id,host,position);
    return;
  }
  const rows=stages(group), teaching=group==='sglang';
  const active=list.find(x=>x.id===selected)||list.find(x=>!completed(x))||list[0];
  el.insertAdjacentHTML('beforeend',`<section class="wf-map" id="path-${group}" aria-label="${label} workflow">
    <div class="wf-stages">${rows.map((s,i)=>`
      <button class="wf-stage" type="button" data-stage="${i}" aria-controls="wf-topics">
        ${icon(s.icon)}<span>${s.name}</span>
      </button>`).join('')}</div>
    <div class="wf-topics" id="wf-topics">${rows.map((s,i)=>`
      <div class="wf-branch" role="group" aria-label="${s.name}">${s.topics.map(({label,item})=>`
        <button type="button" class="wf-topic" data-topic="${item.id}" aria-controls="wf-preview" aria-label="${esc(label)} · ${esc(item.title)}" ${completed(item)?'aria-description="Completed"':''}>
          <span aria-hidden="true" class="wf-mark">${completed(item)?'✓':''}</span>${esc(label)}</button>`).join('')}</div>`).join('')}
    </div>
  </section>
  <section id="wf-preview" aria-labelledby="wf-title"></section>
  <div class="wf-info">${teaching?`
    <span>Six original episodes · 1 h 35 min 40 s</span>
    <div class="sources"><a href="https://www.bilibili.com/video/BV1Dg4w6tExD/">Bilibili videos (in Chinese) ↗</a>
    <a href="https://space.bilibili.com/3707049376484212">SGLang_Official ↗</a>
    <a href="${chapters}">Datawhale × RadixArk textbook ↗</a>
    <a href="https://github.com/datawhalechina/zero-to-sglang">Course repository ↗</a></div>`:
    `<p>${paths[group].intro}</p>`}</div>`);
  const preview=$('wf-preview');
  const stageBtns=[...el.querySelectorAll('.wf-stage')], branches=el.querySelectorAll('.wf-branch');
  const topicBtns=[...el.querySelectorAll('[data-topic]')];
  function pick(x,replace=true){
    if(replace)history.replaceState(null,'',mapURL(x));
    rows.forEach((s,i)=>{
      const current=s.topics.some(t=>t.item===x);
      stageBtns[i].setAttribute('aria-pressed',String(current));
      branches[i].classList.toggle('is-current',current);
    });
    topicBtns.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.topic===x.id)));
    if(preview.querySelector('[data-diagram]')?.dataset.diagram===x.id)return;
    const lab=teaching?'cp-'+x.i:x.id;
    preview.innerHTML=`<div class="wf-detail" ${teaching?'id="episode'+x.i+'"':''}>
      <div class="wf-summary">
        <div class="kicker">${teaching?x.date+' · '+x.time:paths[group].title+' · '+paths[group].version}</div>
        <h2 id="wf-title" aria-live="polite">${esc(x.title)}</h2>
        <p>${esc(x.lead)}</p>
        <div class="wf-actions">
          ${teaching?`<a class="button" href="${chapters}${x.chapter}.html">Read chapter ↗</a>`:
          `<a class="button" href="${x.url}">${read.has(x.id)?'Review lesson':'Read lesson'} →</a>`}
          ${practiceLink(lab,x.title)}
          ${teaching?`<label class="check"><input id="episodeDone" aria-label="Done · ${esc(x.title)}" type="checkbox" ${completed(x)?'checked':''}> Done</label>`:''}
        </div>
      </div>
      ${diagram(x.id)}
      ${teaching?`<div class="sources wf-notes"><strong>Related notes</strong>${x.notes.map(chapterLink).join('')}</div>`:''}
    </div>`;
    loadDiagram(preview);
    if(teaching)$('episodeDone').onchange=e=>{
      done=done.filter(i=>i!==x.i);
      if(e.target.checked)done.push(x.i);
      const status=el.querySelector('.wf-progress span');
      status.textContent=done.length+' of '+list.length+' complete';
      el.querySelector('progress').value=done.length;
      const topic=el.querySelector('[data-topic="'+x.id+'"]');
      topic.querySelector('.wf-mark').textContent=e.target.checked?'✓':'';
      if(e.target.checked)topic.setAttribute('aria-description','Completed');
      else topic.removeAttribute('aria-description');
      try{localStorage.setItem(key,JSON.stringify(done));}catch{status.textContent+=' · Session only';}
    };
  }
  stageBtns.forEach((b,i)=>b.onclick=()=>{
    const choices=rows[i].topics;
    pick((choices.find(t=>!completed(t.item))||choices[0]).item);
  });
  topicBtns.forEach((b,i)=>b.onclick=()=>pick(list[i]));
  for(const buttons of [stageBtns,topicBtns]){
    buttons.forEach((b,i)=>b.onkeydown=e=>walkButtons(e,buttons,i));
  }
  pick(active,false);
}
function renderUnit(el,x){
  const path=paths[x.group], list=trackItems(x.group);
  const prev=list[x.i-1], next=list[x.i+1];
  const back=mapURL(x);
  const readings=x.refs.filter(([,url])=>!url.startsWith('https://www.youtube.com/'));
  const films=x.refs.filter(([,url])=>url.startsWith('https://www.youtube.com/'));
  el.innerHTML=`<div class="lesson" ${x.group==='advanced'?'id="sgDetail"':''}>
    <div class="row"><a class="back" href="${back}">← ${path.title}</a>${stageTrail(x)}</div>
    <h1>${esc(x.title)}</h1><p class="lead">${esc(x.lead)}</p>
    ${diagram(x.id)}
    ${x.body.map(p=>`<p>${esc(p)}</p>`).join('')}
    <div class="trace"><div class="kicker">${path.title} · ${path.version}</div>
      <ul class="wf-code" aria-label="Execution path">${x.trace.split(' → ').map(step=>`<li>${esc(step).replace(/[._]/g,'$&<wbr>')}</li>`).join('')}</ul>
    </div>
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
  loadDiagram(el);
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
const firstDeveloperIssue = '2026-12-17';
const briefs = {
  daily: {title:'Inference Daily', label:'Model serving', index:'issues.json',
    projects:['vLLM','SGLang','Strata','Hugging Face','InferenceX']},
  robotics: {title:'Robotics Daily', label:'Robot learning', index:'robotics-issues.json',
    projects:['Fine-tuning','Robot RL','Lab automation']},
  training: {title:'Training Daily', label:'Distributed training & RL', index:'training-issues.json',
    projects:['Ray','PyTorch','Megatron Core','verl']}
};
const archive = new Map();
const projectKey = name => name === 'InferenceMAX' ? 'InferenceX' : name;
const projectSlug = name => name.toLowerCase().replaceAll(' ', '-');
const slug = value => value.toLowerCase().replace(/[^a-z0-9-]/g, '');
const dateLabel = day => new Date(day+'T12:00Z').toLocaleDateString('en-US',{
  timeZone:'UTC', month:'short', day:'numeric', year:'numeric'
});
// Fetch each edition only when it is opened or searched. A failed request can be retried.
function cachedJSON(path,decode){
  if(!archive.has(path)){
    archive.set(path,fetch(path,{cache:'no-cache'}).then(response=>{
      if(!response.ok) throw new Error('Unavailable brief');
      return response.json();
    }).then(decode).catch(error=>{archive.delete(path);throw error;}));
  }
  return archive.get(path);
}
function issueDates(feed){
  return cachedJSON(briefs[feed].index,dates=>{
    if(!Array.isArray(dates) || !dates.length ||
       dates.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d)))) throw new Error('Invalid issue index');
    return dates;
  });
}
// One input for both the reader and search. Older feeds may include an
// unrelated front page and tuck the original developer lead into communityBrief.
function developerBrief(issue,feed) {
  if(feed==='daily' && issue.date<firstDeveloperIssue && Array.isArray(issue.events)) return issue;
  if(!Array.isArray(issue.communities)) throw new Error('No developer brief');
  const groups=briefs[feed].projects.flatMap(project=>{
    const group=issue.communities.find(g=>projectKey(g.project)===project);
    return Array.isArray(group?.articles) ? [{project,note:group.note,trending:group.trending,articles:group.articles}] : [];
  });
  if(!groups.length || (feed!=='daily' && groups.length!==issue.communities.length)) throw new Error('Unsupported brief');
  const mixed=feed==='daily' && (issue.communities.length!==groups.length || issue.events || issue.lessonArticles);
  const meta=mixed ? issue.communityBrief : issue;
  return {date:issue.date,lead:meta?.lead || '',cutoff:meta?.cutoff,communities:groups};
}
function readIssue(feed,day) {
  return cachedJSON(feed+'/'+day+'.json',issue=>{
    if(issue.date!==day) throw new Error('Issue date mismatch');
    return developerBrief(issue,feed);
  });
}

// Adjacent deltas describe the numbers, without assuming that higher is better.
function comparisonDelta(current,previous,unit) {
  const points=unit==='%', absolute=points||unit==='pts'||unit==='points'||previous===0;
  const change=absolute?current-previous:100*(current-previous)/previous;
  const suffix=points?' pp':absolute?' '+unit:'%';
  const sign=change<0?'−':change>0?'+':'';
  const digits=Math.abs(change)<0.1?3:1;
  const value=Math.abs(change)>0 && Math.abs(change)<0.001?'<0.001':num(Math.abs(change),digits);
  return sign+value+suffix;
}
function comparison(chart) {
  if(!chart?.rows?.length) return '';
  const max=Math.max(...chart.rows.map(r=>r[1]));
  if(!(max>0) || chart.rows.some(r=>!Number.isFinite(r[1]) || r[1]<0)) return '';
  const scale=chart.unit==='%'?Math.max(100,max):max;
  const legend=chart.unit==='%'?' · pp = percentage points':'';
  return `<figure class="comparison"><figcaption>${esc(chart.label)}</figcaption>
    ${chart.rows.map(([label,n],i)=>`<div><span>${esc(label)}</span>
      <svg viewBox="0 0 120 7" preserveAspectRatio="none" aria-hidden="true">
        <rect width="120" height="7" fill="#3b5276"/><rect width="${120*n/scale}" height="7" fill="currentColor"/>
      </svg><b>${num(n,3)}${chart.unit==='%'?'':' '}${esc(chart.unit)}</b>
      <span class="delta">${i?esc(comparisonDelta(n,chart.rows[i-1][1],chart.unit)):'Base'}</span></div>`).join('')}
    <small>Change from the previous row${legend}</small>
    </figure>`;
}
// Independent leaderboards: AA has a zero baseline, Arena uses its published interval bounds.
function leaderboard(chart) {
  const {rows, intervals} = chart;
  const arena = Array.isArray(intervals);
  if(!rows?.length || rows.some(([,n])=>!Number.isFinite(n) || n<0)) return '';
  if(arena && (intervals.length!==rows.length || intervals.some((pair,i)=>
    !Array.isArray(pair) || pair.length!==2 || !pair.every(Number.isFinite) ||
    pair[0]>rows[i][1] || pair[1]<rows[i][1]))) return comparison(chart);
  const low = arena ? Math.floor(Math.min(...intervals.map(r=>r[0]))/10)*10 : 0;
  const high = Math.ceil(Math.max(...(arena ? intervals.map(r=>r[1]) : rows.map(r=>r[1])))/10)*10;
  if(high<=low) return '';
  const x = n=> 120*(n-low)/(high-low);
  const mark = (n,i)=>arena
    ? `<line x1="${x(intervals[i][0])}" x2="${x(intervals[i][1])}" y1="3.5" y2="3.5" stroke="currentColor" stroke-width="3"/>
       <rect x="${x(n)-.85}" y="0" width="1.7" height="7" fill="white"/>`
    : `<rect width="${x(n)}" height="7" fill="currentColor"/>`;
  return `<figure class="comparison"><figcaption>${esc(chart.label)} · ${low}–${high}${arena?' · 95% 置信区间':''}</figcaption>
    ${rows.map(([name,n],i)=>`<div><span>${pad(i+1)} · ${esc(name)}</span>
       <svg viewBox="0 0 120 7" preserveAspectRatio="none" aria-hidden="true">
         <rect width="120" height="7" fill="#3b5276"/>${mark(n,i)}
       </svg><b>${arena?n.toFixed(1):num(n,2)}</b>
       ${arena?`<span class="delta">${intervals[i].map(v=>v.toFixed(1)).join('–')}</span>`:''}</div>`).join('')}
    <small>${arena?'白色标记为评分，横线为 95% 置信区间。':'分数越高越好。整数分相同的模型按原榜顺序列出。'}</small></figure>`;
}
// Style only explicit flags and trace field names. Never insert author HTML.
function reportText(value) {
  return esc(value).replace(/--[a-z]+(?:-[a-z]+)+|\b[a-z]+(?:_[a-z]+)+\b/g,'<code>$&</code>');
}
function trendingLine(snapshot) {
  if(!snapshot?.observedAt) return '';
  const value=snapshot.observedAt;
  const when=dateLabel(value.slice(0,10)).split(',')[0]+', '+value.slice(11,16)+' UTC+8';
  return `<a href="https://huggingface.co/models?sort=trending" rel="noreferrer">Trending</a> · <time datetime="${esc(value)}">${esc(when)}</time>. `;
}
function trendingModels(snapshot) {
  if(!snapshot?.models?.length) return '';
  return `<ol class="trending-models" aria-label="Hugging Face models by trending rank">${snapshot.models.slice(0,5).map(id=>{
    const [owner,model]=id.split('/');
    return `<li><a href="https://huggingface.co/${encodeURIComponent(owner)}/${encodeURIComponent(model)}" rel="noreferrer">
      <span>${esc(owner)}/</span>${esc(model)}</a></li>`;
  }).join('')}</ol>`;
}
// A four-rank worked example. Recompute both sums from the issue's inputs.
function rankExample(values){
  if(!values) return '';
  return `<figure class="rank-example">
    <figcaption>Who shares the sum?</figcaption>
    <div class="rank-choice" role="group" aria-label="Choose the process groups">
      <button type="button" data-pair="1" aria-pressed="true">Pair by row</button>
      <button type="button" data-pair="2" aria-pressed="false">Pair by column</button>
    </div>
    <div class="rank-compute">
      <div class="rank-inputs" aria-hidden="true">${values.map((v,i)=>`<span data-value="${v}">Rank ${i}<b>${num(v)}</b></span>`).join('')}</div>
      <output aria-live="polite" aria-atomic="true"></output>
    </div>
    <small>The inputs come from a PyTorch regression test. This example shows the arithmetic only, without GPU timings.</small>
  </figure>`;
}
function pairRanks(button){
  const example=button.closest('.rank-example');
  const ranks=[...example.querySelectorAll('[data-value]')];
  for(const option of example.querySelectorAll('[data-pair]')){
    option.setAttribute('aria-pressed',String(option===button));
  }
  const partner=Number(button.dataset.pair);
  const pairs=[[0,partner],[3-partner,3]];
  example.querySelector('output').innerHTML=pairs.map(([a,b],i)=>{
    ranks[a].dataset.group=ranks[b].dataset.group=i;
    const x=Number(ranks[a].dataset.value), y=Number(ranks[b].dataset.value);
    return `<span>Ranks ${a} &amp; ${b}<b>${num(x)} + ${num(y)} = ${num(x+y)}</b></span>`;
  }).join('');
}
$('report').addEventListener('click',e=>{
  const button=e.target.closest('.rank-choice button');
  if(button) pairRanks(button);
});
// English navigation surrounds both English and Chinese editions.
const reportLanguage = text => /[一-鿿]/.test(text) ? ' lang="zh"' : '';
const benchmarkId='aa-lmarena-tracker';
const benchmarkCharts={
  'closed-model-leaderboard':'闭源 · AA',
  'closed-arena':'闭源 · LMArena',
  'model-leaderboard':'开放权重 · AA',
  'open-arena':'开放权重 · LMArena'
};
function news(feed, day, item) {
  const id=slug(item.id);
  const [takeaway,...detail]=id===benchmarkId ? item.implication.split('\n') : [item.implication];
  const stamp=item.sourceDate ? `<time datetime="${esc(item.sourceDate)}">${dateLabel(item.sourceDate).split(',')[0]}</time>` : '';
  return `<article id="story-${id}" class="event"${reportLanguage(item.body)}>
    <div class="byline"><span>${esc(item.status)}</span>${stamp}
      <a href="#${feed}/${day}/${id}" rel="bookmark" aria-label="Permanent link to ${esc(item.title)}"><svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/></svg></a></div>
    <h3>${esc(item.title)}</h3>
    <p>${reportText(item.body)}</p>
    ${feed==='daily' && item.chart && Object.hasOwn(benchmarkCharts,id)
      ? leaderboard(item.chart) : comparison(item.chart)}
    ${feed==='training'?rankExample(item.rankValues):''}
    <p class="interpretation">${reportText(takeaway)}</p>
    ${detail.length?`<details><summary>查看模型对比</summary>${detail.map(line=>`<p>${reportText(line)}</p>`).join('')}</details>`:''}
    <div class="sources">${src(item.refs)}</div>
  </article>`;
}
function dailyHTML(feed,data) {
  const day=data.date;
  const lead=data.lead ? `<p class="lead"${reportLanguage(data.lead)}>${esc(data.lead)}</p>` : '';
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
      ${groups.map(({project,articles})=>`<a href="#${feed}/${day}/${projectSlug(project)}">
        ${esc(project)} <span>${feed==='training'?articles.length:pad(articles.length)}<span class="visually-hidden"> ${articles.length===1?'report':'reports'}</span></span></a>`).join('')}
    </nav>
    <div class="columns">${groups.map(({project,note,trending,articles})=>{
      const id=projectSlug(project);
      const alias=project==='InferenceX' ? '<small>formerly InferenceMAX</small>' : '';
      const families=articles.filter(a=>a.family);
      const overview=feed==='daily' && project==='Hugging Face' && articles.find(a=>a.id===benchmarkId);
      const links=overview && Object.keys(benchmarkCharts).filter(key=>articles.some(a=>a.id===key));
      const stories=articles.filter(a=>a!==overview).map(a=>news(feed,day,a));
      const paired=stories.length>3;
      return `<section class="project" aria-labelledby="heading-${id}" id="story-${id}">
        <h2 id="heading-${id}">${esc(project)}${alias}</h2>
        ${note?`<p class="project-note"${reportLanguage(note)}>${trendingLine(trending)}${esc(note)}</p>`:''}
        ${trendingModels(trending)}
        ${overview?news(feed,day,overview):''}
        ${links?.length?`<nav class="model-index" aria-label="榜单直达" lang="zh">
          ${links.map(key=>`<a href="#daily/${day}/${key}">${benchmarkCharts[key]}</a>`).join('')}
        </nav>`:''}
        ${families.length>1 && (!trending || families.length===articles.length)?`<nav class="model-index" aria-label="Model families">
          ${families.map(a=>`<a href="#${feed}/${day}/${slug(a.id)}">${esc(a.family)}</a>`).join('')}
        </nav>`:''}
        <div class="stories${paired?' paired':''}">
          ${paired||stories.length<=1 ? stories.join('') :
            `${stories[0]}<div class="related">${stories.slice(1).join('')}</div>`}
        </div></section>`;
    }).join('')}</div></div>`;
}
$('issueDate').addEventListener('change',e=>{location.hash=$('daily').dataset.feed+'/'+e.target.value;});
function briefStatus(message, retry=false) {
  const status=$('briefStatus');
  if(!status) return;
  status.textContent=message;
  status.hidden=!message;
  if(retry){
    const button=document.createElement('button');
    button.type='button';button.textContent='Retry';button.onclick=route;
    status.append(button);
  }
}
function retainReadableIssue(message) {
  const report=$('report');
  const day=report.dataset.day || report.dataset.staticDay;
  const feed=report.dataset.feed || 'daily';
  if(day){
    $('dailyLabel').textContent=briefs[feed].label;
    $('issueTitle').textContent=briefs[feed].title;
    document.title=briefs[feed].title+' · '+dateLabel(day)+' | Tianjing Zhang';
    briefStatus(message+' Showing '+briefs[feed].title+' from '+dateLabel(day)+'.',true);
  }else briefStatus(message,true);
}
async function renderIssue(feed,day,story,ticket) {
  const spec=briefs[feed], report=$('report'), select=$('issueDate');
  const changed=$('daily').dataset.feed!==feed;
  $('daily').dataset.feed=feed;
  $('daily').querySelector('.course-link').hidden=feed!=='daily';
  $('rr-daily-links').hidden=feed!=='robotics';
  $('dailyLabel').textContent=spec.label;
  $('issueTitle').textContent=spec.title;
  if(changed){
    select.disabled=true;
    select.innerHTML='<option>Loading…</option>';
  }
  briefStatus('Loading the selected issue. The last readable edition remains below.');
  try {
    const dates=await issueDates(feed);
    if(ticket!==routeNumber) return;
    if(select.disabled || select.dataset.legacy || (day && day<firstDeveloperIssue)){
      select.dataset.legacy=day && day<firstDeveloperIssue ? day : '';
      select.innerHTML=dates.filter(d=>feed!=='daily'||d>=firstDeveloperIssue||d===day)
        .map(d=>`<option value="${d}">${dateLabel(d)}</option>`).join('');
      select.disabled=false;
    }
    if(day && !dates.includes(day)){
      select.selectedIndex=-1;
      retainReadableIssue('The requested issue is not in this archive.');
      return;
    }
    day=day || dates[0];
    select.value=day;
    if(report.dataset.day!==day || report.dataset.feed!==feed){
      const data=await readIssue(feed,day);
      if(ticket!==routeNumber) return;
      report.innerHTML=dailyHTML(feed,data);
      delete report.dataset.staticDay;
      report.querySelectorAll('.rank-choice [aria-pressed="true"]').forEach(pairRanks);
      report.dataset.day=day;
      report.dataset.feed=feed;
      indexIssue(feed,data);
    }
    briefStatus('');
    if(feed==='daily' && day<firstDeveloperIssue){
      $('dailyLabel').textContent='Industry archive · '+dateLabel(day);
      $('issueTitle').textContent='AI Infrastructure Daily';
    }
    document.title=$('issueTitle').textContent+' · '+dateLabel(day)+' | Tianjing Zhang';
    // Keep older story bookmarks working after the topic was broadened.
    if(feed==='daily' && story==='nemotron-4-tracker' && !$('story-'+story)) story=benchmarkId;
    const target=story ? $('story-'+(story==='inferencemax'?'inferencex':story)) : null;
    const section=target?.closest('.project');
    for(const a of $('report').querySelectorAll('.projects a')){
      if(section && a.hash.endsWith('/'+section.id.slice(6))) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
    if(target) goTo(target);
  } catch {
    if(ticket!==routeNumber) return;
    retainReadableIssue('The selected issue could not load.');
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
// Use the same stages and IDs in the reading guides, lab filters and return links.
const studyPaths={
  ...Object.fromEntries(Object.keys(workflows).map(group=>[group,stages(group).map(s=>({
    name:s.name,icon:s.icon,ids:s.topics.map(({item})=>group==='sglang'?'cp-'+item.i:item.id)
  }))])),
  systems:groups.map(([,ids],index)=>({
    name:['GPU','KV cache','Inference'][index],icon:['Cpu','Layers','Activity'][index],
    ids:ids.map(id=>'note-'+id),index
  })),
  mlc:parts.map((_,index)=>({
    name:['GPU','TIRx','GEMM','Attention'][index],icon:['Cpu','Layers','Network','GitBranch'][index],
    ids:gpuChapters.flatMap((ch,i)=>ch.part===index+1?[chapterId(i)]:[]),index
  })),
  books:books.map((book,index)=>({
    name:['Logic','Memory','OS','Compilers','Clusters'][index],icon:['Cpu','Layers','Monitor','GitBranch','Network'][index],
    ids:['book-'+book.id],index
  }))
};
function stepKey(step){
  return step.name.toLowerCase().replaceAll(' ','-');
}
function studyNav(group,base,active){
  return `<nav class="study-nav" aria-label="${tracks[group]} workflow">${studyPaths[group].map(step=>
    `<a href="${base}/${stepKey(step)}" ${step===active?'aria-current="step"':''}>
      ${icon(step.icon)}${step.name}</a>`).join('')}</nav>`;
}
function renderLibrary(id,stage){
  function currentStep(group,section){
    const steps=studyPaths[group];
    return steps.find(s=>s.ids.includes(id)||(id===section&&stage===stepKey(s)))||steps[0];
  }
  const gpu=currentStep('mlc','gpu'), book=currentStep('books','books'), guide=currentStep('systems','guides');
  const [part,summary]=parts[gpu.index];
  $('syllabus').innerHTML=studyNav('mlc','#notes/gpu',gpu)+`
    <section class="part">
      <div><h3>${part}</h3><p>${summary}</p></div>
      <div>${gpuChapters.map((ch,j)=>ch.part===gpu.index+1?`
        <div class="chapter-link" id="unit-${chapterId(j)}">
          <a href="${esc(ch.url)}">${esc(ch.title)} ↗</a>${practiceLink(chapterId(j),ch.title)}
        </div>`:'').join('')}</div>
    </section>
    <div class="reading-links">
      <h3>Kernel references</h3>
      <div class="sources">${src([['TIRx reference',mlc+'tirx_guide/language_reference/index.html'],
        ['Profiling',mlc+'appendix/benchmarking_gpu_kernels.html'],['Compiler internals',mlc+'tirx_guide/arch/index.html'],
        ['Warp debugging',mlc+'appendix/debugging_warp_specialized.html'],['FlashAttention code',faCode]])}</div>
      <h3>CMU lectures</h3>
      <div class="sources">${src([['Data layout',slides+'data_layout/'],['Modern GEMM',slides+'modern-gpu-gemm/'],
        ['Blackwell and TIRx',slides+'tirx-gemm/'],['Course schedule','https://mlsyscourse.org/schedule']])}</div>
    </div>`;
  const b=books[book.index];
  $('shelf').innerHTML=studyNav('books','#notes/books',book)+`<article class="book" id="unit-book-${b.id}">
    <div class="book-index">${esc(b.subject)}</div>
    <div><h3><a href="${esc(b.original)}">${esc(b.title)} ↗</a></h3>
    <p class="meta">${esc(b.author)}</p><p>${esc(b.intro)}</p>
    <div class="sources">${src(b.refs)}</div></div>
    ${practiceLink('book-'+b.id,b.title)}</article>`;
  const [title,ids]=groups[guide.index];
  $('noteIndex').innerHTML=studyNav('systems','#notes/guides',guide)+`<section class="part">
    <h3>${title}</h3><div>${ids.map(k=>`<div class="chapter-link">
      ${chapterLink(k)}${practiceLink('note-'+k,lessonMap.get(k).title)}</div>`).join('')}</div></section>`;
}

const tracks={engine:'vLLM Engine',ray:'Ray',sglang:'SGLang basics',advanced:'SGLang 1.0',systems:'Systems notes',mlc:'MLC GPU',books:'Books',daily:'GPU drills'};
const examples = [
  ...units.map(x=>({id:x.id,track:x.group,extra:x.extra,title:x.tasktitle,task:x.task,check:x.check,code:x.code,
    refs:x.refs.filter(([,url])=>!url.startsWith('https://www.youtube.com/')),
    source:paths[x.group].title+' · '+x.title, origin:x.url,tool:['engine-03','engine-04','advanced-03'].includes(x.id)?'kv':null})),
  ...series.map(([part,date,time,title,path,task,ids],i)=>({
    id:'cp-'+i,track:'sglang',title,task,check:courseChecks[i],
    origin:'#course/'+i,source:'Back to the SGLang lesson',
    refs:[['Read chapter',chapters+path+'.html']],notes:ids
  })),
  ...order.map(id=>{
    const l=lessonMap.get(id);
    return {id:'note-'+id,track:'systems',title:l.title,task:l.procedure,
      check:l.check,code:l.code,origin:'#notes/'+id,source:'Read the note',refs:l.refs,
      tool:['warp','hbm'].includes(id)?'warp':['kv','paged','pd','radix'].includes(id)?'kv':null};
  }),
  ...gpuChapters.map((ch,i)=>({...ch,id:chapterId(i),track:'mlc',origin:'#notes/'+chapterId(i),
    source:'Computer Systems · '+parts[ch.part-1][0],refs:[['MLC chapter',ch.url]],
    tool:i===0?'warp':null})),
  ...books.map(b=>({id:'book-'+b.id,track:'books',title:b.tasktitle,context:b.title,code:b.code,
    task:b.task,check:b.check,refs:b.refs,origin:'#notes/book-'+b.id,source:'Book and reading guide'})),
  ...dailyExercises.map(d=>({id:'daily-'+d.date,track:'daily',context:d.body,title:d.title,task:d.task,
    check:d.id==='kv'?'Four times as many KV heads take four times as much memory and four times as long to transfer at a fixed bandwidth.':lessonMap.get(d.id).check,code:lessonMap.get(d.id).code,
    refs:d.refs,source:lessonMap.get(d.id).title,origin:'#notes/'+d.id,
    tool:d.id==='kv'?'kv':'warp'}))
];
const exerciseMap=new Map(examples.map(x=>[x.id,x]));
const progressKey='tz.cs.labs.v1';
let labDone=new Set();
try {
  const saved=JSON.parse(localStorage.getItem(progressKey));
  if(Array.isArray(saved)) labDone=new Set(saved.filter(id=>exerciseMap.has(id)));
} catch {}
function labIndex(track,stage){
  const list=examples.filter(x=>!track || x.track===track);
  const steps=studyPaths[track];
  const active=steps?.find(s=>stepKey(s)===stage)||steps?.find(s=>s.ids.some(id=>!labDone.has(id)))||steps?.[0];
  function link(x){
    return `<a class="exercise-row" href="#lab/${x.id}">${esc(x.title)}
      ${labDone.has(x.id)?'<b><span class="visually-hidden">Completed</span>✓</b>':'<span aria-hidden="true">→</span>'}</a>`;
  }
  $('labIndex').innerHTML=`<div class="heading"><h1>${track?tracks[track]:'Labs'}</h1>
    <span class="counter">${list.filter(x=>labDone.has(x.id)).length} of ${list.length} exercises complete</span></div>
    ${track?`<nav class="jump filters" aria-label="Filter exercises"><a href="#lab">All labs</a>
      ${Object.entries(tracks).map(([id,label])=>`<a href="#lab/${id}" ${id===track?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
      ${active?studyNav(track,'#lab/'+track,active):''}
      <div class="exercise-set">${list.filter(x=>!active||active.ids.includes(x.id)).map(link).join('')}</div>`:`
    <div class="tools">
      <a href="#lab/kv"><span>KV cache calculator →</span>How much GPU memory does a shared prefix save, and how long does the cache take to transfer?</a>
      <a href="#lab/warp"><span>Warp access simulator →</span>Change stride and alignment to see which memory sectors the 32 lanes touch.</a>
    </div>
    <div class="lab-paths">${Object.entries(tracks).map(([k,name])=>`<section>
      <h2><a href="#lab/${k}">${name} →</a></h2>
      ${studyPaths[k]?studyNav(k,'#lab/'+k):list.filter(x=>x.track===k).map(link).join('')}
    </section>`).join('')}</div>`}`;
}
function renderExercise(x){
  const related=unitMap.get(x.id)||(x.track==='sglang'?episodes[Number(x.id.slice(3))]:null);
  const step=studyPaths[x.track]?.find(s=>s.ids.includes(x.id));
  const siblings=examples.filter(y=>y.track===x.track);
  const i=siblings.indexOf(x);
  const previous=siblings[i-1], next=siblings[i+1];
  const tool=x.tool?`<a href="#lab/${x.tool}">${x.tool==='warp'?'Warp access simulator':'KV cache calculator'} →</a>`:'';
  $('exercise').innerHTML=`
    <div class="row"><a class="back" href="#lab/${x.track}${step?'/'+stepKey(step):''}">← Labs · ${tracks[x.track]}</a>
      ${related?stageTrail(related):''}</div>
    ${!related&&step?studyNav(x.track,'#lab/'+x.track,step):''}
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
    if(show && related && !$('check').querySelector('.cf')){
      $('check').insertAdjacentHTML('beforeend',diagram(related.id));
      loadDiagram($('check'));
    }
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
  // Keep the existing prefix fixed. Future generated tokens use private pages.
  const freePages=Math.floor((budget*GiB-cache)/(page*unit));
  const tail=pages*page-seq;
  const room=freePages<0?0:tail+page*Math.floor(freePages/batch);
  const nextPageBytes=batch*page*unit;
  return {unit,pages,shared,physical,cache,one:seq*unit,spare:budget*GiB-cache,
    tail,room,nextPageBytes,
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
const kvCases={
  boundary:{seq:4096,batch:48,budget:24,prefix:0},
  growth:{seq:4097,batch:48,budget:24,prefix:0},
  reuse:{seq:4097,batch:48,budget:24,prefix:2048}
};
function loadKVCase(name) {
  if(!Object.hasOwn(kvCases,name)) return;
  const f=$('kvForm');
  f.reset();
  for(const [field,value] of Object.entries(kvCases[name])) f.elements[field].value=value;
}
$('kvForm').querySelector('.kv-jump').onclick=e=>{e.preventDefault();goTo($('kvOut'));};
function decodeCapacity(input,r) {
  const addition=r.tail?0:r.nextPageBytes;
  const {seq,batch,prefix}=input;
  const step=n=>`${num(n)} → ${num(n+1)}`;
  const previous=seq>prefix&&seq>1
    ? `<p>${step(seq-1)} · <strong>${size(r.cache-kvModel({...input,seq:seq-1}).cache)}</strong> in new pages</p>` : '';
  const extra=r.spare<0?'The current batch already exceeds the budget.':
    `Each request can add <strong>${num(r.room)} more ${r.room===1?'token':'tokens'}</strong> if all requests keep growing together.`;
  return `<div class="decode-capacity">
    <b>One more token per request</b>
    ${previous}
    <p>${step(seq)} · <strong>${size(addition)}</strong> in new pages</p>
    <p>Each step adds ${size(batch*r.unit)} of KV data across the batch.
      At ${num(seq)} tokens, ${r.tail?`each request has ${r.tail} free ${r.tail===1?'slot':'slots'} in its last page.`:
      'the last page is full. Each request needs a new page to grow.'}</p>
    <p>${extra}</p>
  </div>`;
}
function drawKV() {
  const f=$('kvForm'), input=readForm(f), o=$('kvOut');
  f.elements.prefix.max=String(input.seq);
  if(!f.checkValidity()) {
    o.innerHTML='<p class="panel">Check the input ranges. The shared prefix must be between zero and the number of tokens per request.</p>';
    return;
  }
  const r=kvModel(input);
  o.innerHTML=`<div class="result">
    <div class="kicker">Batch KV · ${num(r.physical)} physical ${r.physical===1?'page':'pages'}</div>
    <div class="primary">${size(r.cache)}</div>
    <progress aria-label="KV budget used" value="${Math.min(1,r.cache/(input.budget*GiB))}" max="1"></progress>
    <p class="${r.spare<0?'over':''}">${size(Math.abs(r.spare))} ${r.spare<0?'over budget':'available'} · ${num(100*r.cache/(input.budget*GiB),1)}% of budget used</p>
    ${decodeCapacity(input,r)}
    <dl>${metric('Per token',size(r.unit))}${metric('KV per request',size(r.one))}
    ${metric('Prefix savings',size(r.saved))}${metric('Unused tail space',size(r.waste))}
    ${metric('Shared pages',num(r.shared))}${metric('Transfer per request',num(r.ms,5)+' ms')}</dl></div>
    <div class="explain short"><b>Physical page count</b><p>Each request holds ${size(r.one)} of KV data in ${num(r.pages)} ${r.pages===1?'page':'pages'}. The total includes unused space in the last page of each request. Only full prefix pages count as shared.</p>
    <p>${num(r.shared)} + ${num(input.batch)} × (${num(r.pages)} − ${num(r.shared)}) = ${num(r.physical)}</p>
    <b>Estimated transfer time per request</b><p>${num(r.one)} B ÷ (${num(input.link,6)} × 10⁹ B/s) assumes a dedicated link carrying only the KV data. The estimate excludes queuing, protocol overhead and overlap with computation.</p></div>`;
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
  const folder=el.closest('details.course-index');
  if(folder) folder.open=true;
  el.setAttribute('tabindex','-1');
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'start'});
}
function startPage(){
  $('content').focus({preventScroll:true});
  window.scrollTo(0,0);
}
const pages={daily:briefs.daily.title,training:briefs.training.title,robotics:briefs.robotics.title,'robot-rl':'Robot RL',course:'SGLang',vllm:'vLLM & Ray',notes:'Computer Systems',lab:'Labs'};
function route(){
  stopWorkflow();
  stopWorkflow=()=>{};
  const ticket=++routeNumber;
  let [page,id='',story]=location.hash.slice(1).split('/');
  // Static in-page links also work without JavaScript. Enhance the same links
  // into dated reader routes when the application has loaded.
  if(page.startsWith('story-')){
    story=page.slice(6);page='daily';
    id=$('report').dataset.day || $('report').dataset.staticDay || '';
  }
  if(!Object.hasOwn(pages,page)) page='daily';
  if(page==='daily' && id==='benchmarks'){ id=''; story=benchmarkId; }
  const panel=Object.hasOwn(briefs,page)?'daily':page;
  for(const section of document.querySelectorAll('#content > section')) section.hidden=section.id!==panel;
  document.querySelectorAll('.top nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  const unit=unitMap.get(id);
  let target=null,title=pages[page];
  $('exercise').replaceChildren();
  $('course').replaceChildren();
  $('vllm').replaceChildren();
  if(panel==='daily'){
    $('report').setAttribute('aria-busy','true');
    renderIssue(page,id,story,ticket).finally(()=>{
      if(ticket===routeNumber) $('report').setAttribute('aria-busy','false');
    });
  }
  if(page==='robot-rl') title=robotRL.render($(page),id,story);
  if(page==='vllm'||page==='course'){
    if(unit&&paths[unit.group].page===page){
      renderUnit($(page),unit);
      title=unit.title;
    }else{
      const episode=page==='course'&&/^[0-5]$/.test(id);
      const courses=page==='vllm'?['engine','ray']:['sglang','advanced'];
      const group=episode?'sglang':courses.includes(id)?id:null;
      renderMap($(page),group,episode?'episode-'+id:story,id==='map'?story:undefined);
      if(group)title=group==='sglang'?'Building SGLang from Scratch':paths[group].title;
    }
  }
  if(page==='notes'){
    const note=lessonMap.get(id);
    $('library').hidden=!!note;
    $('reader').hidden=!note;
    if(note){renderLesson(id);title=id==='tensor'?'B300 架构 · CUDA Core 与 Tensor Core':note.title;}
    else{
      renderLibrary(id,story);
      stopWorkflow=mountMap('notes',$('notesMap'),id==='map'?story:undefined);
      target=id==='gpu'&&story?$('syllabus'):['books','gpu','guides'].includes(id)?$(id):$('unit-'+id);
    }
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
      if(!warp)loadKVCase(story);
      warp?drawWarp():drawKV();
      if(!warp && Object.hasOwn(kvCases,story)) target=$('kvOut');
      title=warp?'Warp access simulator':'KV cache calculator';
    }else if(exercise){renderExercise(exercise);title=exercise.title;}
    else labIndex(Object.hasOwn(tracks,id)?id:'',story);
  }
  const from=returnToMap(story,page,id);
  if(from){
    const article=$(({lab:'exercise',notes:'reader',course:'sgDetail',vllm:'vllm'})[page]);
    const back=article.querySelector('.back');
    back.href=from.url;
    back.textContent='← '+from.label;
    const practice=article.querySelector('a.practice[href^="#lab/"]');
    if(practice)practice.setAttribute('href',practice.hash+'/'+story);
  }
  document.title=title+' | Tianjing Zhang';
  if(target) goTo(target);
  else startPage();
}
const dialog=$('search'),query=$('query');
const catalog=[];
const reportIndex=new Map();
entry('Daily briefs','Robotics Daily','#robotics','robotics SO-101 robot RL SFT fine-tuning lab automation 机器人日报 微调 强化学习 实验室自动化');
entry('Daily briefs','Training Daily','#training','distributed training reinforcement learning Ray PyTorch Megatron Core verl 分布式训练 强化学习');
entry('Daily briefs','Inference Daily','#daily','vLLM SGLang Strata Hugging Face InferenceX 推理');
function entry(label,title,url,terms=''){
  catalog.push({label,title,url,text:[title,label,terms].join(' ').toLowerCase()});
}
robotRL.index(entry);
entry('Course · 中文','Computer Systems · 计算机体系课程','systems/','computer architecture 计算机体系结构 操作系统 分布式系统 CSAPP CPU GPU CUDA inference 推理');
entry('Systems tutorial','Why one token takes 128 KiB of KV cache','kv-cache/','128 KiB 4096 32768 32K 24 GiB 48 requests KV heads head dimension GQA BF16 FP8 query key value attention QKV bandwidth');
entry('Labs','KV cache calculator','#lab/kv','prefill memory transfer');
entry('Labs','When one token exceeds a 24 GiB KV budget','#lab/kv/growth','4096 4097 48 requests 96 MiB page boundary headroom');
entry('Labs','Warp access simulator','#lab/warp','memory stride sectors');
entry('Computer Systems','Modern GPU Programming for ML Systems','#notes/gpu','mlc');
entry('Courses','Ray on vLLM','#vllm/ray','Anyscale');
entry('Systems note · 中文','B300 架构 · CUDA Core 与 Tensor Core','#notes/tensor','Blackwell Ultra SM warp thread block HBM shared memory TMA TMEM cp.async ldmatrix mma.sync tcgen05 流水线 显存 线程 矩阵乘法 双缓冲');
entry('GPU evidence','Nsight timeline, STREAM and communication overlap','#notes/map/3-0','profile HBM H200 B300 NCCL');
entry('Courses','Building SGLang from Scratch','#course');
for(const u of units) entry(paths[u.group].title,u.title,u.url,[u.lead,...u.body,u.trace,...u.refs.map(r=>r[0])].join(' '));
series.forEach((s,i)=>entry('SGLang',s[3],'#course/'+i,s[5]));
for(const n of lessonMap.values()) entry('Systems note',n.title,'#notes/'+n.id,n.concept);
gpuChapters.forEach((c,i)=>entry('MLC',c.title,'#notes/'+chapterId(i),parts[c.part-1][0]));
for(const b of books) entry('Book',b.title,'#notes/book-'+b.id,b.author+' '+b.subject);
for(const x of examples) entry('Lab · '+tracks[x.track],x.title,'#lab/'+x.id,[x.task,x.context,...(x.problems||[])].join(' '));
function match(){
  const terms=query.value.trim().toLowerCase().replace(/(\d),(?=\d)/g,'$1').split(/\s+/);
  const active=$('daily').dataset.feed;
  const reports=[active,...Object.keys(briefs).filter(k=>k!==active)].flatMap(k=>reportIndex.get(k)?.rows||[]);
  const inBrief=!$('daily').hidden && reports.length;
  const entries=inBrief ? [...reports,...catalog] : [...catalog,...reports];
  const list=entries.filter(c=>terms.every(t=>c.text.includes(t)));
  const rank=c=>terms.filter(t=>c.title.toLowerCase().includes(t)).length;
  if(terms[0]) list.sort((a,b)=>rank(b)-rank(a));
  dialog.querySelector('[role=status]').textContent=terms[0]?list.length+' result'+(list.length===1?'':'s'):'Quick links';
  $('matches').scrollTop=0;
  $('matches').innerHTML=list.slice(0,terms[0]?list.length:5).map(c=>
    `<a href="${esc(c.url)}"><small>${esc(c.label)}</small><span${reportLanguage(c.title)}>${esc(c.title)}</span></a>`).join('');
}
function indexIssue(feed,issue){
  if(reportIndex.get(feed)?.date===issue.date) return;
  const reports=[];
  reportIndex.set(feed,{date:issue.date,rows:reports});
  for(const g of issue.communities || []){
    const name=g.project==='InferenceX'?'InferenceX InferenceMAX':g.project;
    if(g.trending)reports.push({label:name+' · '+dateLabel(issue.date),title:'Trending models · top five',
      url:'#'+feed+'/'+issue.date+'/'+projectSlug(g.project),
      text:[name,'trending models top five',g.note,...g.trending.models.slice(0,5)].join(' ').toLowerCase()});
    for(const a of g.articles){
      const chart=a.chart;
      const terms=[briefs[feed].title,briefs[feed].label,name,projectSlug(g.project),a.family,a.title,a.status,a.body,a.implication,a.sourceDate,
        chart?.label,chart?.unit,...(chart?.rows.flat() || []),...a.refs.map(([label])=>label)];
      reports.push({label:briefs[feed].title+' · '+g.project+' · '+dateLabel(issue.date),title:a.title,
        url:'#'+feed+'/'+issue.date+'/'+slug(a.id),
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
  $('find').onclick=()=>{
    fitSearch();
    window.visualViewport?.addEventListener('resize',fitSearch);
    window.visualViewport?.addEventListener('scroll',fitSearch);
    $('find').focus({preventScroll:true});
    query.value=''; match(); dialog.showModal(); query.focus();
    for(const feed of Object.keys(briefs)){
      if(reportIndex.has(feed)) continue;
      issueDates(feed).then(dates=>readIssue(feed,dates[0])).then(data=>{
        if(!reportIndex.has(feed)) indexIssue(feed,data);
      }).catch(()=>{ /* Courses and the other feed remain searchable offline. */ });
    }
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
route();
window.addEventListener('hashchange',()=>{if(dialog.open) dialog.close();route();});
