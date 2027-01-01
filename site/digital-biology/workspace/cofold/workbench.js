"use strict";
const $=id=>document.getElementById(id);
const initialParams=new URLSearchParams(location.search);
function element(tag, text, className) { const e=document.createElement(tag); if(text!==undefined)e.textContent=text; if(className)e.className=className; return e; }
function download(name, text, type="application/json") { const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
function updateSelect(id,choices){const select=$(id),current=select.value;select.replaceChildren();for(const[value,label]of choices){const option=element("option",label);option.value=value;select.append(option);}if(choices.some(([v])=>v===current))select.value=current;}
const sliders=["seeds","samples","recycles","steps","loops","highsteps"];
function budget(){const values=Object.fromEntries(sliders.map(id=>[id,Number($(id).value)]));$("highsteps").max=String(values.steps);if(values.highsteps>values.steps){$("highsteps").value=String(values.steps);values.highsteps=values.steps;}for(const id of sliders)$(id+"-value").textContent=String(values[id]);const n=values.seeds*values.samples;$("budget-candidates").textContent=String(n);$("budget-formula").textContent=`${values.seeds} seeds × ${values.samples} samples = ${n} 个候选。假定同一 seed 的样本共享一份主干输出。`;const counts=$("budget-counts");counts.replaceChildren();for(const [label,count]of[["Trunk 总 pass",values.seeds*values.recycles],["Denoiser（每 step 一次假设）",n*values.steps],["Token core 总 pass",n*(values.steps+values.highsteps*(values.loops-1))]]){const box=element("div");box.append(element("strong",count.toLocaleString()),element("span",label));counts.append(box);}}
sliders.forEach(id=>$(id).addEventListener("input",budget));$("quick-budget").addEventListener("click",()=>{for(const [id,value]of Object.entries({seeds:2,samples:2,recycles:3,steps:40,loops:1,highsteps:8}))$(id).value=String(value);budget();});
budget();
function syncURL(tab){
  const params=new URLSearchParams(location.search);
  params.delete("case");params.delete("tab");
  if(tab!=="compare")params.set("tab",tab);
  if($("suite").value && $("left-model").value && $("right-model").value){
    for(const k of ["benchmark","a","b","input","cut","pair","c"])params.delete(k);
    const bench=$("suite").value;
    if(bench!=="arena")params.set("benchmark",bench);
    if(bench!=="arena" || $("left-model").value!=="ofold_high" || $("right-model").value!=="opendde2"){
      params.set("a",$("left-model").value);params.set("b",$("right-model").value);
    }
    if(!$("mode-wrap").hidden){
      if($("paired-mode").value!=="msa")params.set("input",$("paired-mode").value);
      if($("threshold").value!=="0.49")params.set("cut",$("threshold").value);
    }
    if($("third-panel").open)params.set("c",$("third-model").value);
  }
  if(tab==="structures"&&window.currentCase)params.set("case",window.currentCase);
  const q=params.toString();
  history.replaceState(null,"",location.pathname+(q?"?"+q:""));
}
function setTab(tab,id) {
  if(!["compare","structures","budget","benchmarks"].includes(tab))tab="compare";
  for(const b of document.querySelectorAll(".tabs button")){
    const active=b.dataset.tab===tab;
    b.classList.toggle("active",active);
    if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  }
  for(const panel of document.querySelectorAll("main > .tab-panel")){
    panel.classList.toggle("active",panel.id===tab);
    panel.hidden=panel.id!==tab;
  }
  if(tab==="structures")window.showStructures(id);
  syncURL(tab);
  window.scrollTo(0,0);
}
for(const b of document.querySelectorAll(".tabs button"))b.onclick=()=>setTab(b.dataset.tab);

function fillBenchmarks(arena,fold){
  let dates={};
  function drawTable(){
    const mode=$("source-mode").value;
    const models=arena.models.map((id,i)=>{
      const points=arena.rows.map(row=>row[mode][i]).filter(Number.isFinite);
      const mean=points.length?points.reduce((s,x)=>s+x,0)/points.length:0;
      return {id,points,mean};
    }).filter(m=>m.points.length).sort((a,b)=>b.mean-a.mean);
    $("source-n").textContent=`${models.length} 个版本 · 抗体–抗原 · ${arena.start} 至 ${arena.end}`;
    const parent=$("source-list");parent.replaceChildren();
    for(const {id,points,mean} of models){
      const other=models.find(m=>m.id!==id);
      const a=element("a",arena.names[id]);
      a.href="?"+new URLSearchParams({a:id,b:other.id,input:mode});
      const row=element("tr"),cell=element("td");cell.append(a);
      row.append(cell,element("td",mean.toFixed(4)),element("td",String(points.length)),element("td",dates[id]||"—"));
      for(const cut of [.23,.49,.80]){
        const n=points.filter(x=>x>=cut).length;
        row.append(element("td",(100*n/points.length).toFixed(1)+"%"));
      }
      parent.append(row);
    }
  }
  $("source-mode").onchange=drawTable;
  drawTable();
  fetch("data/cutoffs.json").then(r=>r.json()).then(d=>{dates=d;drawTable();}).catch(()=>{});
  for(const task of fold.tasks){
    const a=element("a");a.href="?"+new URLSearchParams({benchmark:task.id,a:"AlphaFold 3",b:"Protenix"});
    a.append(element("strong",task.label+" →"),element("span",task.shared+" / "+task.n+" 个界面"));
    $("source-fold").append(a);
  }
}
