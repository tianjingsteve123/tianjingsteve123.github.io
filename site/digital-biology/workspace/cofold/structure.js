"use strict";
(() => {
  const allowed = new Set(["1CKA","1CWA","1LMB","2PTC","3PTB","8VTD","9GVN","9LAD","9PI9","9PUO"]);
  const palette = ["#91c9b3","#d3b18c","#8caebb","#c8d5a7","#b8afd0","#d5a193","#b0c6b0"];
  const water = new Set(["HOH","WAT","DOD","H2O"]);
  const view = $("structure-view");
  let manifest, engine, scene, active, pending, request=0;

  function loadScript(path) {
    return new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src=path;
      tag.onload=resolve;
      tag.onerror=()=>reject(new Error("无法加载 3D 查看器，请刷新页面。"));
      document.head.appendChild(tag);
    });
  }
  async function loadScene() {
    if (!window.$3Dmol) await loadScript("vendor/3dmol-2.5.3/3Dmol-min.js");
    if (!window.MolecularScene) await loadScript("molecular-viewer.js");
    const canvas=document.createElement("canvas");
    if (!canvas.getContext("webgl2") && !canvas.getContext("webgl"))
      throw new Error("浏览器未启用 WebGL。仍可查看实验结构信息与近邻距离。");
    const viewer=new window.MolecularScene($("molecular-viewer"),{
      onStatus:msg=>$("engine-status").textContent=msg,
      onSurface:msg=>$("surface-status").textContent=msg,
      onPick:showPicks
    });
    window.molecularScene=viewer;
    return viewer;
  }
  async function readManifest() {
    const response=await fetch("data/cases.json");
    if (!response.ok) throw new Error("无法载入结构清单，请刷新页面。");
    const data=await response.json();
    const cases=new Map(data.cases.filter(m=>allowed.has(m.id)).map(m=>[m.id,m]));
    if (cases.size!==allowed.size) throw new Error("实验结构清单不完整。");
    $("library-count").textContent=cases.size+" 套公开实验结构";
    const nav=$("case-nav");
    nav.replaceChildren();
    for (const m of cases.values()) {
      const btn=element("button");
      btn.dataset.case=m.id;
      btn.title=m.title;
      btn.append(element("span",m.label),element("small",m.id));
      btn.onclick=()=>window.showStructures(m.id);
      nav.append(btn);
    }
    return cases;
  }
  // Mirror the curated PDB selection: first model, occupied non-water atoms,
  // highest occupancy per site, then prefer blank and A alternate locations.
  function parsePDB(text) {
    const selected=new Map();
    let model=false;
    for(const line of text.split(/\r?\n/)) {
      const group=line.slice(0,6).trim();
      if(group==="ENDMDL" || (group==="MODEL" && model)) break;
      if(group==="MODEL") model=true;
      if(group!=="ATOM" && group!=="HETATM") continue;
      const resname=line.slice(17,20).trim();
      const occupancy=Number(line.slice(54,60).trim()||1);
      if(water.has(resname)||occupancy<=0) continue;
      const chain=line[21].trim(), resseq=line.slice(22,26).trim(), icode=line[26].trim();
      const name=line.slice(12,16).trim(), sym=line.slice(76,78).trim().toUpperCase();
      const xyz=[30,38,46].map(i=>Number(line.slice(i,i+8)));
      if(!sym || !xyz.every(Number.isFinite)) throw new Error("实验坐标格式有误。");
      const key=[chain,resseq,icode,resname,name,sym].join("|");
      const alt=line[16].trim(), rank=alt===""?2:alt==="A"?1:0;
      const prev=selected.get(key);
      if(!prev || occupancy>prev.occupancy || (occupancy===prev.occupancy && rank>prev.rank))
        selected.set(key,{chain,resseq,icode,resname,name,element:sym,group,xyz,occupancy,rank});
    }
    return [...selected.values()];
  }
  async function readLayer(m) {
    const filename=m.id+".pdb";
    const r=await fetch("data/"+filename);
    if(!r.ok)throw new Error("无法载入 "+m.id+"，请选择其他案例或重试。");
    const bytes=await r.arrayBuffer();
    if(window.crypto?.subtle) {
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
      if(hash!==m.sha256)throw new Error("坐标文件校验失败。");
    }
    const text=new TextDecoder().decode(bytes);
    const atoms=parsePDB(text);
    if(atoms.length!==m.atoms) throw new Error("坐标与实验结构清单不一致。");
    return {id:"reference",reference:true,filename,text,atoms,meta:m};
  }
  function showPicks(atoms,distance) {
    const labels=atoms.map(a=>a.chain+":"+a.properties.sourceResidue+a.properties.sourceIcode+" "+a.resn+" "+a.atom);
    const measurement=distance==null?"":" · "+distance.toFixed(3)+" Å";
    $("near-current").textContent=labels.join(" ↔ ")+measurement;
    $("atom-readout").textContent=atoms.map((a,i)=>labels[i]+" ("+[a.x,a.y,a.z].map(n=>n.toFixed(2)).join(", ")+") Å").join(" ↔ ")+measurement || "点击原子查看链、残基和坐标。";
    const picked=atoms.map(a=>a.properties.sourceKey.split("|").slice(0,4).join("|"));
    for(const b of $("near-list").children)b.setAttribute("aria-pressed",picked.includes(b.dataset.residue));
  }
  function residue(k){return k[0]+":"+k[3]+" "+k[1]+k[2];}
  function showMeta(m){
    const nav=$("case-nav");
    for(const btn of nav.children){
      const selected=btn.dataset.case===m.id;
      btn.setAttribute("aria-pressed",selected);
      if(selected)nav.scrollLeft=btn.offsetLeft-nav.children[0].offsetLeft-(nav.clientWidth-btn.offsetWidth)/2;
    }
    $("case-name").textContent=m.title;
    $("structure-title").textContent=m.id+" · "+m.title;
    $("reference-name").textContent=m.atoms.toLocaleString()+" 个原子 · "+m.heavy_atoms.toLocaleString()+" 个重原子";
    $("case-source").href="https://www.rcsb.org/structure/"+m.id;
    $("case-source").textContent="RCSB "+m.id+" · "+m.resolution.toFixed(2)+" Å ↗";
    $("structure-detail").textContent="距离小于 5 Å 的界面残基对共 "+m.interface_residue_pairs+" 对。";
    $("case-chains").textContent=m.chains;
    $("case-question").textContent=m.question;
    $("case-note").textContent=m.note;
    $("near-title").textContent="5 Å 内 · "+m.neighbors.length+" 个邻近残基";
    $("near-current").textContent="";
    const list=$("near-list");
    list.replaceChildren();
    list.scrollTop=0;
    for(const pair of m.neighbors) {
      const b=element("button");
      b.dataset.residue=pair.host.slice(0,4).join("|");
      b.append(element("span",residue(pair.host)),element("span",pair.distance.toFixed(2)+" Å"));
      b.title=residue(pair.host)+" "+pair.host[4]+" ↔ "+residue(pair.guest)+" "+pair.guest[4];
      b.onclick=()=>{
        if(!scene || !active) {
          $("near-current").textContent=b.title+" · "+pair.distance.toFixed(3)+" Å";
          return;
        }
        showAll();
        scene.focusPair(pair);
        if(innerWidth<=720)view.scrollIntoView({block:"start"});
      };
      list.append(b);
    }
    window.updateCaseBadge();
  }
  window.updateCaseBadge=function(){
    const board=window.currentArena, badge=$("paired-badge");
    const r=board?.rows.find(v=>v.pdb===window.currentCase);
    badge.hidden=!r;
    if(r)badge.replaceChildren(element("strong",(board.historical?"Arena 历史 · ":"Arena · ")+(board.mode==="msa"?"MSA":"无 MSA")),
      element("span",board.A+"　"+r.a.toFixed(4)),element("span",board.B+"　"+r.b.toFixed(4)),
      element("span","公开 DockQ · 仅展示实验坐标"));
  };
  function draw(){
    if(!active||!scene||$("structures").hidden)return;
    if(!["rep-ribbon","rep-stick","rep-sphere","rep-surface"].some(id=>$(id).checked))$("rep-ribbon").checked=true;
    const opts={
      ribbon:$("rep-ribbon").checked,stick:$("rep-stick").checked,sphere:$("rep-sphere").checked,
      surface:$("rep-surface").checked,surfaceType:$("surface-type").value,color:$("color-mode").value,
      hydrogens:$("show-hydrogens").checked,active:"reference",chain:$("chain-filter").value,
      component:$("component-filter").value,guest:active.meta,measure:$("measure-mode").checked
    };
    if (!opts.surface)$("surface-status").textContent="表面仅针对当前结构与所选范围生成。";
    const counts=scene.update([active],opts);
    $("focus-selection").disabled=!counts.shown;
    if(!counts.shown)$("engine-status").textContent="所选链中没有该组分，请更改选择。";
  }
  function showAll(){
    $("chain-filter").value=$("component-filter").value="all";
    for(const id of ["rep-stick","rep-sphere","rep-surface"])$(id).checked=false;
    $("rep-ribbon").checked=true;
    scene?.clearPicks(false);
    draw();
  }
  function populateControls(atoms) {
    const chains=[...new Set(atoms.map(a=>a.chain))].sort();
    const comps=new Map();
    for(const a of atoms){
      if(a.group!=="HETATM")continue;
      const id="residue:"+JSON.stringify([a.chain,a.resseq,a.resname,a.icode]);
      comps.set(id,a.chain+":"+a.resseq+a.icode+" "+a.resname);
    }
    updateSelect("chain-filter",[["all","全部链"],...chains.map(c=>[c,"Chain "+c])]);
    updateSelect("component-filter",[["all","全部原子"],["polymer","ATOM 记录"],["hetero","HETATM 组分"],...comps]);
    $("chain-legend").replaceChildren(...chains.map((c,i)=>{
      const span=element("span","Chain "+c);
      span.style.setProperty("--chain-color",palette[i%palette.length]);return span;
    }));
    $("color-mode").value="chain";$("surface-type").value="SAS";
    $("show-hydrogens").checked=$("measure-mode").checked=false;
  }
  $("back-compare").onclick=()=>setTab("compare");
  $("focus-guest").onclick=()=>{if(active&&scene){showAll();scene.focusInterface(active.meta);if(innerWidth<=720)view.scrollIntoView({block:"start"});}};
  $("reset-view").onclick=()=>{showAll();scene?.reset();};
  $("focus-selection").onclick=()=>scene?.focusSelection();
  $("clear-picks").onclick=()=>scene?.clearPicks();
  $("export-view").onclick=()=>{
    if(!scene||!active)return;
    const a=element("a");a.download=active.meta.id+".png";a.href=scene.exportPng();a.click();
  };
  for(const id of ["rep-ribbon","rep-stick","rep-sphere","rep-surface","surface-type","color-mode","show-hydrogens","chain-filter","component-filter","measure-mode"]){
    $(id).onchange=()=>{if(id!=="measure-mode")scene?.clearPicks(false);draw();};
  }
  window.openCase=function(id){
    pending=id;
    setTab("structures");
    window.scrollTo(0,0);
  };
  window.showStructures=async function(id){
    const target=String(pending||id||window.currentCase||"1CKA").toUpperCase();
    pending=null;
    const n=++request;
    if(active && active.meta.id===target){
      scene.viewer.resize();scene.viewer.render();return;
    }
    active=null;
    const message=$("viewer-empty");
    message.hidden=false;message.textContent="正在载入实验结构…";
    view.dataset.unavailable="true";$("focus-guest").disabled=true;
    try{
      const cases=await (manifest ||= readManifest().catch(e=>{manifest=null;throw e;}));
      if(n!==request||$("structures").hidden)return;
      const m=cases.get(target)||cases.get("1CKA");
      window.currentCase=m.id;
      showMeta(m);syncURL("structures");
      const [viewer,layer]=await Promise.all([engine ||= loadScene().catch(e=>{engine=null;throw e;}),readLayer(m)]);
      if(n!==request||$("structures").hidden)return;
      scene=viewer;active=layer;
      delete view.dataset.unavailable;
      populateControls(layer.atoms);
      showAll();scene.reset();
      message.hidden=true;$("focus-guest").disabled=false;
    }catch(e){
      if(n!==request)return;
      active=null;
      message.textContent=e.message;
    }
  };
})();
