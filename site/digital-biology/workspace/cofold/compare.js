"use strict";
// Published targets are kept separate from uploads and geometric controls.
(() => {
  const names = {both:"共同达标",a:"仅 A 达标",b:"仅 B 达标",none:"均未达标"};
  let arena,fold,suite,mode,criterion,A,B,rows=[],filter="diff",page=0;
  const pageSize=5;
  const pct=n=>(100*n/rows.length).toFixed(1)+"%";
  function source(url,text){
    const a=element("a",text+" ↗"); a.href=url;a.target="_blank";a.rel="noreferrer";return a;
  }
  const presets={
    "mol-esm":["arena","mol1","esmfold2"],
    "protenix":["history","protenix1_21","protenix2"],
    "protenix-2025":["history","protenix1_25","protenix2"],
    "af3":["antibody_antigen","AlphaFold 3","Protenix"]
  };
  let historical=false, thirdRows=[];
  const archiveId="protenix2";
  const labelOf=id=>suite?id:arena.names[id]||arena.archive[id].name;
  const scoreOf=(r,id)=>id===archiveId?arena.archive[id].scores[r.key]?.[mode]:r[mode][arena.models.indexOf(id)];
  const inputMode=()=>suite?"paper":mode;
  function exportTable(name,data){
    const csv=data.map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(",")).join("\r\n");
    download(name+".csv","\ufeff"+csv,"text/csv;charset=utf-8");
  }
  function liveChoices(){
    return arena.models.filter((m,i)=>arena.rows.some(r=>Number.isFinite(r[mode][i]))).map(m=>[m,arena.names[m]]);
  }
  function choose(bench,a,b,input="msa",cut="0.49"){
    if(![...$("suite").options].some(o=>o.value===bench))bench="arena";
    $("suite").value=bench;
    $("paired-mode").value=input==="nomsa"?"nomsa":"msa";
    $("threshold").value=["0.23","0.49","0.80"].includes(cut)?cut:"0.49";
    setup(true,[a,b]);
  }
  function ranking(){
    const t=arena.tracking;
    const band=$("ranking");band.replaceChildren();
    $("ranking-meta").textContent=`原站更新 ${t.updated} · 数据核查 ${t.checked}　抗体–抗原 · ${t.targets} 个目标 · MSA · 按家族排位 · 平均 DockQ`;
    for(const r of t.rows){
      const btn=element("button");btn.dataset.rank=r.rank;btn.dataset.model=r.id;
      btn.append(element("small",String(r.rank).padStart(2,"0")),element("strong",r.name),element("span",r.mean_dockq.toFixed(3)));
      btn.title=`选为对照模型 · ${r.name} · n=${r.n} · 平均 DockQ ${r.mean_dockq.toFixed(5)} · 训练截止 ${r.trainingCutoff}`;
      btn.onclick=()=>{
        const current=$("left-model").value;
        const eligible=id=>id!==r.id && arena.models.includes(id) && arena.rows.some(v=>Number.isFinite(v[r.mode][arena.models.indexOf(id)]));
        const a=[current,$("right-model").value,...t.rows.map(x=>x.id),...arena.models].find(eligible);
        choose("arena",a,r.id,r.mode,$("threshold").value);
      };
      band.append(btn);
    }
    const changes=t.changes;
    if(!changes.baseline){
      const groups=[`上期 ${changes.previous}（${changes.old_n} 个目标）`];
      if(changes.entered.length)groups.push("新进 "+changes.entered.join("、"));
      if(changes.exited.length)groups.push("离榜 "+changes.exited.join("、"));
      for(const [m,x,y] of changes.moves)groups.push(`${m} ${x} → ${y}`);
      for(const pair of changes.changed_versions)groups.push("换版 "+pair.join(" → "));
      if(groups.length===1)groups.push("前五名次不变");
      $("rank-changes").textContent=groups.join("　");$("rank-changes").hidden=false;
    }
    $("ranking-export").onclick=()=>{
      const cols=["rank","id","name","lineage","org","trainingCutoff","release","n","mode","mean_dockq","success_0.23","success_0.49","success_0.80"];
      exportTable("arena-top5-"+t.updated,[[...cols,"window_start","window_end","protocol","source","verified","source_sha256"],
        ...t.rows.map(r=>[...cols.map(k=>r[k]),...t.window,t.protocol,t.source,t.checked,t.source_sha256])]);
    };
  }
  function setup(reset=false,pair=[]){
    const bench=$("suite").value;
    suite=fold.tasks.find(t=>t.id===bench);
    mode=$("paired-mode").value;
    const choices=suite?fold.models.map(m=>[m,m]):liveChoices();
    if(bench==="history")choices.push([archiveId,"Protenix-v2 · 历史"]);
    ["left-model","right-model"].forEach((id,i)=>{
      const fallback=suite?fold.models[i]:bench==="history"?presets.protenix[i+1]:["ofold_high","opendde2"][i];
      const intended=reset?pair[i]:$(id).value;
      updateSelect(id,choices);
      $(id).value=choices.some(([v])=>v===intended)?intended:fallback;
    });
    $("mode-wrap").hidden=$("threshold-wrap").hidden=Boolean(suite);
    $("leaderboard").hidden=Boolean(suite)||bench==="history";
    $("rna-story").textContent=suite?"回到抗体配对  ↗":"看一组同分案例  ↗";
    recalc();
  }
  function describe(a,b,n){
    historical=!suite&&[a,b].includes(archiveId);
    const note=$("version-note");
    const parts=[];
    if(suite){
      if([a,b].includes("AlphaFold 3"))parts.push("Google DeepMind 官方 AlphaFold 3（948827f4）。");
      if([a,b].includes("Protenix"))parts.push("论文版 Protenix（ca0170c2）与 Arena 的 v1、v2 分开记录。");
    }else{
      if(historical)parts.push(`Protenix-v2 已退榜。${n} / ${arena.rows.length} 个目标有共同记录，排除 ${arena.rows.length-n} 个缺测目标。`);
      if([a,b].includes("protenix1_21"))parts.push("Protenix-v1 训练截止 2021-09-30。");
      if([a,b].includes("protenix1_25"))parts.push("Protenix-v1-20250630 训练截止 2025-06-30。");
      if(historical)parts.push("v2 训练截止 2021-09-30。");
      if(mode==="nomsa"&&!historical)parts.push("上方榜单固定显示官网默认 MSA 排名。下方对比使用无 MSA 结果。");
    }
    note.textContent=parts.join(" ");note.hidden=!parts.length;
    for(const btn of document.querySelectorAll("[data-pair]")){
      const [bench,x,y]=presets[btn.dataset.pair];
      const on=$("suite").value===bench&&((x===a&&y===b)||(x===b&&y===a));
      btn.setAttribute("aria-pressed",on);
    }
    for(const btn of document.querySelectorAll("#ranking button")){
      const selected=mode==="msa"&&[a,b].includes(btn.dataset.model);
      btn.dataset.selected=selected?(a===btn.dataset.model?"a":"b"):"";
    }
  }
  function configureThird(a,b){
    const choices=suite?fold.models.map(m=>[m,m]):[...liveChoices(),[archiveId,"Protenix-v2 · 历史"]];
    const available=choices.filter(([id])=>id!==a&&id!==b);
    const old=$("third-model").value;
    updateSelect("third-model",available);
    if(!$("third-panel").open||!available.some(([id])=>id===old)){
      const preferred=[a,b].includes("mol1")&&[a,b].includes("esmfold2")?archiveId:"mol1";
      if(available.some(([id])=>id===preferred))$("third-model").value=preferred;
    }
    third();
  }
  function third(){
    const c=$("third-model").value;
    const cut=Number($("threshold").value);
    const byKey=suite?new Map(suite.rows.map(r=>[r[0],r[fold.models.indexOf(c)+1]])):
                    new Map(arena.rows.map(r=>[r.key,scoreOf(r,c)]));
    thirdRows=rows.filter(r=>byKey.get(r.key)!=null).map(r=>{
      const value=byKey.get(r.key);
      return {...r,c:value,added:r.group==="none"&&(suite?value:value>=cut)};
    });
    const n=thirdRows.length,ab=thirdRows.filter(r=>r.group!=="none").length;
    const gain=thirdRows.filter(r=>r.added).length;
    const total=suite?suite.n:arena.rows.length;
    const note=historical||c===archiveId?"历史对比，含已退榜的 Protenix-v2。":"";
    $("third-summary").textContent=`${note}三方共同可评 ${n} / ${total}。在这 ${n} 条中，A 或 B 达标 ${ab} 条，C 独自补上 ${gain} 条，三者合计最多覆盖 ${ab+gain} 条。`;
  }
  $("third-model").onchange=()=>{third();syncURL("compare");};
  $("third-panel").ontoggle=()=>{if(arena&&!$("compare").hidden)syncURL("compare");};
  function csvRows(three=false){
    const c=$("third-model").value;
    const archived=historical||(three&&c===archiveId);
    const head=["source","task","key","input","criterion","model_A","model_B","A_score_or_hit","B_score_or_hit","outcome_AB","shared_n","total_n","scope","version_A","version_B"];
    const version=id=>suite?({"AlphaFold 3":"948827f4",Protenix:"ca0170c2"}[id]||"FoldBench-v1"):id;
    const data=three?thirdRows:rows;
    if(three)head.push("model_C","version_C","C_score_or_hit","C_only");
    const body=data.map(r=>{
      const row=[suite?"FoldBench-v1":"CoFold Arena "+arena.site_last_updated,suite?.id||"antibody_antigen",r.key,inputMode(),criterion,A,B,r.a,r.b,r.group,data.length,suite?suite.n:arena.rows.length,suite?"paper":archived?"historical":"active",version($("left-model").value),version($("right-model").value)];
      if(three)row.push(labelOf(c),version(c),r.c,r.added);
      return row;
    });
    return [head,...body];
  }
  function recalc(changed="left-model"){
    const left=$("left-model"),right=$("right-model");
    if(left.value===right.value){
      const other=changed==="left-model"?right:left;
      other.value=[...other.options].find(o=>o.value!==other.value).value;
    }
    for(const [k,v] of [[left,right],[right,left]])for(const o of k.options)o.disabled=o.value===v.value;
    A=labelOf(left.value); B=labelOf(right.value);
    const ids=suite?fold.models:arena.models;
    const i=ids.indexOf(left.value),j=ids.indexOf(right.value);
    const cut=Number($("threshold").value);
    criterion=suite?suite.metric:$("threshold").selectedOptions[0].text;
    rows=suite?suite.rows.map(r=>({key:r[0],pdb:r[0].slice(0,4).toUpperCase(),label:r[0].slice(5),a:r[i+1],b:r[j+1]})):
      arena.rows.map(r=>({key:r.key,pdb:r.pdb,label:r.antigen,ab:r.format+" "+[r.Hchain,r.Lchain].filter(Boolean).join("/")+" · "+r.agChains.join("/"),a:scoreOf(r,left.value),b:scoreOf(r,right.value)})).filter(r=>Number.isFinite(r.a)&&Number.isFinite(r.b));
    if(!rows.length)throw Error("此设置下没有配对记录。");
    const c={both:0,a:0,b:0,none:0};
    for(const r of rows){
      const x=suite?r.a:r.a>=cut,y=suite?r.b:r.b>=cut;
      r.group=x?(y?"both":"a"):(y?"b":"none");
      c[r.group]++;
    }
    const n=rows.length,base=c.a+c.both,other=c.b+c.both,union=n-c.none;
    describe(left.value,right.value,n);
    configureThird(left.value,right.value);
    const unit=suite?"个界面":"个目标";
    $("pair-scope").textContent=suite?`FoldBench v1  /  ${suite.label}  ·  五模型共同可评 ${n} / ${suite.n}  ·  ${criterion}`:
      `CoFold Arena  /  ${historical?"历史配对":"抗体–抗原"}  ·  ${n} 个配对目标  ·  ${criterion}`;
    const title=$("pair-headline");
    title.replaceChildren(element("span","B 额外命中"),element("b",String(c.b)),element("span",unit));
    if(!c.b)title.replaceChildren(element("span",suite?"B 没有额外覆盖界面":"B 没有额外覆盖目标"));
    const bars=$("bars");bars.replaceChildren();
    for(const [name,count,type] of [[A,base,"a"],[B,other,"b"],["至少一个达标（上限）",union,"union"]]){
      const row=element("div",undefined,"bar-line "+type),track=element("div",undefined,"track");
      const fill=element("i");fill.style.width=pct(count);track.append(fill);
      if(type==="union"){
        const gain=element("i");gain.className="gain";gain.style.width=pct(c.b);gain.style.left=pct(base);track.append(gain);
      }
      const label=element("div",undefined,"bar-label");
      label.append(element("strong",name),element("span",`${count} / ${n}`),element("strong",pct(count)));
      row.append(label,track);bars.append(row);
    }
    $("pair-summary").textContent=`在 A 未达标的 ${n-base} ${unit}中，B 命中 ${c.b} 个。只有 A 命中的有 ${c.a} 个。`;
    if(!c.a||!c.b)$("pair-summary").textContent=`A 单独达标 ${c.a} 个，B 单独达标 ${c.b} 个。两者均未达标 ${c.none} 个。`;
    $("interpret").textContent="“至少一个达标”是对照实验结构后算出的覆盖上限。实际预测还需承担第二次推理的成本，并决定选哪份结果。";
    const m=$("method-link");m.href=suite?fold.paper:arena.methodology_url;m.textContent=suite?"FoldBench 论文 ↗":"Arena 评测协议 ↗";
    const details=$("method-content");details.replaceChildren();
    if(suite){
      details.append(element("p",fold.dataset+"。"+fold.protocol),
        element("p",`原表按各模型可评分行统计，${A} 为 ${suite.published[i].toFixed(2)}%（n=${suite.scored[i]}），${B} 为 ${suite.published[j].toFixed(2)}%（n=${suite.scored[j]}）。本页固定五个模型均有结果的组装体与链对。排除缺测可能引入偏差，一个组装体可有多条记录。`),
        element("p","只使用论文 v1 源表，未将更新评估器和其他版本的结果混入。不同任务、不同基准的百分比请分开解读。"),
        source(fold.supplement,"模型版本 · Supplementary Table 2"),
        source("https://github.com/google-deepmind/alphafold3","AlphaFold 3 · Google DeepMind"),
        source("https://github.com/bytedance/Protenix/tree/ca0170c256cc1e39ac2b4f330401a6419f0e97f3","Protenix · 论文版本"),
        source(fold.source,"原始工作簿 · Supplementary Table 3"),source(fold.repository,"官方仓库"));
    } else {
      if(historical)details.append(element("p","官网把 Protenix-v2 标为 retired，未说明原因。最后一条有分数的目标发布于 2026-11-04。按目标 ID 取交集，缺测不记零，历史记录不参与当前排名。"),
        source("https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PX2.pdf","Protenix-v2 技术报告"));
      details.append(element("p",`官网默认榜取 ${arena.tracking.window.join(" 至 ")} 的 Unseen 集合，包含 Fab、VHH，按家族分组并排名。每个家族只取一个名次。达标门槛只影响配对分析。`));
      const delta=rows.reduce((sum,r)=>sum+r.a-r.b,0)/n;
      details.append(element("p",`公开数据更新 ${arena.site_last_updated}，核验 ${arena.retrieved_on}。起始日 ${arena.start}，最新目标发布于 ${arena.latest_target_release}。按 PDB 与抗体 ID 配对，${new Set(rows.map(r=>r.pdb)).size} 个 PDB 中有一项包含两个不同目标。`),
        element("p",`${mode==="msa"?"各方法共用未配对 MSA，再按各自逻辑配对。ESMFold2-Fast 仅在无 MSA 时可选。":"无 MSA 模式。"}每个模型 10 次主干前向。AF3 类用 1 个 seed 生成 5 个样本按自身置信度取 Top-1，AF-Multimer 只生成一份。分数来自裁剪后抗体界面。`),
        element("p",`A 减 B 的平均 DockQ 差为 ${delta.toFixed(4)}。${mode==="msa"&&left.value==="ofold_high"&&right.value==="opendde2"?"按目标做 10,000 次配对 bootstrap，95% 区间 [−0.0344, 0.0531] 跨过零。":""}样本内差异不能证明模型在新目标上一定更优。`),
        source(arena.source_url,"官方榜单"),source("?tab=benchmarks","各版本原始分数"));
    }
    details.append(element("p","分数来自公开评测，这里没有重跑模型。例子优先展示可在结构库中查看的实验结构，其余按分歧大小或目标编号排列。"));
    $("split-actions").replaceChildren();
    for(const id of ["both","a","b","none"]){
      const button=element("button",undefined,"split "+id);button.dataset.outcome=id;
      button.append(element("span",names[id]),element("b",String(c[id])));
      button.onclick=()=>{filter=filter===id?"diff":id;page=0;renderList();};
      $("split-actions").append(button);
    }
    filter=c.b+c.a?"diff":"all";page=0;$("target-search").value="";
    renderList();
    if(!$("compare").hidden)syncURL("compare");
    window.currentArena=suite?null:{rows,A,B,mode,criterion,historical};
    if(typeof updateCaseBadge==="function")updateCaseBadge();
  }
  const featured=r=>!suite&&["9PUO","9LAD","9PI9","9GVN","8VTD"].includes(r.pdb);
  function priority(r){
    if(!featured(r))return 0;
    const molPair=[$("left-model").value,$("right-model").value].sort().join(",")==="esmfold2,mol1";
    return ["9GVN","8VTD"].includes(r.pdb)===molPair?2:1;
  }
  const embedded=r=>featured(r);
  function renderList(){
    const term=$("target-search").value.toLowerCase().trim();
    const visible=rows.filter(r=>(filter==="all"||(filter==="diff"?["a","b"].includes(r.group):r.group===filter))&&
       [r.key,r.label,r.ab].join(" ").toLowerCase().includes(term)).sort((x,y)=>
       priority(y)-priority(x) || Math.abs(y.a-y.b)-Math.abs(x.a-x.b) || x.key.localeCompare(y.key));
    document.querySelectorAll(".split").forEach(el=>el.setAttribute("aria-pressed",el.dataset.outcome===filter));
    $("show-pairs").textContent=filter==="all"?"只看分歧":"全部目标";
    const list=$("paired-list");list.replaceChildren();
    const head=element("div",undefined,"paired-row column-head");
    head.append(element("span",suite?"组装体 · 链对":"PDB · 抗原"),element("span",suite?"A":"A DockQ"),element("span",suite?"B":"B DockQ"));list.append(head);
    for(const r of visible.slice(page*pageSize,(page+1)*pageSize)){
      const row=element("div",undefined,"paired-row"),id=element("div",undefined,"pair-identity");
      const link=embedded(r)?element("button",r.pdb+" 3D","native-link"):source("https://www.rcsb.org/structure/"+r.pdb,r.pdb);
      if(embedded(r))link.onclick=()=>openCase(r.pdb);
      const label=element("span",r.label);label.title=[r.key,r.ab,r.label].filter(Boolean).join(" · ");
      id.append(link,label);row.append(id);
      for(const side of ["a","b"]){
        const val=element("span",suite?(r[side]?"达标":"未达标"):r[side].toFixed(4),[side,"both"].includes(r.group)?"hit "+side:"miss");row.append(val);
      }
      list.append(row);
    }
    if(!visible.length)list.append(element("p","没有匹配记录。可切换到全部目标，或清空搜索。","muted small"));
    const pages=Math.max(1,Math.ceil(visible.length/pageSize));
    $("target-count").textContent=`${names[filter]||(filter==="all"?"全部":"仅一方达标")} · ${visible.length} 条　${page+1} / ${pages}`;
    $("prev-target").disabled=!page;$("next-target").disabled=page+1>=pages;
  }
  $("swap").onclick=()=>{const x=$("left-model"),y=$("right-model");[x.value,y.value]=[y.value,x.value];recalc();};
  $("target-search").oninput=()=>{page=0;filter=$("target-search").value?"all":"diff";renderList();};
  $("show-pairs").onclick=()=>{filter=filter==="all"?"diff":"all";page=0;renderList();};
  $("next-target").onclick=()=>{page++;renderList();};
  $("prev-target").onclick=()=>{page--;renderList();};
  $("export-pairs").onclick=()=>exportTable("paired-"+(suite?.id||(historical?"arena-history":"arena")),csvRows());
  $("export-three").onclick=()=>exportTable("three-"+(suite?.id||"arena"),csvRows(true));
  $("rna-story").disabled=true;
  Promise.all(["arena","foldbench"].map(async id=>{const r=await fetch("data/"+id+".json");if(!r.ok)throw Error("缺少 "+id);return r.json();})).then(data=>{
    [arena,fold]=data;
    fillBenchmarks(arena,fold);
    ranking();
    for(const btn of document.querySelectorAll("[data-pair]"))btn.onclick=()=>choose(...presets[btn.dataset.pair]);
    updateSelect("suite",[["arena","CoFold Arena · 抗体–抗原"],["history","Arena · 含历史版本"],...fold.tasks.map(t=>[t.id,"FoldBench · "+t.label])]);
    $("suite").onchange=()=>{
      const keep=suite&&fold.tasks.some(t=>t.id===$("suite").value);
      setup(!keep);
    };
    $("paired-mode").onchange=()=>setup();
    for(const k of ["threshold","left-model","right-model"])$(k).onchange=()=>recalc(k);
    $("rna-story").disabled=false;
    $("rna-story").onclick=()=>{$("suite").value=suite?"arena":"protein_rna";setup(true);};
    const preset=initialParams.get("pair");
    if(Object.prototype.hasOwnProperty.call(presets,preset))choose(...presets[preset]);
    else choose(initialParams.get("benchmark")||"arena",initialParams.get("a"),initialParams.get("b"),initialParams.get("input"),initialParams.get("cut"));
    const c=initialParams.get("c");
    if(c&&[...$("third-model").options].some(o=>o.value===c)){
      $("third-model").value=c;$("third-panel").open=true;third();
    }
    $("pair-shell").hidden=false;
    // Keep the published snapshot readable until the interactive view is ready.
    const fallback=$("static-overview");if(fallback)fallback.hidden=true;
  }).catch(e=>{$("pair-error").hidden=false;$("pair-error").textContent="无法读取基准数据。请刷新页面重试。"+e.message;});
})();
