"use strict";

/* Canonical atom coordinates come from the same parser as the evaluator.
   3Dmol provides WebGL geometry, secondary-structure parsing and display bonds. */
class MolecularScene {
  constructor(container, callbacks={}) {
    this.container=container; this.callbacks=callbacks; this.models=new Map();
    this.layers=[]; this.options={}; this.signature=""; this.surfaceSignature="";
    this.atomIds=new WeakMap(); this.nextAtomId=1; this.picks=[]; this.surfaceEpoch=0;
    this.viewer=$3Dmol.createViewer(container,{backgroundColor:"#132c22",antialias:true,
      id:"tianjing-molecular-systems",disableFog:false});
    this.viewer.setProjection("perspective");
    this.viewer.setBackgroundColor("#132c22",1);
    this.container.addEventListener("keydown",event=>{
      const actions={ArrowLeft:()=>this.viewer.rotate(-8,"y"),ArrowRight:()=>this.viewer.rotate(8,"y"),
        ArrowUp:()=>this.viewer.rotate(-8,"x"),ArrowDown:()=>this.viewer.rotate(8,"x"),
        "+":()=>this.viewer.zoom(1.15),"=":()=>this.viewer.zoom(1.15),"-":()=>this.viewer.zoom(.87)};
      if(actions[event.key]){event.preventDefault();actions[event.key]();this.viewer.render();}
    });
    new ResizeObserver(()=>{this.viewer.resize();this.viewer.render();}).observe(container);
  }
  atomKey(a,engine=false) {
    return [(a.chain||"").trim(),String(engine?a.resi:a.resseq),(a.icode||"").trim(),engine?a.resn:a.resname,
      engine?a.atom:a.name,String(engine?a.elem:a.element).toUpperCase()].join("|");
  }
  structureId(atoms) { if(!this.atomIds.has(atoms))this.atomIds.set(atoms,this.nextAtomId++);return this.atomIds.get(atoms); }
  transform(atom,layer) {
    if(!layer.alignment)return atom.xyz;
    const {rotation:r,translation:t}=layer.alignment;
    return [0,1,2].map(j=>atom.xyz[0]*r[0][j]+atom.xyz[1]*r[1][j]+atom.xyz[2]*r[2][j]+t[j]);
  }
  makeModel(layer) {
    const format=/\.(cif|mmcif)$/i.test(layer.filename)?"cif":"pdb";
    let parsed=[];
    try { parsed=$3Dmol.Parsers[format](layer.text,{keepH:true,keepAltLocs:true})[0]||[]; }
    catch(error) { console.warn("Display metadata parser:",error.message); }
    const rawByKey=new Map(parsed.map(a=>[this.atomKey(a,true),a]));
    const canonicalIndex=new Map(layer.atoms.map((a,i)=>[this.atomKey(a),i]));
    const atoms=layer.atoms.map((a,index)=>{
      const raw=rawByKey.get(this.atomKey(a)); const xyz=this.transform(a,layer);
      const bonds=[],bondOrder=[];
      if(raw)for(let i=0;i<(raw.bonds||[]).length;i++){
        const other=parsed[raw.bonds[i]];const target=other?canonicalIndex.get(this.atomKey(other,true)):undefined;
        if(target!==undefined){bonds.push(target);bondOrder.push(raw.bondOrder?.[i]||1);}
      }
      return {index,serial:index+1,x:xyz[0],y:xyz[1],z:xyz[2],elem:a.element[0]+a.element.slice(1).toLowerCase(),
        atom:a.name,chain:a.chain,resi:Number.isFinite(Number.parseInt(a.resseq,10))?Number.parseInt(a.resseq,10):index+1,icode:a.icode||"",
        resn:a.resname,hetflag:a.group!=="ATOM",bonds,bondOrder,ss:raw?.ss||"c",
        ssbegin:raw?.ssbegin,ssend:raw?.ssend,
        properties:{sampleId:layer.id,sourceKey:this.atomKey(a),sourceResidue:String(a.resseq),
          sourceIcode:a.icode||"",sourceGroup:a.group,sourceName:layer.filename}};
    });
    const model=this.viewer.addModel();model.addAtoms(atoms);
    if(!atoms.some(a=>a.bonds.length))model.assignBonds();
    model.setClickable({},true,(atom)=>this.pick(atom));
    return model;
  }
  selection(options=this.options,modelId) {
    const terms=[];
    if(options.chain&&options.chain!=="all")terms.push({chain:options.chain});
    if(options.component==="polymer")terms.push({hetflag:false});
    else if(options.component==="hetero")terms.push({hetflag:true});
    else if(options.component?.startsWith("residue:")){
      const [chain,resi,resn,icode]=JSON.parse(options.component.slice(8));
      terms.push({chain,resi:Number.parseInt(resi,10),resn,icode:icode||""});
    }
    if(!options.hydrogens)terms.push({not:{elem:["H","D","T"]}});
    const selection=terms.length?{and:terms}:{};
    if(modelId!==undefined)selection.model=modelId;
    return selection;
  }
  colorFunction(layer,index) {
    const chainNames=[...new Set(this.layers.flatMap(l=>l.atoms.map(a=>a.chain)))].sort();
    const colors=[0x91c9b3,0xd3b18c,0x8caebb,0xc8d5a7,0xb8afd0,0xd5a193,0xb0c6b0];
    const residueErrors=new Map((layer.residueMetrics||[]).map(r=>[r.reference_residue.join("|"),r.rmsd_global_fit_angstrom]));
    return atom=>{
      if(this.options.color==="sample")return colors[index%colors.length];
      if(this.options.color==="error"){
        const chain=layer.chainMap?.[atom.chain]||atom.chain;
        const key=[chain,atom.properties.sourceResidue,atom.properties.sourceIcode,atom.resn].join("|");
        const error=residueErrors.get(key);
        if(!Number.isFinite(error))return 0x8a9690;
        const fraction=Math.min(error/5,1);const a=[80,145,120],b=[203,105,70];
        return (Math.round(a[0]+(b[0]-a[0])*fraction)<<16)|(Math.round(a[1]+(b[1]-a[1])*fraction)<<8)|Math.round(a[2]+(b[2]-a[2])*fraction);
      }
      if(this.options.color==="element")return $3Dmol.elementColors.Jmol[atom.elem]||0xcccccc;
      return colors[Math.max(0,chainNames.indexOf(atom.chain))%colors.length];
    };
  }
  update(layers,options) {
    this.layers=layers;this.options=options;
    const signature=layers.map(l=>l.id+":"+this.structureId(l.atoms)+":"+JSON.stringify(l.alignment||null)).join(";");
    const changed=signature!==this.signature;
    const previousView=this.models.size?this.viewer.getView():null;
    if(changed){
      this.surfaceEpoch++;this.viewer.removeAllSurfaces();this.surfaceSignature="";
      this.viewer.removeAllModels();this.models.clear();this.clearPicks(false);
      for(const layer of layers)this.models.set(layer.id,this.makeModel(layer));
      this.signature=signature;
    }
    let total=0,shown=0;
    layers.forEach((layer,index)=>{
      const model=this.models.get(layer.id),selection=this.selection();
      total+=layer.atoms.length;shown+=model.selectedAtoms(selection).length;
      model.setStyle({},{});const colorfunc=this.colorFunction(layer,index);
      const opacity=layer.reference&&layers.length>1?.42:1;const style={};
      if(options.ribbon)style.cartoon={colorfunc,opacity,thickness:.35};
      if(options.stick)style.stick={radius:.16,colorfunc,opacity};
      if(options.sphere)style.sphere={scale:.28,colorfunc,opacity};
      model.setStyle(selection,style);
      if(options.ribbon&&!options.stick&&!options.sphere&&layer.reference&&options.guest?.id==="3PTB"){
        model.setStyle({and:[selection,{resn:"CA",hetflag:true}]},{sphere:{scale:.38,color:0xafa9eb}},true);
      }
      if(options.ribbon && !options.stick && !options.sphere && layer.reference && ["1CWA","1CKA","3PTB"].includes(options.guest?.id)){
        const guest=options.guest;
        const region=guest.ligand?{chain:"A",resi:1,resn:"BEN"}:{chain:guest.guest};
        model.setStyle({and:[selection,region]},{stick:{radius:.21,colorfunc:atom=>atom.elem==="C"?0xf3b66d:$3Dmol.elementColors.Jmol[atom.elem]||0xdabf92,opacity}},true);
      }
      if(options.ribbon&&!options.stick&&!options.sphere&&!(layer.reference&&["1CWA","3PTB"].includes(options.guest?.id))){
        model.setStyle({and:[selection,{hetflag:true}]},{stick:{radius:.2,colorfunc,opacity},sphere:{scale:.24,colorfunc,opacity}},true);
      }
    });
    if(changed){if(previousView)this.viewer.setView(previousView);else{this.viewer.zoomTo();this.viewer.rotate(20,"y");}}
    this.viewer.resize();this.viewer.render();
    this.callbacks.onStatus?.(`${total.toLocaleString()} atoms · ${shown.toLocaleString()} selected · 3Dmol 2.5.3`);
    this.updateSurface();
    return {total,shown,models:this.models.size};
  }
  updateSurface() {
    const model=this.models.get(this.options.active)||this.models.values().next().value;
    const signature=this.options.surface&&model?this.signature+JSON.stringify([this.options.active,this.options.chain,this.options.component,this.options.surfaceType,this.options.color,this.options.hydrogens]):"";
    if(signature===this.surfaceSignature)return;
    this.surfaceSignature=signature;const epoch=++this.surfaceEpoch;this.viewer.removeAllSurfaces();
    if(!signature){this.viewer.render();return;}
    const layer=this.layers.find(l=>this.models.get(l.id)===model),index=this.layers.indexOf(layer);
    this.callbacks.onSurface?.("正在计算所选结构表面…");
    const result=this.viewer.addSurface(this.options.surfaceType||"SAS",
      {opacity:.35,colorfunc:this.colorFunction(layer,index)},this.selection(this.options,model.getID()));
    Promise.resolve(result).then(()=>{
      if(epoch!==this.surfaceEpoch)return;this.viewer.render();this.callbacks.onSurface?.("表面已生成 · 仅当前结构与所选范围");
    }).catch(error=>{if(epoch===this.surfaceEpoch)this.callbacks.onSurface?.("表面生成失败："+error.message);});
  }
  pick(atom) {
    if(!this.options.measure)this.picks=[];
    if(this.picks.length>=2)this.picks=[];
    this.picks.push(atom);this.renderPicks();
  }
  renderPicks() {
    this.viewer.removeAllShapes();this.viewer.removeAllLabels();
    for(const atom of this.picks){this.viewer.addSphere({center:atom,radius:.32,color:0xefc28e});
      this.viewer.addLabel(`${atom.chain}:${atom.properties.sourceResidue} ${atom.resn} ${atom.atom}`,
        {position:atom,fontSize:11,backgroundColor:"#fbf7e9",fontColor:"#213d30",backgroundOpacity:.9,inFront:true});}
    let distance=null;
    if(this.picks.length===2){const [a,b]=this.picks;distance=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
      this.viewer.addCylinder({start:a,end:b,radius:.07,color:0xefc28e,dashed:true});
      this.viewer.addLabel(`${distance.toFixed(3)} Å`,{position:{x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2},
        fontSize:13,backgroundColor:"#f8efd9",fontColor:"#203c2f",inFront:true});}
    this.viewer.render();this.callbacks.onPick?.(this.picks,distance);
  }
  clearPicks(render=true) { this.picks=[];this.viewer.removeAllShapes();this.viewer.removeAllLabels();if(render)this.viewer.render();this.callbacks.onPick?.([],null); }
  focusSelection() { const model=this.models.get(this.options.active)||this.models.values().next().value;if(!model)return;
    const selection=this.selection(this.options,model.getID());this.viewer.zoomTo(selection,400);this.viewer.render(); }
  focusResidue(sampleId,residue) {
    const layer=this.layers.find(l=>l.id===sampleId),model=this.models.get(sampleId);if(!layer||!model)return false;
    const [referenceChain,resseq,icode,resname]=residue;
    const chain=Object.entries(layer.chainMap||{}).find(([,v])=>v===referenceChain)?.[0]||referenceChain;
    const selection={chain,resi:Number.parseInt(resseq,10),resn:resname,icode:icode||"",model:model.getID()};
    model.setStyle(selection,{stick:{radius:.23,color:0xefbd81},sphere:{scale:.28,color:0xefbd81}},true);
    this.viewer.zoomTo(selection,400);this.viewer.render();return true;
  }
  focusChains(sampleId,chains) {
    const model=this.models.get(sampleId);if(!model)return false;
    const selection={chain:chains,model:model.getID()};
    model.setStyle(selection,{cartoon:{color:0xe0b588,thickness:.5}},true);
    this.viewer.zoomTo(selection,400);this.viewer.render();return true;
  }
  focusPair(pair) {
    const model=this.models.get("reference");if(!model)return false;
    const atoms=model.selectedAtoms({});
    const find=key=>atoms.find(a=>a.properties.sourceKey===key.join("|"));
    const a=find(pair.host), b=find(pair.guest);if(!a||!b)return false;
    const region={or:[a,b].map(v=>({chain:v.chain,resi:v.resi,resn:v.resn,icode:v.icode}))};
    model.setStyle(region,{stick:{radius:.22,colorfunc:atom=>atom.elem==="C"?(atom.chain===b.chain&&atom.resi===b.resi?0xeab36b:0x9ad5b4):$3Dmol.elementColors.Jmol[atom.elem]||0xffffff},sphere:{scale:.19,colorscheme:"Jmol"}},true);
    this.viewer.zoomTo({...region,model:model.getID()});this.viewer.zoom(.87);
    this.picks=[a,b];this.renderPicks();return true;
  }
  focusInterface(meta){
    const model=this.models.get("reference");if(!model)return;
    const region={or:meta.neighbors.flatMap(p=>[p.host,p.guest]).map(k=>({chain:k[0],resi:Number(k[1]),icode:k[2],resn:k[3]}))};
    model.setStyle(region,{stick:{radius:.16,colorscheme:"Jmol"}},true);
    this.viewer.zoomTo({...region,model:model.getID()});this.viewer.render();
  }
  reset() {
    this.clearPicks(false);
    const view=this.viewer.getView();
    if(view&&view.length>=8){view.splice(4,4,0,0,0,1);this.viewer.setView(view);}
    this.viewer.resize();this.viewer.zoomTo();this.viewer.rotate(20,"y");this.viewer.render();
  }
  exportPng() { this.viewer.render();return this.viewer.pngURI(); }
}
window.MolecularScene=MolecularScene;
