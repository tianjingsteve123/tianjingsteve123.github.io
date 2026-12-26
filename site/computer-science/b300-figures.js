/* Inline SVG plates. Both label sets use the same matrix shapes and data. */
window.b300Figures = (() => {
  'use strict';
  const ink='#10244a',blue='#2254bd',sky='#e1ecff',teal='#006c65',mint='#d7f1e9',rust='#984506',tan='#ffebd0',mut='#485e7a',pale='#ecf0f6';
  const each=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const box=(x,y,w,h,c,r=4)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
  const txt=(x,y,v,s=14,c=ink,b=520,a='middle')=>`<text x="${x}" y="${y}" font-size="${s}" fill="${c}" font-weight="${b}" text-anchor="${a}">${v}</text>`;
  const arrow=(x,y,a,b,c=mut)=>`<path d="M${x} ${y} L${a} ${b} ${a-(b===y?5:4)} ${b+(b===y?-4:-5)} M${a} ${b} l${b===y?'-5 4':'4 -5'}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const dots=(x,y,n,cols,dx,dy,c)=>each(n,i=>box(x+(i%cols)*dx,y+Math.floor(i/cols)*dy,dx-1.5,dy-1.5,typeof c==='function'?c(i):c,1));
  const svg=(w,h,alt,body)=>`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${alt}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const pair=draw=>`<div class="drawing wide-svg">${draw(600,false)}</div><div class="drawing small-svg">${draw(292,true)}</div>`;
  function chip(w,m) {
    const center=w/2,dw=center-20,x1=center+12;
    let s=box(0,2,w,212,ink,10);
    s+=txt(center,26,'Blackwell Ultra  /  160 SM',16,'#fff',650);
    for(let p=0;p<2;p++){
      const x=p?x1:8;
      s+=box(x,40,dw,128,'#203e6c',5)+txt(x+dw/2,60,'Die '+p,14,'#fff',650);
      s+=dots(x+7,70,80,10,(dw-12)/10,8.2,i=>i===0&&!p?'#ffbf6b':'#9ac6ff');
      s+=box(x+7,140,dw-14,21,'#b0f0db',2)+txt(x+dw/2,155,'L2',12,ink,650);
    }
    s+=each(5,i=>box(center-10,81+9*i,20,4,'#91e4cf',1));
    s+=txt(center,196,'NV-HBI  ·  10 TB/s',15,'#c1f7e9',600);
    s+=each(4,i=>{const x=w*(i+.5)/4;return arrow(x,216,x,232)+`<path d="M${x-4} 221l4 -5 4 5" stroke="${mut}" stroke-width="1.6" fill="none"/>`;});
    s+=box(0,235,w,38,mint)+txt(center,259,'HBM3e   288 GB   ·   8 TB/s',15,teal,650);
    return svg(w,276,'两颗裸片各用 80 格示意完整配置，通过 NV-HBI 互连，橙色格子是下图放大的一个 SM。',s);
  }
  function sm(w,m){
    const cols=m?2:4,d=w/cols,h=174,top=m?350:176;
    let s=each(4,i=>{
      const x=i%cols*d,y=Math.floor(i/cols)*h;
      return box(x+2,y+2,d-4,h-6,'#e7eef8')+box(x+9,y+10,d-18,25,ink)+txt(x+d/2,y+27,'调度器 S'+i,13,'#fff',600)+
        box(x+9,y+41,d-18,22,'#cddcf2')+txt(x+d/2,y+56,'寄存器组',12)+
        dots(x+10,y+71,32,8,(d-18)/8,7,blue)+txt(x+d/2,y+115,'32 CUDA Core',13,blue,600)+
        box(x+9,y+126,d-18,32,tan)+dots(x+15,y+132,16,4,5,5,rust)+txt(x+d/2+11,y+147,'1 Tensor Core',12,rust,630);
    });
    s+=box(2,top,w-4,33,mint)+txt(w/2,top+22,'共享内存 / L1  ·  共享片上容量',14,teal,650);
    s+=box(2,top+39,w-4,33,tan)+txt(w/2,top+61,'Tensor Memory  ·  256 KiB',14,rust,650);
    return svg(w,top+75,'一个 SM 的 4 个子分区，各有调度器、寄存器组、32 个 CUDA Core 和一个 Tensor Core。',s);
  }
  function map(w,m){
    const d=w/2-18;
    let s=txt(d/2,17,'CUDA 任务',14,blue,650)+txt(w-d/2,17,'B300 硬件',14,teal,650);
    const rows=[['Grid','1,600 个 block','GPU','多个 SM 分担'],['Block','256 个线程','单个 SM','驻留并分配资源'],['Warp','32 个线程','调度器','挑选就绪指令'],['Thread','各有独立状态','寄存器组','保存各自的值']];
    rows.forEach(([a,b,c,e],i)=>{
      const y=31+78*i;
      s+=box(0,y,d,54,sky)+box(w-d,y,d,54,mint)+arrow(d+5,y+27,w-d-6,y+27);
      for(const [x,big,sub,t] of [[d/2,a,b,blue],[w-d/2,c,e,teal]])s+=txt(x,y+22,big,15,t,680)+txt(x,y+42,sub,m?12:13,ink);
      if(i<3)s+=arrow(d/2,y+57,d/2,y+73);
    });
    return svg(w,325,'左列由 Grid 逐级分解到线程，右列说明每层使用的硬件。线程寄存器保留状态。',s);
  }
  function load(w,m){
    const half=(w-10)/2;
    let s='';
    for(let b=0;b<2;b++){
      const x=b*(half+10),c=b?rust:blue;
      s+=txt(x+half/2,17,b?'B · 8 × 8':'A · 16 × 8',14,c,650);
      const cell=(half-8)/8,dy=7;
      s+=dots(x+4,29,b?64:128,8,cell,dy,i=>(b?i===0||i===8:i===0||i===1||i===64||i===65)?c:(b?'#f2d6af':'#bed4fb'));
      s+=arrow(x+half/2,b?89:144,x+half/2,162,c);
      s+=box(x,168,half,31,b?tan:sky)+txt(x+half/2,188,b?'ldmatrix.x1.trans':'ldmatrix.x2',m?12.5:14,c,640);
    }
    s+=txt(w/2,222,'32 个线程的寄存器片段',14,ink,650);
    const dw=w/4;
    s+=each(4,i=>{
      const x=i*dw;
      return txt(x+dw/2,244,['T0','T1','…','T31'][i],13,mut,600)+
        (i===2?'':dots(x+6,251,4,4,(dw-10)/4,14,i===0?blue:'#95b8ee')+dots(x+6,267,2,2,(dw-10)/2,14,i===0?rust:'#e8ba7c'));
    });
    return svg(w,286,'Shared Memory 的 A 经过 ldmatrix.x2，B 经过带转置的 ldmatrix.x1，深色元素进入 T0。',s);
  }
  function routes(w,m){
    const left=['cp.async','共享内存','ldmatrix','输入寄存器','mma.sync','累加寄存器','写回全局内存'];
    const right=['TMA','共享内存','描述符指定 A、B','tcgen05.mma','TMEM 累加','tcgen05.ld','寄存器 → 写回'];
    let s=box(0,0,w,36,ink)+txt(w/2,23,'Global Memory  /  L2',15,'#fff',670);
    [left,right].forEach((list,i)=>{
      const d=(w-14)/2,x=i*(d+14),cx=x+d/2;
      s+=txt(cx,59,i?'Blackwell 原生':'Warp MMA',14,i?teal:blue,700);
      list.forEach((v,j)=>{
        const y=76+49*j;
        const c=v.includes('mma')||v.includes('TMEM')?tan:(i?mint:sky);
        if(j)s+=arrow(cx,y-16,cx,y-3);
        s+=box(x,y,d,30,c)+txt(cx,y+20,v,m?12.5:14,c===tan?rust:ink,610);
      });
    });
    return svg(w,405,'对照 Warp MMA 和 Blackwell 原生 MMA 的搬运和累加路径，描述符描述布局，不承载矩阵元素。',s);
  }
  function tile(w,m){
    const gap=m?32:57,dim=(w-2*gap)/3,step=dim/16;
    let s='';
    ['A','B','D'].forEach((v,i)=>{
      const x=i*(dim+gap);
      s+=txt(x+dim/2,18,v,16,ink,670)+txt(x+dim/2,39,['64 × 16','16 × 16','64 × 16'][i],m?12:14,mut);
      if(i===0||i===1){
        s+=each(16* (i?16:64),k=>box(x+k%16*step,50+Math.floor(k/16)*2.85,step-.65,2.3,(i?k>=128:k%16>=8)?'#d1dce9':i?rust:blue,0));
      }else{
        s+=each(8,k=>box(x+k%2*dim/2,50+Math.floor(k/2)*45.6,dim/2-1,44,k===0?teal:mint,2)+txt(x+(k%2+.5)*dim/2,77+Math.floor(k/2)*45.6,'D'+k,13,k===0?'white':teal,650));
      }
      if(i<2)s+=txt(x+dim+gap/2,81,i?'=':'×',20,mut);
    });
    s+=txt(w/2,258,'灰色部分补 0   ·   深绿色为原来的输出块',m?12.5:14,mut);
    return svg(w,264,'把八块 16 乘 8 的输出拼成 64 乘 16，A 右侧和 B 下侧沿 K 补零。',s);
  }
  function summary(w,m){
    const half=(w-10)/2,c=w/2;
    let s=box(0,0,w,35,ink)+txt(c,23,'Grid → Block → Warp → Thread',m?14:16,'white',600);
    s+=arrow(c,39,c,53)+box(0,57,w,33,sky)+txt(c,79,'SM 调度就绪的 warp 指令',15,blue,680);
    for(let i=0;i<2;i++){
      const x=i*(half+10),mid=x+half/2;
      const col=i?teal:blue,arr=i?['TMA 搬运','Shared Memory','Tensor Core','TMEM → 寄存器']:['Load 读取','线程寄存器','CUDA Core','线程寄存器'];
      arr.forEach((label,j)=>{
        const y=112+51*j;
        s+=arrow(mid,y-19,mid,y-4)+box(x,y,half,30,j===2?tan:i?mint:sky)+txt(mid,y+20,label,m?13:15,j===2?rust:col,650);
      });
      s+=arrow(mid,299,mid,315);
    }
    s+=box(0,319,w,36,ink)+txt(c,342,'Store → L2 → HBM',15,'white',620);
    return svg(w,356,'同一个 SM 的普通乘加和原生矩阵乘加可以使用不同的执行及存储路径。',s);
  }
  return Object.fromEntries(Object.entries({chip,sm,map,load,routes,tile,summary}).map(([k,fn])=>[k,()=>pair(fn)]));
})();


  window.drawB300Warp = function(root){
    const svg=root.querySelector('svg');
    const prev=root.querySelector('#bw-back'),next=root.querySelector('#bw-next');
    const messages=['W0–W3 发射第一条乘加，生成 x。','W4–W7 复用同一批计算通道，W0–W3 等待 x。','W0–W3 的 x 已就绪，发射第二条乘加，生成 y。','W4–W7 的 x 已就绪，发射第二条乘加，生成 y。'];
    const fg='var(--foreground)',soft='var(--muted-foreground)',base='var(--background)',axis='var(--border)',blue='var(--viz-series-1)',other='var(--viz-series-2)';
    const mix=(x,p)=>'color-mix(in srgb, '+x+' '+p+'%, '+base+')';
    let phase=0;
    function render(){
      const w=Math.floor(root.clientWidth); if(w<100)return;
      let out='';
      const r=(x,y,w,h,c,rx=1)=>out+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+c+'"/>';
      const t=(x,y,s,z=12,c=fg,a='middle',b=450)=>out+='<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" font-size="'+z+'" font-weight="'+b+'" fill="'+c+'">'+s+'</text>';
      const path=(d,c)=>out+='<path d="'+d+'" stroke="'+c+'" stroke-width="1.5" fill="none" stroke-linejoin="round"/>';
      const thin=w<536, active=phase%2, col=phase<2?blue:other;
      const lane=thin?Math.floor((w-122)/3.3):Math.min(145,(w-190)/3.12);
      const sch=thin?43:74, gap=thin?6:13, sh=thin?36:72, coreW=w-sch-lane*2-gap-sh-4, cx=w-coreW-2, scx=sch+lane*2+gap;
      const hh=thin?66:71;
      t(sch/2,26,thin?'调度':'调度器',12,soft);
      t(sch+lane+gap/2,26,thin?'驻留 warp':'驻留 warp · 每组 32 线程',12,soft);
      t(cx+coreW/2,26,thin?'32 核 / 区':'32 个 CUDA Core / 区',12,soft);
      for(let i=0;i<4;i++){
        const y=36+hh*i;
        t(sch/2,y+31,'S'+i,14,fg,'middle',600);
        for(let j=0;j<2;j++){
          const x=sch+j*(lane+gap), id=i+4*j,on=j===active;
          const fill=on?col:mix(fg,22);
          t(x+lane/2,y+14,'W'+id,13,fg,'middle',on?700:450);
          for(let k=0;k<32;k++)r(x+(k%16)*lane/16,y+21+Math.floor(k/16)*8,Math.max(1,lane/16-1.1),6,fill,.65);
          if(!thin)t(x+lane/2,y+53,(id*32)+'–'+(id*32+31),11.5,soft);
          if(on)r(x+1,y+39,lane-2,2.4,col);
        }
        const xm=(scx+cx)/2;
        t(xm,y+16,phase<2?'A':'B',12,fg,'middle',650);
        path('M'+(scx+5)+' '+(y+28)+'H'+(cx-7)+'m-6 -5l6 5 -6 5',col);
        for(let k=0;k<32;k++)r(cx+(k%8)*coreW/8,y+6+Math.floor(k/8)*11,coreW/8-2.4,8.6,mix(col,72),1);
        if(i<3)r(2,y+hh-7,w-4,.7,axis);
      }
      const y=36+hh*4;
      r(2,y-6,w-4,.7,axis);
      for(let i=0;i<4;i++)for(let k=0;k<16;k++)r(4+i*26+(k%4)*4.5,y+7+Math.floor(k/4)*4.5,3.8,3.8,mix(fg,30),.3);
      t(108,y+21,thin?'4 个矩阵核未参与':'4 个 Tensor Core · 本例只发射标量 FP32 乘加',12,soft,'start');
      svg.setAttribute('viewBox','0 0 '+w+' '+(y+39));svg.setAttribute('height',y+39);svg.innerHTML=out;
      root.querySelector('#bw-msg').textContent=messages[phase];root.querySelector('#bw-count').textContent=(phase+1)+' / 4';
      prev.disabled=phase===0;next.textContent=phase===3?'重新演示':'下一步';
    }
    next.onclick=()=>{phase=(phase+1)%4;render()};prev.onclick=()=>{phase=Math.max(0,phase-1);render()};
    const observer = new ResizeObserver(render); observer.observe(root); render();
    return ()=>observer.disconnect();
  };
  