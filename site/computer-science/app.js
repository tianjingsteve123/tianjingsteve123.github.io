'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[s]);
const num = (n,d=2) => n.toLocaleString('en-US', {maximumFractionDigits:d});
const pad = n => String(n).padStart(2,'0');
const src = pairs => (pairs || []).map(([title,url]) => /^https:\/\/[^\s]+$/.test(url)
  ? `<a rel="noopener noreferrer" href="${esc(url)}" target="_blank">${esc(title)} ↗</a>` : '').join('');
const chapters = 'https://zero-to-sglang.datawhale.cc/ch/';
const series = [
  ['0.1','11/02','03:08','编码伦理与开源精神','part0/Part0-编码伦理与开源精神','为一次性能结论写出来源、版本、测量范围和局限。',['profile']],
  ['0.2','11/06','06:25','SGLang 零基础部署教程','part0/Part0-部署你的第一个SGLang服务','将模型绑定到本机，完成一次请求和一组可复验的在线压测。',['serve']],
  ['I','11/10','16:34','大模型推理原理一次讲透','part1/第2章_推理入门','跟随一批输入，辨认 prefill、decode 的矩阵形状和 SM 调度粒度。',['warp','hbm','tensor']],
  ['II','11/13','36:29','KV Cache、连续批处理、RadixAttention 与投机解码','part2/第1章_mini-sglang：推理引擎长什么样','把物理分页和逻辑前缀匹配分开验证，比较首 token 延迟与后续生成间隔。',['kv','paged','radix','batch','speculate']],
  ['III','11/18','20:57','高级推理技术','part3/第1章_注意力后端','用同一请求比较分块注意力、跨层恢复、跨机传输的字节量。',['flash','pd','tier']],
  ['IV','11/19','12:07','如何为 SGLang 做贡献','part4/第3章_SGLangPR工作流','准备最小复现、正确性测试与性能差异，给出可审查的变更说明。',['profile']]
];
const lessonMap = new Map([...gpuLessons,...inferenceLessons].map(l => [l.id,l]));
const groups = [
  ['部署与 GPU 基础',['serve','warp','hbm','tensor']],
  ['KV 与注意力',['kv','paged','radix','flash']],
  ['调度与系统性能',['batch','pd','tier','speculate','profile']]
];
const order = groups.flatMap(g => g[1]);
const labLink = id => ['warp','hbm','tensor'].includes(id) ? '#lab/warp' : '#lab/kv';
const chapterLink = id => `<a href="#notes/${id}">${esc(lessonMap.get(id).title)} →</a>`;
const key = 'tz.cs.sglang.v1';
let done = [];
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if(Array.isArray(saved)) done = series.map((_,i)=>i).filter(i=>saved.includes(i));
} catch {}
function updateProgress() {
  $('progress').textContent = `已学 ${done.length} / ${series.length} 集`;
}
function renderCourse() {
  updateProgress();
  $('episodes').innerHTML = series.map(([part,date,time,title,path,task,ids],i) => `
    <article class="episode" id="episode${i}">
      <div><span class="kicker">PART ${part}</span><div class="stamp">${date} · ${time}</div></div>
      <div><h2>${title}</h2><p>${task}</p>
        <div class="sources"><a href="${chapters}${path}.html">阅读教材 ↗</a>${ids.map(chapterLink).join('')}</div>
      </div>
      <label class="check"><input type="checkbox" value="${i}" ${done.includes(i)?'checked':''}> 已学</label>
    </article>`).join('');
}
$('episodes').addEventListener('change', e => {
  const id = Number(e.target.value);
  done = done.filter(i => i!==id);
  if(e.target.checked) done.push(id);
  updateProgress();
  try { localStorage.setItem(key,JSON.stringify(done)); }
  catch { $('progress').textContent += ' · 本次有效'; }
});
function renderLesson(id) {
  if(!lessonMap.has(id)) id = order[0];
  const lesson = lessonMap.get(id), i = order.indexOf(id);
  const links = groups.map(([g,ids]) => `<h3>${g}</h3>`+ids.map(k =>
    `<a href="#notes/${k}" ${k===id?'aria-current="page"':''}><span>${pad(order.indexOf(k)+1)}</span>${esc(lessonMap.get(k).title)}</a>`).join('')).join('');
  $('toc').innerHTML = `<div class="contents">${links}</div><label class="smallToc">跳转至章节<select id="choose">${order.map((k,j)=>`<option value="${k}" ${k===id?'selected':''}>${pad(j+1)} · ${esc(lessonMap.get(k).title)}</option>`).join('')}</select></label>`;
  $('choose').onchange = e => { location.hash = 'notes/'+e.target.value; };
  $('chapter').innerHTML = `<div class="kicker">LESSON ${pad(i+1)} / ${order.length}</div>
    <h2>${esc(lesson.title)}</h2><p class="lead">${esc(lesson.subtitle)}</p>
    <h3>原理</h3><p>${esc(lesson.concept)}</p>
    <h3>动手验证</h3><p>${esc(lesson.procedure)}</p>
    <div class="code"><div class="row"><span>复现实验 · 待本机运行</span><button id="copyCode">复制代码</button></div>
      <pre tabindex="0"><code id="sample">${esc(lesson.code)}</code></pre></div>
    <h3>预期与判断</h3><p>${esc(lesson.check)}</p>
    <div class="sources">${src(lesson.refs)}<a href="${labLink(id)}">交互实验 →</a></div>
    <div class="turn row"><a href="${i?'#notes/'+order[i-1]:'#course'}">← ${i?'上一节':'配套课程'}</a><a href="${i+1<order.length?'#notes/'+order[i+1]:'#course'}">${i+1<order.length?'下一节':'配套课程'} →</a></div>`;
  $('copyCode').onclick = async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(lesson.code); b.textContent='已复制'; }
    catch { const r=document.createRange(); r.selectNodeContents($('sample')); const s=getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent='已选中，请手动复制'; }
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
      <div class="kicker">每日一课 · ${episode?'SGLang '+episode[0]:'SYSTEMS'}</div>
      <h2>${esc(l.title)}</h2><p>${esc(l.body)}</p>
      <p class="task"><b>试一试</b>　${esc(l.task)}</p>
      <div class="sources"><a class="button" href="#notes/${l.id}">推导与代码 →</a>${episode?`<a href="#course/${l.episode}">配套课程 ↗</a>`:''}${src(l.refs)}</div>
    </div>
    ${useWarp?`<div class="mini">
      <div class="row"><strong>WARP LOAD</strong><span>32 lanes · FP32</span></div>
      <div id="miniBytes"></div><div id="miniCells" aria-hidden="true"></div>
      <label>元素步长<select id="miniStride"><option>1</option><option>2</option><option>4</option><option>8</option></select></label>
      <a href="#lab/warp" id="openWarp">查看每个线程的地址 →</a>
    </div>`:`<div class="mini">
      <div class="row"><strong>KV CACHE</strong><span>32 层 · BF16 · 8K</span></div>
      <div id="miniBytes"></div>
      <div id="miniCells" aria-hidden="true"></div>
      <label>切换 KV 头数<select id="miniHeads" aria-label="切换 KV 头数"><option value="1">MQA · 1</option><option selected value="8">GQA · 8</option><option value="32">MHA · 32</option></select></label>
      <a href="#lab/kv" id="openScenario">带入显存与 PD 实验 →</a>
    </div>`}
  </aside>`;
}
function updateMini() {
  const h=Number($('miniHeads').value);
  $('miniBytes').innerHTML=`<b>${num(h/8,3)}</b> GiB <small>/ 请求</small>`;
  $('miniCells').innerHTML=Array.from({length:32},(_,i)=>`<i class="${i<h?'on':''}"></i>`).join('');
}
function renderItem(e,i) {
  return `<details class="event" ${i===0?'open':''}><summary>
    <span class="number">${pad(i+1)}</span>
    <span class="eventTitle"><span class="meta">${esc(e.tag)}　·　${esc(e.company)}</span><strong>${esc(e.title)}</strong></span>
    <span class="stamp">${esc(e.date)}</span>
    </summary><div class="inside">
      <p>${esc(e.fact)}</p><p><b>影响分析　</b>${esc(e.impact)}</p>
      <div class="sources">原文发布 ${esc(e.date)} ${src(e.refs)}</div>
    </div></details>`;
}
async function renderIssue(date) {
  if(!dates.length) return;
  const day = dates.includes(date) ? date : dates[0];
  const ticket = ++requestId;
  $('issueDate').value=day;
  if(!archive.has(day)) {
    $('report').textContent='正在载入 '+day+' 日报…';
    try {
      const result=await fetch('daily/'+day+'.json',{cache:'no-cache'});
      if(!result.ok) throw new Error('Missing issue');
      const data=await result.json();
      if(data.date!==day || !Array.isArray(data.events)||!Array.isArray(data.watch)) throw new Error('Invalid issue');
      archive.set(day,data);
    } catch {
      if(ticket===requestId) $('report').innerHTML='<p>这期内容暂时无法载入。可切换日期或<a href="daily/'+day+'.json">检查原始文件</a>。</p>';
      return;
    }
  }
  if(ticket!==requestId) return;
  const d=archive.get(day);
  $('issueDate').value=d.date;
  const sections = ['当日新增','较早补录'].map(group=>{
    const entries=d.events.filter(e=>e.kind===group);
    if(!entries.length) return group==='当日新增' ? '<p class="meta">本期无可列入的当日新增，核查范围见下方说明。</p>' : '';
    return `<h2 class="sectionTitle">${group}<span>${pad(entries.length)}</span></h2>`+entries.map((e,i)=>renderItem(e,group==='当日新增'?i:i+d.events.length-entries.length)).join('');
  }).join('');
  $('report').innerHTML=`<p class="lead">${esc(d.lead)}</p>
    <div class="meta">北京时间　${esc(d.start)} — ${esc(d.cutoff)}　·　核查截至 ${esc(d.cutoff)}</div>
    ${lessonCard(d.lesson)}
    <div class="digest"><div>${sections}</div>
    <aside class="watch"><h2 class="sectionTitle">下次验证</h2>${d.watch.map(x=>`<div><p>${esc(x.text)}</p><div class="sources">${src(x.refs)}</div></div>`).join('')}
    <details open><summary>核查范围与缺口</summary><p>${esc(d.scope)} ${esc(d.gap)}</p><p>原文日期沿用发布方当地日期，事件日期另注。下一期从 ${esc(d.cutoff)} 续查。</p></details></aside></div>`;
  if($('miniStride')) {
    const update=()=>{
      const count=warpModel({stride:Number($('miniStride').value),offset:0,active:32}).count;
      $('miniBytes').innerHTML=`<b>${count}</b> 扇区 <small>/ warp</small>`;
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
    o.innerHTML='<p class="panel">请按输入框范围填入正数。公共前缀可以为 0，不能超过请求长度。</p>';
    return;
  }
  const r=kvModel(input);
  o.innerHTML=`<div class="result">
    <div class="kicker">物理 KV 占用 · ${num(r.physical)} 页</div>
    <div class="primary">${size(r.cache)}</div>
    <progress aria-label="KV 预算使用比例" value="${Math.min(1,r.cache/(input.budget*GiB))}" max="1"></progress>
    <p class="${r.spare<0?'over':''}">${r.spare<0?'超出预算':'剩余可用'} ${size(Math.abs(r.spare))} · 已占 ${num(100*r.cache/(input.budget*GiB),1)}%</p>
    <dl>${metric('每 token',size(r.unit))}${metric('单请求有效 KV',size(r.one))}
    ${metric('前缀复用节省',size(r.saved))}${metric('尾页空闲空间',size(r.waste))}
    ${metric('共享完整页',num(r.shared))}${metric('单请求 PD 传输',num(r.ms,5)+' ms')}</dl></div>
    <div class="explain short"><b>复算页数</b><p>每条请求分配 ${num(r.pages)} 页，其中 ${num(r.shared)} 页可共享。共 ${num(r.shared)} + ${num(input.batch)} × (${num(r.pages)} − ${num(r.shared)}) = ${num(r.physical)} 页。</p>
    <b>传输时间</b><p>${num(r.one)} B ÷ (${num(input.link,6)} × 10⁹ B/s)，假设链路独占且无重叠。连续批处理可能改变排队和带宽分配。</p></div>`;
}
function drawWarp() {
  const input=readForm($('warpForm')), r=warpModel(input);
  $('activeN').textContent=input.active;
  const rows=Array.from(r.sectors,([id,slots])=>`<div class="sector"><b>S${pad(id)}</b>${slots.map(lane=>
    lane===null?'<span></span>':`<span class="used" title="lane ${lane} · 偏移 ${input.offset+lane*4*input.stride} B">${pad(lane)}</span>`).join('')}</div>`).join('');
  $('warpOut').innerHTML=`<div class="result"><dl>
    ${metric('触及扇区',r.count+' × 32 B')+metric('有效读取',input.active*4+' B')+metric('覆盖字节',r.count*32+' B')+metric('有效字节占比',num(r.ratio,2)+'%')}</dl>
    <p>每行代表一个 32 B 扇区。蓝色格中的数字为线程编号，每格 4 B。省略完全未访问的扇区。</p>
    <div class="sectors">${rows}</div></div>
    <div class="panel flow"><h3>加载路径 · 以 Hopper 为例</h3>
    <div class="path"><b>HBM</b><span>⇄</span><b>L2</b><span>→</span><b>SM</b></div>
    <p>常规全局加载可经 L1 或绕过 L1 到寄存器。命中缓存时，数据无需再次从 HBM 读回。</p>
    <div class="path"><b>TMA</b><span>→</span><b>Shared</b><span>→</span><b>WGMMA</b></div>
    <p>矩阵分块可由 TMA 异步装入共享内存。等待数据可见后，4 个 warp 协作完成矩阵乘加，累加值保留在寄存器。两条路径可以在同一个 kernel 中共存。</p></div>`;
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
  $('issueDate').innerHTML=dates.map((d,i)=>`<option value="${esc(d)}">${esc(d)}${i?'':' · 最新'}</option>`).join('');
  renderIssue(location.hash.split('/')[1]);
}).catch(()=>{
  $('issueDate').innerHTML='<option>暂时不可用</option>';
  $('report').innerHTML='<p>日报未能载入。请刷新页面或查看<a href="issues.json">原始数据</a>，课程与实验室仍可使用。</p>';
});
