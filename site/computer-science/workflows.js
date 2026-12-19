// A path is a reading order, not necessarily a serial execution trace.
// Stable lesson IDs keep old bookmarks, practice links and local progress valid.
const maps = {
  vllm: [
    ['One request','Where do the first 64 ms go?', 'vLLM 0.35.0 · V1',
      [['engine-01','Submit','MessageSquare'],['engine-02','Schedule','Rows3'],['engine-04','Reuse','GitBranch'],['engine-03','Map KV','Grid2X2'],['engine-05','Sample','Cpu']]],
    ['GPU execution','Which work can the engine avoid?', 'Scheduling decisions',
      [['engine-02','Batch','Rows3'],['engine-06','Replay','RotateCcw'],['engine-05','Sample','Cpu'],['engine-08','Verify','Check']]],
    ['Ray serving','Can eight free GPUs serve two replicas?', 'Ray 2.61.0 · Serving',
      [['engine-07','Shard','Split'],['ray-03','Place','Boxes'],['ray-04','Serve','ServerCog'],['ray-05','Route','Waypoints'],['ray-06','Scale','Network']]],
    ['Service quality','Why did p99 rise while the median stayed flat?', 'Request timings',
      [['engine-01','Time','Timer'],['engine-09','Filter','ListFilter'],['engine-10','Find p99','ChartNoAxesCombined']]],
    ['Recovery','What survives a failed worker?', 'Ray · Data and training',
      [['ray-01','Limit work','SlidersHorizontal'],['ray-02','Retry','History'],['ray-07','Resume','HardDrive']]]
  ],
  course: [
    ['Prompt reuse','How much of the second prompt can we reuse?', 'SGLang · Prompt reuse',
      [['radix','Match','GitBranch'],['advanced-03','Size KV','Database'],['batch','Batch','Rows3'],['advanced-04','Draft','Check']]],
    ['From scratch','What does a single request ask the server to do?', 'Original video series',
      [['cp-0','Evidence','Files'],['cp-1','Deploy','ServerCog'],['cp-2','Prefill','Cpu'],['cp-3','Decode','Rows3']]],
    ['Measure & ship','Did the GPU get faster, or did we give it less work?', 'Profiling and release',
      [['cp-4','Transfer','Cable'],['cp-5','Profile','Gauge'],['advanced-02','Tokenize','Binary'],['advanced-01','Migrate','Settings'],['serve','Retest','Timer']]]
  ],
  notes: [
    ['GPU execution','How does a warp turn memory reads into a matrix product?', 'GPU execution',
      [['warp','Warp','Rows3'],['hbm','Load','MemoryStick'],['tensor','Multiply','Grid2X2'],['flash','Tile','Layers'],['profile','Measure','Gauge']]],
    ['KV memory','Which bytes can a second request reuse?', 'Memory path',
      [['kv','Size KV','Database'],['paged','Map','Grid2X2'],['radix','Match','GitBranch'],['tier','Restore','HardDrive']]],
    ['Inference','What makes an answer arrive sooner?', 'Serving path',
      [['serve','Baseline','Timer'],['batch','Batch','Rows3'],['pd','Transfer','Cable'],['speculate','Verify','Check']]],
    ['GPU evidence','What can we tell from a GPU trace?', 'Public measurements',
      [['trace','Timeline','Activity'],['stream','HBM','MemoryStick'],['interference','Overlap','Combine'],['fabric','NCCL','Network']]]
  ]
};
const icon = key => '<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+courseIcons[key]+'</svg>';
const measuredViews = ['trace','stream','interference','fabric'];
function stageInfo(key){
  const u=unitMap.get(key);
  if(u) return [u.title,u.url,'#lab/'+key];
  if(key.startsWith('cp-')){
    const i=Number(key.slice(3));
    return [series[i][3],chapters+series[i][4]+'.html','#lab/'+key];
  }
  if(measuredViews.includes(key))return ['Finding bottlenecks with Roofline','#notes/profile','#lab/note-profile'];
  return [lessonMap.get(key).title,'#notes/'+key,'#lab/note-'+key];
}
function locationOfStage(page,key) {
  for(const [i,row] of maps[page].entries()){
    const j=row[3].findIndex(n=>n[0]===key);
    if(j>=0)return '#'+page+'/map/'+i+'-'+j;
  }
  return '#'+page;
}
function stageLinks(key,originTag){
  const [,href,lab]=stageInfo(key);
  const origin=key.startsWith('cp-')?'Textbook chapter':lessonMap.has(key)||measuredViews.includes(key)?'Read note':'Read lesson';
  const reading=href.startsWith('#')?href+originTag:href;
  return '<div class="flow-links"><a href="'+reading+'">'+origin+icon('ArrowRight')+'</a><a href="'+lab+originTag+'">Practice'+icon('ArrowRight')+'</a></div>';
}
// Shared notes can be part of several paths. Only accept real, matching origins.
function returnToMap(tag,page,id) {
  const m=/^via-(vllm|course|notes)-(\d+)-(\d+)$/.exec(tag);
  if(!m)return;
  const [,origin,i,j]=m;
  const key=maps[origin][i]?.[3][j]?.[0];
  if(!key||!stageInfo(key).slice(1).includes('#'+page+'/'+id))return;
  return {url:'#'+origin+'/map/'+i+'-'+j,label:pages[origin]+' · '+maps[origin][i][0]};
}
function mountMap(page,host,position='0-0'){
  const plans=maps[page], params=/^(\d+)-(\d+)$/.exec(position);
  let lane=Number(params?.[1]||0), step=Number(params?.[2]||0);
  if(!plans[lane]?.[3][step]){lane=0;step=0;}
  let timer;
  const save=()=>history.replaceState(null,'','#'+page+'/map/'+lane+'-'+step);
  host.className='workflow';
  host.innerHTML='<nav class="lanes" aria-label="Learning paths">'+plans.map((row,i)=>
    '<button type="button" data-lane="'+i+'">'+row[0]+'</button>').join('')+
    '</nav><div class="flow-question"><h2></h2><div class="transport"></div></div>'+
    '<div class="stations" role="group" aria-label="Workflow steps"></div><div class="focus-stage"></div>';
  const find=q=>host.querySelector(q);
  const stations=find('.stations'), panel=find('.focus-stage');
  panel.setAttribute('aria-live','polite');
  const controls=find('.transport');
  function tool(name,glyph,fn){
    const b=document.createElement('button');
    b.type='button';b.onclick=fn;controls.append(b);
    b.title=name;b.setAttribute('aria-label',name);b.innerHTML=icon(glyph);return b;
  }
  const prev=tool('Previous step','ArrowLeft',()=>change(step-1));
  const play=tool('Play workflow','Play',()=>{
    if(timer)return stop();
    if(step===plans[lane][3].length-1)change(0);
    play.title='Pause workflow';play.setAttribute('aria-label',play.title);play.innerHTML=icon('Pause');
    timer=setInterval(()=>{
      if(document.hidden||!host.isConnected||host.closest('[hidden]'))return stop();
      change(step+1,true);
    },5200);
  });
  const next=tool('Next step','ArrowRight',()=>change(step+1));
  function stop(){
    clearInterval(timer);timer=null;
    play.title='Play workflow';play.setAttribute('aria-label',play.title);play.innerHTML=icon('Play');
  }
  function change(index,auto=false,write=true){
    const nodes=plans[lane][3];
    if(!auto||index===nodes.length-1)stop();
    step=index;
    if(write)save();
    const key=nodes[step][0];
    prev.disabled=step===0;next.disabled=step===nodes.length-1;
    [...stations.children].forEach((node,j)=>{
      node.setAttribute('aria-pressed',String(j===step));
      node.classList.toggle('passed',j<step);
    });
    panel.dataset.step=key;
    panel.innerHTML='';
    const links=stageLinks(key,'/via-'+page+'-'+lane+'-'+step);
    if(measuredViews.includes(key)){
      renderControl(panel,gpuControls,key);
      panel.insertAdjacentHTML('beforeend',links);
    }else{
      const [title]=stageInfo(key);
      panel.innerHTML='<div class="stage-copy"><div class="stage-label">'+plans[lane][2]+' · '+pad(step+1)+' / '+pad(nodes.length)+'</div>'+
        '<h3>'+esc(title)+'</h3><p></p>'+links+'</div><div class="experiment"></div>';
      mountExample(panel.querySelector('.experiment'),key,panel.querySelector('.stage-copy p'));
    }
    panel.onpointerdown=stop;
    panel.onkeydown=stop;
  }
  function select(i,j,write){
    lane=i;
    const [,question,,nodes]=plans[i];
    host.querySelectorAll('.lanes button').forEach((btn,n)=>btn.setAttribute('aria-pressed',String(n===lane)));
    find('h2').textContent=question;
    stations.dataset.count=nodes.length;
    stations.innerHTML=nodes.map(([id,label,glyph],k)=>
      '<button type="button" title="'+esc(stageInfo(id)[0])+'"><span>'+icon(glyph)+'</span><b>'+label+'</b>'+
      (k===nodes.length-1?'':'<i>'+icon('ArrowRight')+'</i>')+'</button>').join('');
    [...stations.children].forEach((btn,k)=>btn.onclick=()=>change(k));
    change(j,false,write);
  }
  host.querySelectorAll('.lanes button').forEach((btn,i)=>btn.onclick=()=>select(i,0,true));
  select(lane,step,false);
  return stop;
}
function lessonExperiment(target,id) {
  const box=document.createElement('section');
  box.className='inline-figure';
  box.innerHTML='<div class="experiment"></div><p class="figure-reading"></p>';
  target.after(box);
  mountExample(box.firstElementChild,id,box.lastElementChild);
}
