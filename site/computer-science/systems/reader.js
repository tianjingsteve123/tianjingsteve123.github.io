'use strict';
let data, current, traceIndex=0;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const paras = values => (Array.isArray(values) ? values : [values]).map(value => `<p>${esc(value)}</p>`).join('');
function bookText(ref) {
  if (typeof ref === 'string') return ref;
  return [ref.book || ref.book_id || ref.title, ref.chapter, Array.isArray(ref.sections) ? ref.sections.join('、') : ref.sections, ref.note].filter(Boolean).join(' · ');
}
const bookRefs = refs => (refs || []).map(bookText).join(' / ');
const lessonFor = id => data.lessons.find(lesson => lesson.id === id);
const unitFor = id => data.manifest.units.find(unit => unit.id === id);
const practiceCases = () => data.manifest.practice?.cases || [];
function readingTitle(id) {
  return data.manifest.practice?.titles?.[id] || lessonFor(id)?.title || unitFor(id)?.title || id;
}
const diagramFor = id => data.manifest.practice?.walkthroughs?.[id];

const sizeMenu = $('#type-settings');
function toggleType(show) {
  sizeMenu.hidden = !show;
  $('#type-toggle').setAttribute('aria-expanded', String(show));
}
function setType(size) {
  if (!['small','regular','large'].includes(size)) size = 'regular';
  document.documentElement.dataset.size = size;
  sizeMenu.querySelectorAll('[data-size]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.size === size));
  });
}
let preferredSize;
try { preferredSize = localStorage.getItem('systems-reader-type'); } catch {}
setType(preferredSize);
$('#type-toggle').addEventListener('click', () => toggleType(sizeMenu.hidden));
sizeMenu.addEventListener('click', event => {
  const size = event.target.closest('[data-size]')?.dataset.size;
  if (!size) return;
  setType(size);
  try { localStorage.setItem('systems-reader-type', size); } catch {}
});
function closeTypeOutside(event) {
  if (!event.target.closest('#type-toggle, #type-settings')) toggleType(false);
}
document.addEventListener('click', closeTypeOutside);
document.addEventListener('focusin', closeTypeOutside);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !sizeMenu.hidden) {
    toggleType(false);
    $('#type-toggle').focus();
  }
});
$('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  $('#reader').focus();
});
let destinations = [];
function updateLocation() {
  if (!destinations.length || $('#sections').offsetWidth === 0) return;
  const end = document.documentElement.scrollHeight - innerHeight - scrollY < 3;
  let index = end ? destinations.length - 1 : 0;
  for (let i = 1; i < destinations.length && !end; i++) {
    if (destinations[i].getBoundingClientRect().top > innerHeight * 0.32) break;
    index = i;
  }
  const buttons = $('#sections').querySelectorAll('button');
  if (buttons[index]?.hasAttribute('aria-current')) return;
  buttons.forEach(button => button.removeAttribute('aria-current'));
  buttons[index]?.setAttribute('aria-current','location');
}
function buildSectionNav() {
  const nav = $('#sections');
  destinations = [...$('#reader').querySelectorAll('[data-nav]')];
  nav.hidden = !destinations.length;
  nav.innerHTML = destinations.map(section =>
    `<button type="button" aria-controls="${section.id}">${esc(section.dataset.nav)}</button>`
  ).join('');
  updateLocation();
}
$('#sections').addEventListener('click', event => {
  const id = event.target.closest('button')?.getAttribute('aria-controls');
  if (!id) return;
  const section = document.getElementById(id);
  const group = section?.querySelector('details.topic-list');
  if(group) group.open = true;
  section.tabIndex = -1;
  section.focus({preventScroll:true});
  section.scrollIntoView({block:'start'});
});
window.addEventListener('scroll', updateLocation, {passive:true});
window.addEventListener('resize', updateLocation);

// Keep the original characters in program fragments, including <, &, and quotes.
function technicalText(text) {
  const fragments = /(#include <stdio\.h>|(?:print|add|printf|dis|int\.from_bytes|math\.isclose|range)\((?:[^()\n]|\([^()\n]*\))*\)|\b0x[\da-fA-F]+\b|\b(?:UINT_MAX|INT_MAX|INT_MIN)\b|-[EOScg](?:0)?(?=\s|[，。]))/g;
  return text.split(fragments).map((part, index) => index % 2 ? `<code>${esc(part)}</code>` : esc(part)).join('');
}
function lessonParagraphs(paragraphs) {
  return paragraphs.map(text => `<p>${technicalText(text)}</p>`).join('');
}

// Deterministic diagrams. All coordinates are in scene units, never processor cycles.
function sceneKit(w) {
  const colors = {
    base:['#ffffff','#b4cac2','#183b38'], teal:['#d9f2e9','#52a793','#096456'],
    blue:['#e1effc','#78a6ce','#245e92'], amber:['#ffeddc','#d2894e','#9b421a'],
    muted:['#f0f5f3','#c6d7d1','#536965'], ink:['#ffffff','#254845','#173c38'],
    solid:['#086757','#086757','#ffffff']
  };
  const ink = tone => tone==='solid' ? colors.teal[2] : colors[tone][2];
  const rect = (x,y,width,height,tone='base',radius=6) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${colors[tone][0]}" stroke="${colors[tone][1]}" stroke-width="1.2"/>`;
  const text = (x,y,label,tone='ink',size=15,weight=500,anchor='middle') =>
    `<text x="${x}" y="${y}" fill="${colors[tone][2]}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="central">${esc(label)}</text>`;
  const path = (d,tone='muted',width=2,dash='') =>
    `<path d="${esc(d)}" fill="none" stroke="${ink(tone)}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
  const dot = (x,y,r=4,tone='teal') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink(tone)}"/>`;
  const box = (x,y,width,height,label,tone='base',size=15) =>
    rect(x,y,width,height,tone)+text(x+width/2,y+height/2,label,tone,size,600);
  const group = (svg,active=false) => `<g${active?' data-emphasis=""':''}>${svg}</g>`;
  const wire = (d,active=false,tone='teal') => {
    const hue=active?tone:'muted';
    return `<path d="${esc(d)}" fill="none" stroke="${active?ink(tone):'#9bb5ae'}" stroke-width="${active?2.4:1.4}" stroke-linejoin="round" marker-end="url(#wire-${hue})"/>` +
      (active?`<path data-flow="" d="${esc(d)}" fill="none" stroke="${tone==='amber'?'#147767':'#e77b2e'}" stroke-linecap="round" stroke-width="5" pathLength="100" stroke-dasharray="13 116" stroke-dashoffset="15"/>`:'');
  };
  const defs='<defs>'+Object.keys(colors).map(tone=>
    `<marker id="wire-${tone}" refX="6" refY="4" orient="auto" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8"><path d="M0 0L8 4L0 8Z" fill="${tone==='muted'?'#9bb5ae':ink(tone)}"/></marker>`).join('')+'</defs>';
  return {w,rect,text,path,wire,dot,box,group,defs};
}
function travel(svg,dx,dy=0) {
  return `<g data-from="${dx},${dy}">${svg}</g>`;
}
// A lesson without bespoke geometry gets only its own named stages and their order.
function sequenceScene(steps,i,g) {
  const {w,box,text,wire,dot,path}=g, gap=(w-62)/Math.max(1,steps.length-1);
  const x=k=>31+k*gap;
  const row=steps.map((s,k)=> (k?wire(`M${x(k-1)+17} 51 H${x(k)-19}`,k===i):'')+
    dot(x(k),51,15,k===i?'teal':k<i?'blue':'muted')+text(x(k),51,k+1,'solid',15,600)).join('');
  const label=steps[i].label;
  const words=label.split(/\s+/), lines=[''];
  for (let word of words) {
    const limit=w<400?24:40;
    while(word.length>limit){lines.push(word.slice(0,limit));word=word.slice(limit);}
    if((lines.at(-1)+' '+word).length>limit) lines.push(word);
    else lines[lines.length-1]=(lines.at(-1)+' '+word).trim();
  }
  return row+path(`M${x(i)} 70 V87`,'teal')+g.rect(10,88,w-20,90,'teal')+
    lines.filter(Boolean).slice(0,3).map((s,j,a)=>text(w/2,133+(j-(a.length-1)/2)*23,s,'teal',16,600)).join('');
}

function foundationScene(id,i,g,alt) {
  const {w,rect,text,path,wire,dot,box,group}=g,c=w/2;
  const fill=(step,hue='teal')=>step===i?hue:step<i?'base':'muted';
  const band=(title,y=175,hue='teal')=>text(c,y,title,hue,17,600);
  const flow=(from,to,y,active)=>wire(`M${from} ${y} H${to}`,active);
  if(id==='CS05'){
    const value=alt?0x01020304:0x12345678;
    const bytes=Array.from({length:4},(_,j)=>((value >>> (8*(3-j)))&255).toString(16).padStart(2,'0'));
    const hex='0x'+bytes.join(''), dx=(w-90)/4;
    let s=text(10,24,'数值','muted',15,500,'start');
    for(let k=0;k<4;k++){
      const x=84+k*dx, mid=x+(dx-6)/2;
      s+=box(x,7,dx-6,34,bytes[k],i===4&&k===2?'amber':'blue',18);
      s+=text(mid,60,'+'+k,'muted',14);
      for (const [row,y] of [[1,75],[2,119]]) {
        const pos=row===1?3-k:k, on=i>=row, focus=i===4&&pos===2;
        const item=box(x,y,dx-6,34,on?bytes[pos]:'·',focus?'amber':on?(i===row?'solid':'teal'):'base',18);
        s+=i===row ? travel(item,(pos-k)*dx,7-y) : item;
      }
    }
    return s+text(10,60,'地址','muted',14,500,'start')+text(10,92,'小端','teal',15,600,'start')+
      text(10,136,'大端','teal',15,600,'start')+band([hex+'  ·  32 位','最低有效字节 '+bytes[3]+' 在 +0','最高有效字节 '+bytes[0]+' 在 +0','按各自的顺序读回 '+hex,'(value >> 8) & 0xff = 0x'+bytes[2]][i],178,i===4?'amber':'teal');
  }
  if(id==='CS03'){
    const b=w*.256,x=c-b/2,L=10,R=w-b-10;
    return text(L+b/2,28,'指针 p','blue')+text(c,28,'变量 x','teal')+text(R+b/2,28,'副本 copy','muted')+
      box(L,51,b,54,i?alt&&i>=3?'&copy':'&x':'—',i?'blue':'muted',20)+
      group(box(x,51,b,54,i<3||alt?'7':'12',i===3&&!alt?'amber':'solid',22),i===3)+
      (i===2?travel(box(R,51,b,54,'7','teal',22),x-R):box(R,51,b,54,i>1?(alt&&i>2?'12':'7'):'—',alt&&i===3?'amber':i>1?'teal':'muted',22))+
      (alt&&i>=3?wire(`M${L+b/2} 110 V129 H${R+b/2} V110`,true,'blue'):i?flow(L+b+3,x-5,78,i===1||i===3):'')+
      (i===2?flow(x+b+3,R-5,78,true):'')+
      (alt&&i>=3?text(c,145,'*p 与 copy 是同一处','blue',14):i>=1?path(`M${L+b/2} 112v16H${c}V112`,'blue',1.6)+text((L+b/2+c)/2,143,'*p 与 x 是同一处','blue',14):'')+
      band(['x = 7','p = &x','copy = x',alt?'p = &copy     *p = 12':'*p = 12',alt?'x = 7     *p = 12     copy = 12':'x = 12     *p = 12     copy = 7'][i],178);
  }
  if(id==='CS01'){
    const a=w*.28, right=w-a-10, mid=c-a/2;
    const p=(x,y,title,body,k)=>text(x+a/2,y,title,i===k?'teal':'muted',14)+
      group(box(x,y+15,a,38,i>=k?body:'·',i===k?'solid':fill(k),16),i===k);
    return p(10,19,'Python','add(2, 3)',0)+p(mid,19,'字节码','加载 · 加 · 返',1)+p(right,19,'整数',5,2)+
      flow(13+a,mid-4,53,i===1)+flow(mid+a+3,right-4,53,i===2)+
      wire(`M${right+a/2} 75 V121`,i===3)+text(right-6,99,'print · UTF-8',i===3?'teal':'muted',14,500,'end')+
      p(right,138,'输出字节','[53, 10]',3)+
      p(mid,138,'管道','fd = 1',4)+p(10,138,'od 读出','53  10',5)+
      flow(right-3,mid+a+5,172,i===4)+flow(mid-3,a+14,172,i===5);
  }
  if(id==='CS02'){
    const x=w*.32, b=w*.36;
    return box(8,70,x-36,56,'5 和 2',i?'blue':'solid',17)+
      [false,true].map((fp,k)=>{
        const y=52+k*94;
        return wire(`M${x-28} 98 H${x-15} V${y} H${x-4}`,i===1)+
          text(c,y-31,fp?'double':'int','muted',15)+
          box(x,y-19,b,38,i?(fp?'5.0 / 2.0':'5 / 2'):'—',i?fp?'blue':'teal':'base',17)+
          flow(x+b+2,w-78,y,i>=2)+group(box(w-74,y-19,66,38,i===3?fp?'2.5':'2':i===2?'cc':'—',i===3?'solid':fill(2),18),i===3);
      }).join('');
  }
  if(id==='CS04'){
    const a=(w-86)/3;
    return ['reading.c','预处理文本','目标文件'].map((v,k)=>{
      const x=10+k*(a+33);
      return text(x+a/2,22,['C','cc -E','cc -c'][k],'muted')+box(x,40,a,38,v,fill(k),15)+(k?flow(x-31,x-4,59,i===k):'');
    }).join('')+
    wire(`M${w-10-a/2} 81V121`,i===3)+text(w-21-a/2,101,'链接库中的 printf','blue',14,500,'end')+
    ['打印 12','add(7, 5)','reading'].map((v,k)=>{
      const x=10+k*(a+33);
      return group(box(x,125,a,38,i>=5-k?v:'·',fill(5-k)),i===5-k)+
        text(x+a/2,182,['main 返回 0','LLDB 断点','可执行文件'][k],'muted',14)+(k?flow(x-2,x-29,144,i===6-k):'');
    }).join('');
  }
  if(id==='CS06'||id==='PP01'){
    const bitmap=id==='PP01', changes=[9,1,15,0], slots=changes.slice(0,i);
    const dx=(w-57)/8;
    const first=alt?255:127, sum=first+1;
    const bits=[first,1,sum&255].map(n=>n.toString(2).padStart(8,'0'));
    const rows=bitmap?['字节 0','字节 1']:[first,'+ 1','和'];
    let s='';
    for(let k=0;k<rows.length;k++){
      const y=bitmap?33+k*68:11+k*45;
      s+=text(24,y+16,rows[k],'muted',14);
      for(let j=0;j<8;j++){
        const x=50+j*dx,pos=7-j+8*k;
        const val=bitmap?Number(slots.includes(pos)):bits[k][j];
        const active=bitmap?(pos===changes[i-1]||i===5&&val===1):k===2&&i>=2;
        const hue=active?(j===0||bitmap?'amber':'teal'):Number(val)&&k<2?'blue':'base';
        if(bitmap) s+=text(x+(dx-4)/2,y-13,pos,'muted',14);
        const tile=box(x,y,dx-4,32,!bitmap&&k===2&&i<2?'·':val,hue,18);
        s+=active?travel(tile,0,-11):tile;
      }
    }
    if(!bitmap) s+=path(`M10 94H${w-10}`,'muted',1);
    return s+band((bitmap?['输入   9, 1, 15, 0','9 = 8 × 1 + 1','1 = 8 × 0 + 1','15 = 8 × 1 + 7','0 = 8 × 0 + 0','输出   0, 1, 9, 15']:
      alt?['11111111 + 00000001','无符号  255 + 1 = 256','第 9 位进位为 1','无符号 0   /   补码 0','补码运算  −1 + 1 = 0']:['01111111 + 00000001','127 + 1 = 128','第 9 位进位为 0','无符号 128   /   补码 −128','128 超过补码上限 127'])[i],170,i===4?'amber':'teal');
  }
  if(id==='CS07'){
    const a=w*.32;
    return text(11,19,'unsigned int','muted',14,500,'start')+
      box(10,35,a,38,'UINT_MAX',fill(0),16)+
      wire(`M${a+14} 54 H${w-95}`,i===1)+text((a+w-80)/2,37,'+ 1u','teal')+
      group(box(w-90,35,80,38,i?'0':'·',i===1?'solid':'base',19),i===1)+
      path(`M10 90 H${w-10}`,'muted',1,'3 5')+
      text(11,109,'-1 < 1u','muted',15,500,'start')+
      group(box(10,133,a,44,i<2?'·':i===2?'-1':'UINT_MAX',i===3?'amber':'blue',16),i===3)+
      text(a+28,155,'<','muted',18)+box(a+45,133,55,44,i>=2?'1u':'·','teal',17)+
      flow(a+104,w-90,155,i===4)+box(w-85,133,75,44,i===4?'false':'·',fill(4),17);
  }
  if(id==='CS08'){
    if(!i){
      const xs=[8,68,w*.56,w-8];
      return ['符号','指数','小数'].map((s,k)=>{
        const x=xs[k],b=xs[k+1]-x-6;
        return text(x+b/2,35,s,'muted')+box(x,55,b,48,['0','1022','000…000'][k],['base','blue','teal'][k],19);
      }).join('')+band('1022 − 1023 = −1',135)+band('1 × 2⁻¹ = 0.5',176,'blue');
    }
    if(i<3){
      const a=w*.27,b=w*.73;
      return text(c,19,'相邻的两个 binary64 值','muted',15)+
        path(`M14 97H${w-14}`,'muted',1.4)+[a,b].map((x,k)=>box(x-67,41,134,32,k?'0.1 + 0.2':'0.3',k?'blue':'teal',16)+
        path(`M${x} 76V107`,k?'blue':'teal')+dot(x,97,5,k?'blue':'teal')).join('')+
        (i===2?group(text(c,128,'相差约 5.55 × 10⁻¹⁷','amber',16,600),true)+band('==  False     /     isclose  True') :band('两条路径分别舍入',151));
    }
    return ['(10¹⁶ − 10¹⁶) + 1','10¹⁶ + (−10¹⁶ + 1)'].map((s,k)=>{
      const y=44+104*k,active=i===3+k;
      return box(10,y-25,w*.59,50,s,active?'blue':'base',17)+flow(w*.59+14,w-84,y,active)+
        group(box(w-80,y-25,70,50,i>=3+k?k?'0.0':'1.0':'·',active?'solid':'base',18),active);
    }).join('')+text(c,96,i===3?'先抵消，和为 0':'括号内的和舍入回 −10¹⁶','amber',15,600);
  }
  if(id==='CS09'){
    const a=(w-56)/4;
    const values=[7,5,[0,7,12,36,36][i],i===4?4104:4096];
    return ['rdi','rsi','rax','rsp'].map((v,k)=>{
      const x=10+(a+12)*k,active=k===(i===4?3:2)&&i>0;
      return text(x+a/2,18,v,'muted')+group(box(x,34,a,40,values[k],active?'solid':i<1&&k<2?'blue':'base',19),active);
    }).join('')+band(['函数入口','复制 rdi 的值','7 + 5 = 12','12 + 12 × 2 = 36','rsp 增加 8 字节'][i],102)+
    text(10,137,'内存','muted',14,500,'start')+box(10,150,c-18,36,'[36]   999',i===3?'muted':'base')+
    box(c+2,150,c-12,36,'[4096]   0x400120',i===4?'blue':'base',15)+
    (i===4?text(c+3,135,'返回地址 → 指令指针','blue',14,600,'start'):'');
  }
  if(id==='CS10'){
    const dx=(w-20)/36;
    let s='';
    for(let r=0;r<3;r++){
      const x=10+12*r*dx;
      s+=text(x+6*dx,22,['0x3000','0x300c','0x3018'][r],i&&r===2?'teal':'muted',15);
      for(let k=0;k<12;k++){
        const field=k>=4&&k<8;
        const color=field?(i>=2&&r===2?'solid':'blue'):k===0||k===8?'teal':'base';
        s+=rect(x+k*dx,42,dx-1.8,35,color,1);
      }
    }
    s+=text(c,101,['每条 12 B，蓝色为 count','2 × 12 B = 24 B','0x3018 + 4 = 0x301c','01 02 00 00  ·  小端序'][i],'ink',16,600);
    if(i>=2){
      const r=10+30*dx;
      s+=wire(`M${r} 81V136H${c+4}`,true)+box(c-95,119,94,36,'count','teal',16);
    }
    return s+band(['tag  ·  填充  ·  count  ·  valid  ·  填充','rows[2]  →  0x3018','&rows[2].count','1 + 2 × 256 = 513'][i],178);
  }
  if(id==='CS11'){
    const b=w*.30,r=w-b-10,loop=i<2;
    return text(10+b/2,10,'比较时','muted',14)+text(r+b/2,10,loop?'累加后':'退出时','muted',14)+
      box(10,23,b,43,'n = '+[3,1,-1,-1][i],i===2?'amber':'blue',18)+
      flow(b+13,r-4,43,loop)+box(r,23,b,43,i?'sum = 4':'sum = 3',loop?'solid':'base',17)+
      wire(`M${r+b/2} 70V99H${10+b/2}V71`,loop)+text(c,82,'n − 2','muted',14)+
      wire(`M${17} 68V133`,!loop,'amber')+box(10,137,b,40,'jle 退出',loop?'muted':'amber')+
      flow(b+12,r-4,157,i===3)+box(r,137,b,40,i===3?'2 × 4 = 8':'mode = 2',fill(3),16)+
      text(c,186,i===3?'表项 2 → 翻倍':loop?'ZF 0    SF 0    OF 0':'ZF 0    SF 1    OF 0',loop?'teal':'amber',14);
  }
  if(id==='CODE01'){
    const a=42,k=c-36,r=w-66, b=alt?0:1;
    let s=box(9,26,a,35,'1','blue',18)+box(9,113,a,35,b,'blue',18);
    [0,1].forEach(v=>{
      const y=43+v*87, branch=70+v*21;
      s+=path(`M51 ${y} H${branch} V${v?53:120}`,'blue',1.7)+dot(branch,y,3,'blue');
      for(const [m,dst] of [[0,43],[1,130]]) s+=wire(`M${branch} ${y} V${dst+(v?10:-10)} H${k-4}`,i===2+m,'blue');
      s+=box(k,y-20,72,40,v?'AND':'XOR',fill(2+v),17)+flow(k+74,r-4,y,i===2+v)+
        text(r+27,y-28,v?'进位':'低位','muted',14)+box(r,y-15,55,34,i>=2+v?(v?(1&b):(1^b)):i?'?':'·',i>=2+v?'solid':'base',18);
    });
    return s+band(['a = 1     b = '+b,'进位 × 2 + 低位 × 1','1 XOR '+b+' = '+(1^b),'1 AND '+b+' = '+(1&b),alt?'01₂ = 1':'10₂ = 2','单个 OR 只亮一盏灯'][i],181);
  }
  if(id==='CC01'){
    const x=w*.27, right=w*.72;
    if(i<2){
      const b=(w-30)/6;
      return Array.from('2+3*4 ').map((v,k)=>{
        const a=15+b*k;
        return (k<5?box(a,25,b-5,40,v,'blue',19):'')+
          (i?(k<5?wire(`M${a+b/2-2} 68V112`,true):'')+box(a,116,b-5,40,['INT','PLUS','INT','STAR','INT','EOF'][k],'teal',15):'');
      }).join('')+band(i?'5 个词法单元和结束标记':'字符序列',183);
    }
    const root=i>=3, leaf=i===5;
    return (root?box(x-34,17,68,38,leaf?'14':'Add',i===3||leaf?'solid':'blue',18)+
      wire(`M${x} 57V79`,i===3)+wire(`M${x+36} 36H${right} V78`,i===3)+box(x-28,82,56,34,'2','base',17):'')+
      box(right-35,82,70,34,leaf?'12':'Mul',i===2||leaf?'solid':'blue',17)+
      [-1,1].map(k=>wire(`M${right} 118L${right+50*k} 150`,i===2)+box(right+50*k-22,154,44,32,k<0?'3':'4','teal',16)).join('')+
      (i>=4?group(text(x,145,leaf?'t0 = 12':'t0 = mul 3,4','amber')+text(x,173,leaf?'t1 = 14':'t1 = add 2,t0','teal'),true):
      i===2?text(x,105,'先结合 3 × 4','teal',16):'');
  }
  return '';
}

function fabricScene(id,i,g,alt) {
  const {w,rect,text,path,wire,dot,box,group}=g;
  const c=w/2, wide=w>400;
  const many=(n,make)=>Array.from({length:n},(_,k)=>make(k)).join('');
  const note=(line,tone='teal')=>group(text(c,182,line,tone,wide?16:14,600),true);
  const caption=(s)=>text(c,18,s,'ink',16,600);
  const route=(a,y,b,on,tone='teal')=>wire('M'+a+' '+y+' H'+b,on,tone);
  const unit=(x,y,b,t,u,tone)=>rect(x,y,b,47,tone)+text(x+b/2,y+14,t,tone,15,600)+text(x+b/2,y+33,u,tone,14);
  let s='';
  if(id==='INFRA-001'){
    // Compute ports fan out to independent planes. Other fabrics share no line on this drawing.
    const x=w-(wide?177:136), b=wide?144:102, a=b+10;
    const nodes=['GPU · CX-8','存储 I/O','主机 SSH','管理 BMC'];
    const lanes=['蓝面 · 400 GbE','绿面 · 400 GbE','IB 或 RoCE','带内 · 200 GbE','带外管理'];
    const on=k=>i===4||i===[1,1,2,3,3][k];
    const tone=k=>k===0?'blue':k===1?'teal':k===2?'amber':k===3?'blue':'teal';
    nodes.forEach((t,k)=>{
      const j=k?k+1:0, y=8+j*32;
      s+=box(10,y,b,k?26:58,t,i===0?'teal':on(j)?'ink':'base',14);
    });
    lanes.forEach((t,k)=>{
      const y=21+k*32, link=tone(k), active=on(k);
      s+=route(a,y,x-4,active,link);
      if(k<3) s+=dot(a+(x-a)*.45,y,4,active?link:'muted');
      s+=group(box(x,y-13,w-10-x,26,t,active?link:'base',14),active);
    });
    return s+note(['B300 节点的四类流量','每块 GPU 接入两个计算平面','存储走独立网络','SSH 与带外管理各有路径','沿各自的叶脊路径排查故障'][i]);
  }
  if(id==='INFRA-002'){
    const b=wide?107:71, a=b+10, r=w-a, dx=wide?66:48;
    s+=caption('B300  ·  每块 GPU 有 18 条 NVLink');
    [0,1].forEach(k=>{
      const x=k?r:10, active=i===(k?4:0), focus=i===(k?3:1);
      s+=rect(x,41,b,111,active?'teal':'base')+text(x+b/2,62,k?'目标 GPU':'源 GPU','ink',14);
      s+=group(box(x+7,79,b-14,35,'HBM',active?'solid':'muted',15),active);
      [65,129].forEach(y=>{s+=rect((k?r:a)-4,y-7,8,14,focus?'teal':'ink',2)});
    });
    [65,129].forEach((y,k)=>{
      const hue=k?'blue':'teal', l=c-dx, h=c+dx;
      s+=route(a+4,y,l-4,i===1,hue)+route(h,y,r-8,i===3,hue);
      s+=text((l+a)/2,y-15,'×9',hue,14,600)+text((r+h)/2,y-15,'×9',hue,14,600);
      s+=rect(l,y-28,dx*2,55,i===2?hue:'base')+text(c,y-14,'NVSwitch',hue,15,600);
      s+=path('M'+(l+10)+' '+(y+14)+' H'+(c-10)+' L'+(c+10)+' '+y+' H'+(h-10),'muted',1.6);
      s+=wire('M'+(l+10)+' '+y+' H'+(c-10)+' L'+(c+10)+' '+(y+14)+' H'+(h-10),i===2,hue);
    });
    return s+note(['从源 GPU 的显存取出数据','9 条链路接一颗交换芯片','交叉开关选择通往目标的出口','数据沿出口 NVLink 发出','目标 GPU 的显存收到数据'][i]);
  }
  if(id==='INFRA-004'){
    const left=wide?139:102, width=w-left-12;
    s+=rect(8,9,w-16,153,i===3?'teal':'base',9);
    const tiers=[['DGX',64,135],['Leaf',16,80],['Spine',8,29]];
    tiers.forEach(([name,count,y],k)=>{
      const tone=i<k?'muted':k===0?'teal':k===1?'blue':'amber';
      const n=k===0?32:count, h=k?22:11, d=width/n;
      s+=text(16,y,name+' × '+count,tone,15,650,'start');
      s+=group(many(count,j=>rect(left+(j%n)*d,y+(k?-11:Math.floor(j/32)*14-12),d-2,h,tone,2)),i===k);
      if(k){
        const yc=y+26;
        s+=many(4,j=>{
          const x=j<2?left+6+j*15:w-24-(j-2)*15;
          return path('M'+x+' '+(yc-12)+' V'+(yc+13),tone,i===k?3:1.5);
        });
        s+=text(left+width/2,yc,'512 条线缆',tone,14,600);
      }
    });
    return s+note(['64 台 DGX，共 512 块 GPU','节点端口接入 16 台叶交换机','叶交换机上联 8 台脊交换机','一个完整扩展单元（SU）'][i]);
  }
  if(id==='INFRA-005'){
    const b=wide?90:61, a=10+b, f=i===3, l=c-56, h=c+56;
    s+=caption('双平面计算网络');
    s+=box(10,68,b,54,'GPU',!i?'solid':'base');
    s+=box(w-a,68,b,54,'对端',f?'teal':'base');
    [52,138].forEach((y,k)=>{
      const on=k?i>=2:i===1||i===2, color=k?'teal':'blue';
      const port=k?107:83;
      const p='M'+a+' '+port+' L'+(a+21)+' '+y+' H'+(l-4);
      s+=wire(p,on,color);
      if(f&&!k){
        const x=(h+w-a)/2;
        s+=path('M'+h+' '+y+' H'+(w-a-21)+' L'+(w-a)+' '+port,'amber',2,'4 4');
        s+=path('M'+(x-7)+' 45 L'+(x+7)+' 59 M'+(x+7)+' 45 L'+(x-7)+' 59','amber',3);
      }else s+=wire('M'+h+' '+y+' H'+(w-a-21)+' L'+(w-a-3)+' '+port,on,color);
      s+=box(l,y-17,112,34,'平面 '+(k?'B':'A'),f&&!k?'amber':on?color:'base');
      s+=text(c,k?109:81,f&&!k?'链路中断':'400 GbE',f&&!k?'amber':color,14,600);
    });
    return s+note(['两条路径从同一块 GPU 出发','跟踪 A 平面上的数据','两侧都能分担流量','B 仍可用，带宽是否达标要实测'][i],f?'amber':'teal');
  }
  if(id==='INFRA-006'){
    const x=wide?155:132, b=wide?172:107, right=w-(wide?129:78);
    s+=caption('Q3450-LD  ·  144 个逻辑端口');
    s+=rect(10,38,104,118,i===0?'teal':'base');
    // A counting grid, not a physical port map.
    s+=many(144,k=>dot(18+(k%12)*8,52+Math.floor(k/12)*7,2.7,i===0||k===0||i>=2&&k===1?'teal':'muted'));
    s+=text(62,149,'数量示意','ink',14);
    s+=rect(x,38,b,118,i===2?'blue':'base');
    s+=text(x+b/2,55,'双端口模块','ink',14,600);
    [86,130].forEach((y,k)=>{
      const tone=i>=1+k?k?'blue':'teal':'muted';
      s+=box(x+6,y-15,b-12,30,'800 Gb/s',tone,14);
      s+=route(x+b,y,right-3,i===3,tone);
      s+=box(right,y-15,w-right-8,30,'对端 '+(k+1),i===3?tone:'base',14);
    });
    return s+note(['按整机清点逻辑端口','单个逻辑端口标称 800 Gb/s','模块合计 800 + 800 = 1,600 Gb/s','1.6 Tb/s 分属两个 800 Gb/s 端口'][i]);
  }
  if(id==='INFRA-008'){
    const a=wide?105:79, b=w-a, x=a+19, width=b-x+51, f=t=>Math.round(x+width*t);
    s+=box(10,10,a-10,30,'作业',!i?'amber':'base',14);
    s+=route(a,25,c-47,i===1)+box(c-43,10,86,30,'IB 端口',i===1?'teal':'base',14);
    s+=route(c+43,25,b-4,i===1)+box(b,10,a-10,30,'存储',i===1?'teal':'base',14);
    s+=text(c,55,'端口状态  Active',i===1?'teal':'muted',14);
    s+=rect(f(.36),70,f(.66)-f(.36),77,i===3?'amber':'muted',3);
    s+=text(12,87,'作业用时','ink',14,500,'start')+text(12,129,'累计错误','ink',14,500,'start');
    s+=path('M'+x+' 99 H'+f(.36)+' V78 H'+f(.66)+' V99 H'+f(1),'amber',i===0?3.5:2.5);
    const p=f(alt?.22:.43), q=f(alt?.29:.56);
    const curve='M'+x+' 142 H'+f(.15)+' V135 H'+p+' V126 H'+q+' V115 H'+f(1);
    s+=path(curve,i>=2?'teal':'muted',i===2?3.5:2);
    if(i>=2)s+=group(dot(p,126,4,'teal')+dot(q,115,4,'teal'),true);
    s+=path('M'+x+' 151 H'+f(1),'muted',1.2)+text(f(.51),161,'变慢时段','amber',14);
    s+=text(f(1),161,'时间 →','muted',14,500,'end');
    return s+note(['示意图中，作业在中段变慢','用 UFM 找出作业经过的端口',alt?'时段内没有新增错误':'时段内出现两次跳变',alt?'仅凭旧计数无法判断变慢的原因':'错误增加与作业变慢重合，原因仍待核实'][i]);
  }
  if(id==='INFRA-009'){
    const b=(w-20-3*(wide?40:21))/4, d=(w-20-b)/3;
    const labs=[['主机','内存'],['PCIe','网卡'],['存储网','IB/RoCE'],['并行','文件系统']];
    labs.forEach(([u,v],k)=>{
      const x=10+k*d;
      if(k) s+=route(x-d+b,38,x-3,i===k);
      s+=group(unit(x,14,b,u,v,i===k?'teal':'base'),i===k);
    });
    s+=text(c,82,'每个字节（B）含 8 个比特（b）','ink',15,550);
    const step=wide?34:24;
    s+=many(8,j=>box(c+(j-4)*step+1,98,step-3,26,'b',i===2&&j?'base':'blue',14));
    s+=group(text(c,148,['40 GB/s','40 × 8 = 320 Gb/s','40 Gb/s ÷ 8 = 5 GB/s','目标 > 40 GB/s'][i],i===2?'amber':'teal',20,650),true);
    return s+note(['以每节点 40 GB/s 为换算基准','只计有效数据，尚未计入开销','40 Gb/s 的链路远低于要求','看节点实际读写的有效字节数'][i]);
  }
  if(id==='INFRA-010'){
    const d=(w-16)/8, x=k=>8+(k+.5)*d;
    s+=box(10,11,w-20,34,'Quantum-X800  ·  跨机架计算网络',i===2?'blue':'base',15);
    for(let k=0;k<8;k++){
      const a=x(k), lit=!k||i===1||i===3||i===2&&k===1;
      const tone=lit?k===1&&i===2?'blue':'teal':'muted';
      if(i===2&&k<2)s+=wire(k?'M'+a+' 45 V72':'M'+a+' 75 V48',true,'blue');
      else s+=path('M'+a+' 45 V75',i>=2?'blue':'muted',1.6);
      s+=rect(a-d/2+3,75,d-6,83,tone,4);
      s+=text(a,91,'72',tone,16,650)+text(a,110,'GPU',tone,14,500);
      s+=many(3,j=>path('M'+(a-d*.25)+' '+(124+j*10)+' H'+(a+d*.25),tone,3));
    }
    return s+note(['单机架内，72 块 GPU 通过 NVLink 互连','8 个机架各有自己的 NVLink 域','换到相邻机架，数据要经过外部网络','扩展单元合计 8 × 72 = 576 块 GPU'][i]);
  }
  if(id==='INFRA-013'){
    const b=wide?106:78, a=10+b, m=c-(wide?77:59), z=w-a;
    s+=caption('Rubin NVL8  ·  两条路径');
    [63,132].forEach((y,k)=>{
      const hue=k?'blue':'teal', active=i===k+1;
      s+=box(10,y-20,b,40,k?'主机 CPU':'GPU 作业',!i&&!k?'solid':'base',14);
      s+=route(a,y,m-3,active,hue);
      s+=unit(m,y-24,w-2*m,k?'BlueField-4':'ConnectX-9',k?'DPU · DOCA':'SuperNIC',active?hue:'base');
      s+=route(w-m,y,z-3,i===3,hue);
      s+=box(z,y-20,b,40,k?'以太网':'计算网',i===3?hue:'base',14);
    });
    return s+note(['追踪 GPU 的作业流量','ConnectX-9 连接速率最高 800 Gb/s','BlueField-4 承担基础设施服务','计算网络与服务网络分别追踪'][i]);
  }
  if(id==='INFRA-015'){
    const edges=[10,c+9], b=c-19;
    s+=caption('示例  ·  两个 Pod 要一起启动');
    const off=i<2, left=c-72, right=c+72;
    s+=rect(c-139,35,278,44,i===1?'teal':'base',8);
    [left,right].forEach((x,k)=>{
      s+=box(x-51,42,102,30,'Pod '+(k?'B':'A'),i===1?'solid':'muted');
      const a=edges[k], host=a+b/2;
      s+=wire('M'+x+' 79 L'+host+' 107',i===2);
      s+=rect(a,110,b,48,off?'base':i===3?'blue':'teal');
      s+=text(host-31,134,'机架 '+(k+1),'ink',14,500);
      s+=box(host+6,119,58,30,'GPU',off?'muted':'teal',14);
    });
    if(i===1)s+=dot(c,57,5,'teal');
    if(i===3)s+=path('M'+(edges[0]+b-4)+' 134 H'+(edges[1]+4),'blue',3);
    return s+note(['先核对项目可用配额','资源凑齐，两个 Pod 成组准入','示例中两块 GPU 分处两个机架','结合排队时间、利用率和完工时间判断'][i]);
  }
  if(id==='INFRA-023'){
    const b=wide?140:101, x=w-10-b, a=10+b, t=c-(wide?68:46);
    [10,x].forEach((u,k)=>{
      s+=rect(u,10,b,133,i===4&&k?'teal':'base');
      s+=text(u+b/2,27,k?'对端':'本机','ink',14);
      s+=box(u+8,43,b-16,31,'GPU',i===(k?4:0)?'solid':'base');
      s+=wire(k?'M'+(u+b/2)+' 103 V77':'M'+(u+b/2)+' 74 V100',i===(k?4:2));
      s+=box(u+8,103,b-16,31,'HCA',i===(k?4:2)?'teal':'base');
    });
    s+=box(t,43,w-2*t,31,'本机 GPU',i===1?'teal':'base',14);
    s+=route(a-8,58,t-3,i===1);
    s+=box(t,103,w-2*t,31,'叶脊网络',i===3?'amber':'base',14);
    s+=route(a-8,119,t-3,i===3,'amber')+route(w-t,119,x+5,i===3,'amber');
    s+=text(c,157,['NCCL rank','nvbandwidth','HCA / NIC','ib_write_bw','AllReduce'][i],'blue',15,600);
    return s+note(['先核对进程与 GPU 的对应关系','本机 GPU 互传符合基线','核对网卡端口类型、状态和速率','跨节点带宽已低于正常值','排查跨机路径，再按相同条件重测'][i]);
  }
  return '';
}

function kernelScene(id,i,g,alt) {
  const {w,rect,text,path,wire,dot,box,group}=g;
  const h=w/2, span=w-24, pick=(n,c='teal')=>i===n?'amber':i>n?c:'muted';
  const note=lines=>group(text(h,181,lines[i],'teal',15,600),true);
  const grid=(x,y,n,m,dx,dy,color)=>Array.from({length:n*m},(_,k)=>{
    const a=k%n,b=Math.floor(k/n);
    return rect(x+a*dx,y+b*dy,dx-2,dy-2,color(a,b,k),2);
  }).join('');
  if (id==='INFRA-024') {
    // The two axes are linear. Axes limits are 360 FLOP/B and 2000 TFLOP/s.
    const x=54,r=w-132,X=n=>x+n*(r-x)/360,d=X(40),q=X(250),u=r+15;
    return text(12,18,'TFLOP/s','muted',14,600,'start')+
      path('M54 32 V135 H'+r,'muted',1.5)+
      path('M54 135 L'+q+' 35',i===1?'amber':'teal',3.5)+
      path('M'+q+' 35 H'+r,i===2?'amber':'blue',3.5)+
      path('M54 35 H'+q+' V135 M54 119 H'+d+' V135','muted',1,'3 4')+
      text(47,35,'2000','blue',14,600,'end')+text(47,119,'320','teal',14,600,'end')+
      dot(q,35,4,'blue')+text(q,150,'250','blue',14)+
      group(dot(d,119,5,'amber')+text(d,150,'40','amber',15,700),i<=2)+
      text(r,17,'FLOP/B','muted',14,600,'end')+
      ['40 FLOP/B','8 TB/s','Tensor Core','NVLink','InfiniBand'].map((s,k)=>
        group(box(u,9+31*k,w-u-9,26,s,i===k?'solid':k>2?'muted':'base',14),i===k)).join('')+
      note(['每搬 1 字节，做 40 次浮点运算','带宽上界  8 × 40 = 320 TFLOP/s','40 < 250，先碰到带宽上限','单卡算例用不到 NVLink','跨节点通信另测，图中没有这项流量']);
  }
  if (id==='INFRA-025') {
    // Same scale for both serial intervals, with all non-kernel time held fixed.
    const multiplier=alt?4:2, kernel=40/multiplier, elapsed=60+kernel;
    const a=12+span*.6,b=12+span*elapsed/100;
    return text(12,18,'原请求','ink',15,600,'start')+
      text(w-12,18,'100 ms','ink',16,650,'end')+
      box(12,33,a-14,34,'其余 60 ms',pick(1,'blue'))+
      box(a,33,w-a-12,34,'kernel 40 ms',pick(2))+
      path('M'+a+' 68 V101 M'+b+' 99 V141 M'+(w-12)+' 68 V141','muted',1,'3 4')+
      text(12,84,i<3?'若 kernel 速度变为 '+multiplier+' 倍':'优化后','teal',15,600,'start')+
      (i>=3?group(text(w-12,84,elapsed+' ms','teal',16,650,'end'),i===3):'')+
      box(12,102,a-14,34,'其余 60 ms',i<3?'muted':'blue')+
      group(box(a,102,b-a-2,34,i<3?'?':kernel+(alt&&w<400?'':' ms'),i<3?'muted':'solid',14),i===3)+
      (i>=3?path('M'+b+' 143 v5 H'+(w-12)+' v-5','amber',2)+
        text((b+w-12)/2,159,'−'+(100-elapsed)+' ms','amber',14,600):'')+
      (i===3?wire('M'+((a+b)/2)+' 69 V98',true):'')+
      note(['先固定同一批请求和服务目标','调度和 KV 访问仍占时间','算子中这段 kernel 占总时长的 40%','40 ÷ '+multiplier+' = '+kernel+' ms，省下 '+(100-elapsed)+' ms','100 ÷ '+elapsed+(alt?' ≈ ':' = ')+(100/elapsed).toFixed(2)+'×','再测通信和尾延迟，检查服务目标']);
  }
  if (id==='INFRA-026') {
    const a=Math.round(w*.4),x=a+30,d=(a-20)/4,dx=(w-x-27)/16;
    let s=text((a+12)/2,19,'Grid · 示意','ink',15,600)+
      rect(10,37,a,97,pick(0,'base'),6)+rect(17,43,d*2+2,85,pick(1,'teal'),4);
    for(let k=0;k<16;k++)s+=rect(20+k%4*d,47+Math.floor(k/4)*20,d-3,17,
      i>=2&&k===1?'solid':i===1&&k%4<2?'amber':'base',2);
    s+=text(10+a/2,150,['一次启动','选中 cluster','选中 CTA','CTA 内','CTA 内','CTA 内'][i],'teal',14,600)+
      path('M'+(20+d*2)+' 53 L'+x+' 37 M'+(20+d*2)+' 63 L'+x+' 133','muted',1,'4 4')+
      text((x+w-10)/2,19,'Warpgroup · 4 warps',i===3?'amber':'ink',14,600)+
      rect(x,37,w-x-10,97,pick(3,'base'),5);
    for(let k=0;k<4;k++){
      const y=44+22*k;
      s+=rect(x+7,y,w-x-24,17,i>=4&&k===1?'teal':'base',3);
      for(let n=0;n<32;n++)s+=dot(x+10+(n%16+.5)*dx,y+5.3+6.4*Math.floor(n/16),i===5&&k===1&&n===2?3.2:2,
        i===5&&k===1&&n===2?'amber':i>=4&&k===1?'teal':'muted');
    }
    return s+(i===5?wire('M'+(x+10+2.5*dx)+' 71 H'+(w-5)+' V129 H'+(w-38)+' V135',true,'amber')+
      box(x,138,w-x-10,24,'Tensor Core','teal',14):
      text((x+w-10)/2,150,'32 线程 / warp','muted',14))+
      note(['Grid 包含本次启动的所有线程块','多个 CTA 通过分布式共享内存协作','线程块内可用 SMEM 协作','四个 warp 组成一个 warpgroup','同一 warp 中各线程持有寄存器','选中线程提交 MMA，Tensor Core 执行']);
  }
  if (id==='INFRA-027') {
    const x=Math.round(w*.36)+21,d=Math.min(32,(x-35)/4),a=(x-10-4*d)/2;
    const band=(w-x-9)/16,y=37;
    let s=text(a+d*2,18,'4 × 4 示例','ink',15,600)+
      grid(a,y,4,4,d,d,(c,r)=>r===1?(i===1&&c<2?'amber':'teal'):'base');
    for(let k=0;k<4;k++)s+=text(a+(k+.5)*d-1,y+1.5*d-1,'abcd'[k],'teal',15,650);
    if(i===1)s+=path('M'+a+' '+(y+2*d)+' H'+(a+4*d)+' M'+(a+2*d)+' '+y+' V'+(y+4*d),'amber',2.5,'4 3');
    for(let k=0;k<2;k++){
      const top=43+70*k,t=k?'blue':'teal',offsets=k?[1,5,9,13]:[4,5,6,7];
      s+=text(x,top-20,k?'列优先':'行优先',t,15,600,'start')+
        text(w-10,top-20,k?'步长 4':'步长 1',t,14,600,'end')+
        grid(x,top,16,1,band,23,(c)=>offsets.includes(c)&&i>=2?t:'base');
      if(i>=2)s+=text(x,top+34,'偏移  '+offsets.join('  '),i===4?'amber':t,14,600,'start');
      if(i>=3)s+=wire('M'+(a+4*d+2)+' '+(y+1.5*d)+' L'+(x-4)+' '+(top+10),i===3,t);
      if(i===4)for(const index of offsets)s+=dot(x+(index+.5)*band-1,top+10.5,2.6,'amber');
    }
    return s+note(['同一行，按 a、b、c、d 读取','按 2 × 2 分块，定位块内下标','相同下标映射到两组元素偏移','全局内存中的位置随布局改变','地址越分散，可能需要更多访存事务']);
  }
  if (id==='INFRA-028') {
    const d=Math.round(w*.24),a=10+d,b=w-a;
    return text(10+d/2,19,'GMEM','blue',15,600)+
      grid(11,36,4,4,(d-1)/4,16,()=>i===0?'amber':'blue')+
      text(b+d/2,19,'SMEM','teal',15,600)+
      grid(b+1,36,4,4,(d-1)/4,16,(c,r)=>i>=3?'teal':i===2&&r<2?'blue':'base')+
      box(h-57,8,114,28,'线程 · 描述符',pick(1),14)+
      wire('M'+h+' 37 V50',i===1)+
      box(h-32,54,64,28,'TMA',pick(2))+
      wire('M'+(a+2)+' 68 H'+(h-36),i===2,'blue')+
      wire('M'+(h+33)+' 68 H'+(b-4),i===2||i===3)+
      path('M'+h+' 84 V104','muted',1.5,'3 3')+
      box(h-63,105,126,28,i<4?'mbarrier 等待':'mbarrier 完成',pick(4),14)+
      wire('M'+(b+d/2)+' 102 V139',i===5)+
      box(b-14,142,d+14,25,'Tensor Core',i===5?'solid':'muted',14)+
      text(12,153,['待搬运','已提交','搬运中','等待确认','本轮已就绪','消费者读取'][i],i<4?'amber':'teal',16,600,'start')+
      note(['先确定全局内存中的源块','描述符指定形状、步长和布局','传输期间，发出指令的线程可继续','线程会合不能证明数据已备好','确认本轮预期的字节已经到齐','消费者此时才可读取共享内存']);
  }
  if (id==='INFRA-029') {
    const c=Math.round(w*.27),x=10+c,t=w-10-c;
    let s=text(h,18,'三块数据依次写入缓冲区  0 → 1 → 0','ink',15,600)+
      box(10,73,c,40,'生产者',i===0||i===1||i===5?'teal':'base')+
      box(t,73,c,40,'消费者',i===3||i===4?'teal':'base')+
      rect(h-52,64,104,60,i===5?'blue':pick(2),6)+
      text(h,80,'缓冲区 0','ink',15,600)+
      text(h,106,['第一轮','登记字节','写入块 A','读取块 A','读完块 A','下一轮'][i],'teal',14,600)+
      wire('M'+(x+2)+' 92 H'+(h-56),i===1||i===2)+
      wire('M'+(h+53)+' 92 H'+(t-4),i===3)+
      wire('M'+h+' 63 V45 H'+(t+c/2)+' V69',i===3,'teal')+
      wire('M'+(t+c/2)+' 115 V149 H'+(10+c/2)+' V117',i===5,'amber')+
      box(h-36,33,72,24,'full',i===3?'solid':'base',14)+
      box(h-36,137,72,24,'empty',i===5?'amber':'base',14);
    return s+note(['选择第 0 号缓冲区和当前阶段','为本轮登记参与条件和传输量','异步引擎填充缓冲区','full 放行，消费者读第一块','读完后才可交还这片存储','收到 empty 才能重写 0 号缓冲区']);
  }
  if (id==='INFRA-030') {
    const m=h-10,edge=w-124,first=10,dx=(m-80)/4;
    let s=text((m-70)/2+10,19,'SMEM','blue',15,600)+
      box(first,35,dx*4,32,'A 块',pick(0,'blue'))+box(first,75,dx*4,32,'B 块',pick(0,'blue'))+
      wire('M'+(first+dx*4+2)+' 50 L'+(m-46)+' 62',i===2,'blue')+
      wire('M'+(first+dx*4+2)+' 91 L'+(m-46)+' 80',i===2,'blue')+
      box(m-50,8,100,25,'tcgen05',pick(1),14)+wire('M'+m+' 34 V49',i===1)+
      rect(m-42,53,84,39,pick(2))+
      text(m,72,'MMA','teal',17,650)+
      wire('M'+(m+43)+' 72 H'+(edge-4),i===2||i===3)+
      text(edge+57,19,'TMEM','teal',15,600)+
      grid(edge,36,7,4,16,16,(a,b)=>i<3?'base':a===2?'amber':'teal')+
      text(edge+55,112,'按列分配','muted',14)+
      wire('M'+(edge+112)+' 65 H'+(w-8)+' V150 H'+(m+52),i===4)+
      box(m-47,135,94,30,'寄存器',pick(4),14)+
      wire('M'+(m-49)+' 150 H'+(first+dx*4+4),i===5)+
      box(first,135,dx*4,30,'GMEM',i===5?'solid':'muted',14);
    return s+note(['共享内存提供 A 和 B 的数据块','选中的线程提交矩阵乘加指令','Tensor Core 逐块计算乘积','沿 K 维累加，结果继续留在 TMEM','MMA 完成后，warp 协同读入寄存器','等待读回完成，再转换精度并写出']);
  }
  if (id==='INFRA-031') {
    const a=Math.round(w*.29),x=10+a,b=w-x;
    let s='';
    ['Q','K','V'].forEach((name,j)=>{
      const y=10+j*35;
      s+=box(10,y,35,29,name,pick(0,'blue'))+
        grid(48,y,4,2,(a-38)/4,15,(c,r)=>i>=1&&(j===0||r===1)?'teal':'base');
    });
    s+=text(10+a/2,126,i?'SMEM 分块':'GMEM','teal',15,600)+
      wire('M'+(x+1)+' 25 H'+(h-51),i===2)+wire('M'+(x+1)+' 60 L'+(h-51)+' 41',i===2)+
      box(h-47,13,94,39,'Q × Kᵀ',pick(2),15)+
      wire('M'+(h+48)+' 32 H'+(b-4),i===3)+
      box(b,13,a,39,'指数权重',pick(3),15)+
      wire('M'+(b+a/2)+' 55 V79',i===3||i===4)+
      text(b+a/2+15,66,'W','teal',14,600)+
      box(b,83,a,39,'W × V',pick(4),15)+
      wire('M'+(x+1)+' 95 H'+(b-4),i===4,'blue')+
      wire('M'+(b+a/2)+' 124 V148 H'+(h+54),i===5)+
      box(h-50,134,100,28,'归一化 O',i===5?'solid':'muted',14);
    return s+note(['若完整存分数，4096² × 4 B = 64 MiB','TMA 搬入 Q 和当前的 K、V 块','第一次 MMA 在 TMEM 中得到分数块','按行更新最大值和分母，算出权重 W','第二次 MMA 把当前块贡献加入累加值','所有块处理完后再归一化并写回']);
  }
  return '';
}

// Serving diagrams follow the published examples. Horizontal dimensions do not encode runtime.
function servingScene(id, i, g, alt) {
  const {w, rect, text, path, wire, dot, box, group} = g;
  const mid = w / 2, span = w - 24;
  const caption = s => group(text(mid, 181, s, 'ink', 15, 600), true);
  const row = (count, draw) => Array.from({length:count}, (_,j)=>draw(j)).join('');
  const phase = (n, active='teal') => i < n ? 'muted' : i === n ? active : 'base';

  if (id === 'INFRA-032') {
    // Draw the outward path and return across the same three process boundaries.
    const l = mid - 27, r = mid + 27, cw = l - 12, x = r + cw/2;
    const owner = (n, left, top, name, sub) => {
      const active = i === n || (i === 4 && n < 2);
      return rect(left, top, cw, 56, active ? 'teal' : 'base', 9)
        + text(left+cw/2, top+17, name, active?'teal':'ink', 16, 650)
        + group(text(left+cw/2, top+39, sub, active?'teal':'muted', 14), active);
    };
    const forward = i < 4;
    return owner(0,12,9,'客户端',i===4?'接收 token':'发送提示词')
      + owner(1,r,9,'API server',i===4?'流式返回':'将提示词切成 token')
      + owner(2,r,106,'Engine Core',i===4?'处理输出':'调度与 KV 分配')
      + owner(3,12,106,'GPU worker',i===4?'交回结果':'执行前向计算')
      + wire(forward?`M${l+1} 37 H${r-5}`:`M${r-1} 37 H${l+5}`,i===1||!forward)
      + wire(forward?`M${x} 66 V101`:`M${x} 105 V70`,i===2||!forward)
      + wire(forward?`M${r-1} 134 H${l+5}`:`M${l+1} 134 H${r-5}`,i===3||!forward)
      + group(text(12+cw/2,85,['请求发出','输入处理','选入本步','开始计算','结果返回'][i],'amber',15,650),true)
      + caption(['客户端通过 HTTP 提交提示词','输入处理完成，等待调度','选中请求并准备所需的缓存','模型执行器开始前向计算','API 服务把输出送回客户端'][i]);
  }

  if (id === 'INFRA-033') {
    // Only the first four outputs are expanded. TTFT ends at the first streamed token.
    const left=14, length=w-28, first=left+length*0.405, gap=length*0.145;
    const out = n => first+gap*n;
    const queue=length*0.135;
    const emitted = [0,0,1,1,2,4][i];
    const measure=(a,b,name,active,tone) => {
      const t = active?tone:'muted';
      return path(`M${a} 132 V140 H${b} V132`,t,1.6)
        + text((a+b)/2,152,name,t,14,650);
    };
    return text(left,18,'提示词 2,048 个 token','ink',15,600,'start')
      + text(w-left,18,'目标输出 128 个','blue',14,500,'end')
      + box(left,38,queue-2,31,'排队',phase(0),14)
      + box(left+queue,38,first-left-queue-2,31,'预填充',phase(1),15)
      + row(3,n=>box(out(n)+1,38,gap-2,31,'解码',phase(n?5:3,'blue'),14))
      + text(w-14,54,'…','muted',16,600,'end')
      + path(`M${left} 94 H${w-12}`,'muted',1.5)
      + dot(left,94,4,'teal') + text(left,114,'到达','muted',14,500,'start')
      + row(4,n=>{
        const visible=n<emitted;
        const t=visible?(n?'blue':'teal'):'muted';
        return group(path(`M${out(n)} 71 V94`,t,1.6,visible?'':'3 3')
          +dot(out(n),94,visible?5:3,t)+text(out(n),114,`#${n+1}`,t,15,600),visible && n===emitted-1);
      })
      + measure(left,first,'TTFT',emitted>0,'teal')
      + row(3,n=>measure(out(n),out(n+1),'ITL',emitted>=n+2,'blue'))
      + caption(['示意时间轴，横向距离不代表耗时','预填充建立提示词的 KV 历史','首个 token 发出，TTFT 到此为止','解码读取历史，再追加新的 KV','第二个 token 发出，得到第一个 ITL','这里只展开前四个输出和三个间隔'][i]);
  }

  if (id === 'INFRA-034') {
    // Each lane totals 32 layers × 8 KV heads × 128 elements × 2 bytes.
    const heads=alt?4:8, laneKiB=32*heads*128*2/1024, totalKiB=2*laneKiB;
    const left=12, a=span*.23, b=span*.30, c=span*.29, bx=mid-b/2-8, cx=w-left-c;
    const branch=(j,tone)=>{
      const y=39+j*45, lane = j?'V':'K';
      return (i===3?'':wire(`M${left+a} 78 H${bx-12} V${y+17} H${bx-4}`,i===1,tone))
        + box(bx,y,b,34,i>=1?lane+'  '+laneKiB+' KiB':lane,i>=1?tone:'muted',15)
        + (i===3?'':wire(`M${bx+b} ${y+17} H${cx-15} V78 H${cx-5}`,i===2,tone));
    };
    return text(mid,19,'32 层 · '+heads+' 个 KV 头 · 维度 128 · BF16','ink',15,600)
      + box(left,57,a,42,i===3?'下一步 Q':'1 token',i===3?'amber':'teal',15)
      + branch(0,'teal') + branch(1,'blue')
      + rect(cx,46,c,64,i>=2?'teal':'muted',8)
      + text(cx+c/2,65,'每个 token','ink',14)
      + group(text(cx+c/2,90,i>=2?totalKiB+' KiB':'K + V',i>=2?'teal':'muted',17,650),i===2)
      + (i===3 ? wire(`M${cx+c/2} 111 V142 H${left+a/2} V104`,true,'amber')
        + text(mid,156,'读取已有的 K 和 V','amber',14,600)
        : group(text(mid,146,['各层分别保存自己的键和值','每份需要 32 × '+heads+' × 128 × 2 字节',laneKiB+' KiB + '+laneKiB+' KiB = '+totalKiB+' KiB','',
          '4,096 × '+totalKiB+' KiB = '+(4096*totalKiB/1024)+' MiB'][i],
          i===4?'teal':'ink',16,600),true))
      + caption(['按每个 token 计算理论用量','K 和 V 分开计算，再相加','查询向量 Q 不计入这笔缓存','新查询可以复用之前保存的状态','单序列理论值，未计分片或分配开销'][i]);
  }

  if (id === 'INFRA-035') {
    const table=alt?[2,7,9]:[7,2,9], physical=[2,7,9], tones=['teal','blue','amber'];
    const col=span/3, cell=col-8, center=j=>12+(j+.5)*col;
    return row(3,j=>{
      const x=center(j)-cell/2, sw=cell/4, tone=tones[j];
      const target=physical.indexOf(table[j]);
      return row(4,k=>{
        const token=4*j+k;
        return box(x+k*sw+1,10,sw-2,27,token<10?String(token):'·',token===5?'solid':token<10?(i?tone:'base'):'muted',14);
      })
        + box(x,44,cell,30,i>=2?`L${j} → P${table[j]}`:i===1?'L'+j:'',i?tone:'muted',15)
        + (i>=2?wire(`M${center(j)} 75 C${center(j)} 96 ${center(target)} 96 ${center(target)} 112`,i>=3,tone):'');
    }) + row(3,j=>{
      const l=table.indexOf(physical[j]), tone=i>=3?tones[l]:'muted';
      return rect(center(j)-cell/2,117,cell,45,tone)
        + text(center(j),130,'P'+physical[j]+(i===4?' · '+['①','②','③'][l]:''),tone,15,650)
        + group(text(center(j),150,i>=3?['0 – 3','4 – 7','8 – 9'][l]:'· · ·',tone,14,550),i===3);
    }) + caption(['十个 token，位置从 0 排到 9','每四个位置一块，末块还剩两格','查表，表项依次为 '+table.join('、'),'下排仅列出这三个物理块和位置范围','逻辑读取顺序为 P'+table.join(' → P')][i]);
  }

  if (id === 'INFRA-036') {
    const cw=(span-24)/2, count=[1,4,4,5,0][i], active=[1,1,1,2,0][i];
    return row(2,j=>{
      const x=12+j*(cw+24), width=(cw-16)/4;
      const retained=alt&&i===4&&j===0;
      const held=j<active||retained, tone=held?(j?'blue':'teal'):i===2?'amber':'muted';
      const title=retained?'仍有 1 个引用':alt&&j===0&&i>=1?'共享前缀':held?`逻辑块 ${j}`:(i===2?'申请新块':'空闲块');
      return rect(x,10,cw,85,tone,9) + text(x+cw/2,29,title,tone,15,600)
        + row(4,k=>{
          const n=j*4+k+1;
          return group(box(x+10+k*width,48,width-4,34,n<=count||retained?String(n):'·',n<=count||retained?'solid':'base',15),
            i===1&&n>1&&n<=4||i===3&&n===5);
        });
    }) + (i===2||i===3?wire(`M${mid+47} 135 H${w-12-cw/2} V101`,true,i===2?'amber':'blue'):'')
      + group(box(mid-47,118,94,34,['第 1 个','第 4 个','第 5 个','第 5 个',alt?'归还 1 块':'已归还'][i],i===2?'amber':'base',15),true)
      + caption(['占用一块，末块还空三格',alt?'第一块填满，另一个请求复用此前缀':'第四个 token 刚好填满第一块','第五个 token 需要另一块','两块中共有五个槽位在使用',alt?'另一个请求仍在读取第一块':'本例没有共享，结束后两块都归还'][i]);
  }

  if (id === 'INFRA-037') {
    const x=49, dx=(w-x-12)/5, dy=35;
    const shown=[0,1,1,2,4,5][i], names=['A','B','C'], tones=['teal','blue','amber'];
    const start=[1,1,2], last=[2,4,5];
    return text(23,22,'请求','muted',14)
      + row(5,k=>text(x+(k+.5)*dx,22,`步 ${k+1}`,shown===k+1?'teal':'muted',14,600))
      + row(3,j=>{
        const y=42+dy*j;
        return text(23,y+14,names[j],tones[j],17,650)
          + row(5,k=>{
            const n=k+1, left=x+k*dx+2, width=dx-4;
            const member=n>=start[j] && n<=last[j] && n<=shown;
            if(!shown && k===0 && j<2) return box(left,y,width,28,'等待','muted',14);
            if(!member) return path(`M${left} ${y+14} h${width}`,'muted',1,'3 5');
            const tag=n===last[j]&&j!==2?'结束':i===1?'入批':i===2?'前向':n===2&&j===2?'加入':names[j];
            return group(box(left,y,width,28,tag,tones[j],14),n===shown);
          });
      })
      + row(5,k=>text(x+(k+.5)*dx,158,k<shown?['AB','ABC','BC','BC','C'][k]:'·','ink',14,600))
      + caption(['A、B 已到达，等待第一次选择','第 1 步先选中 A 和 B','前向计算完成后检查各自的输出','第 2 步 C 加入，步末 A 结束','B 在第 4 步结束，释放所占的块','第 5 步只剩 C，批次成员随步变化'][i]);
  }

  if (id === 'INFRA-038') {
    const a=span*.24,b=span*.295,c=span*.24,l=12,m=mid-b/2,r=w-12-c;
    return text(mid,18,'示例 · A 与 B 各需一个独占块','ink',15,600)
      + row(2,j=>{
        const y=39+j*65, t=j?'blue':'teal';
        const pick=i>=1 && !(i===5&&!j), cache=(j?i>=2:i<5);
        const job=j?'B':'A';
        const state=!j&&i===5?'完成':i>=1?'选中':j?'等待':'运行';
        const slot=cache?job+' 的块':!j?'已归还':'空闲块';
        const result=i===5?(!j?'退出':'继续'):i===4?'前向计算':i===3?'按表读取':'待执行';
        return box(l,y,a,46,job+' '+state,pick?t:'base',15)
          + wire(`M${l+a+1} ${y+23} H${m-5}`,i===1||i===2,t)
          + rect(m,y,b,46,cache?t:'muted')
          + text(mid,y+14,slot,cache?t:'muted',14,600)
          + group(text(mid,y+33,cache?'映射有效':'可分配',cache?t:'muted',14),i===2||i===5)
          + wire(`M${m+b+1} ${y+23} H${r-5}`,i===3||i===4,t)
          + box(r,y,c,46,result,i>=3&&cache?t:'muted',15);
      })
      + caption(['有空闲块，B 仍须等调度器选中','调度器选中 B，还要为它分配空间','B 拿到空闲块，A 仍用原来的块','通过各自的块表定位历史','执行器利用有效映射进行前向计算','A 结束，归还其独占块，B 继续'][i]);
  }
  return '';
}

// One timeline per route. Its index is a teaching step, not a clock or a progress record.
let releaseMotion;
function motionBar(ns,count) {
  const paths={
    prev:'M18 5 8 12l10 7V5ZM5 5h2v14H5z', next:'M6 5l10 7-10 7V5Zm11 0h2v14h-2z',
    play:'M6 3.75v16.5L20 12z', pause:'M5 4h5v16H5zm9 0h5v16h-5z',
    reset:'M12 4a8 8 0 1 1-7.8 9.8l2-.45A6 6 0 1 0 8 7.5L11 11H3V3l3.5 3.1A8 8 0 0 1 12 4z'
  };
  const icon=k=>`<svg class="motion-${k}" width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${paths[k]}"/></svg>`;
  const btn=(k,label)=>`<button data-${k} id="${ns}-${k}" type="button" title="${label}" aria-label="${label}">${icon(k)}${k==='play'?icon('pause'):''}</button>`;
  return `<div class="motion-controls" role="group" aria-label="推演控制">
    ${btn('prev','上一步')}${btn('play','播放')}${btn('next','下一步')}
    <input data-seek type="range" aria-label="${ns==='gpu'?'演示步骤':'推演步骤'}" value="0" min="0" max="${count-1}" step="1">
    <span id="${ns}-position" data-position></span>
    <select data-speed aria-label="播放速度"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
    ${btn('reset','复位')}
  </div>`;
}
function motionPlayer(root,ns,count,paint,describe,reset=()=>{},initial=0) {
  releaseMotion?.();
  const listener=new AbortController(), opts={signal:listener.signal};
  const get=key=>root.querySelector('[data-'+key+']');
  const prev=get('prev'), play=get('play'), next=get('next'), seek=get('seek'), speed=get('speed');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const wrap=!!root.querySelector('#soft-steps');
  let index=initial, timer, running=false, effects=[];
  root.dataset.motion=ns;
  function settle(){
    for(const effect of effects) effect.cancel();
    effects=[];
  }
  function animate(){
    if(reduce.matches || document.hidden || !root.animate) return;
    const duration=620/Number(speed.value);
    const tween=(el,frames,ms=duration)=>effects.push(el.animate(frames,{duration:ms,easing:'cubic-bezier(.23,.56,.35,1)'}));
    for(const el of root.querySelectorAll('[data-flow]')){
      tween(el,[{strokeDashoffset:'15',opacity:0},{strokeDashoffset:'-5',opacity:1,offset:.18},
        {strokeDashoffset:'-85',opacity:1,offset:.83},{strokeDashoffset:'-103',opacity:0}]);
    }
    for(const el of root.querySelectorAll('[data-from]')){
      const [x,y]=el.dataset.from.split(',').map(Number);
      tween(el,[{transform:'translate('+x+'px,'+y+'px)',opacity:.4},{transform:'translate(0px,0px)',opacity:1}]);
    }
    for(const el of root.querySelectorAll('[data-emphasis],#gemm-rows button[aria-pressed=true],.gpu-box:has(button:enabled)'))
      tween(el,[{opacity:.42},{opacity:1}],duration*.75);
  }
  function refresh() {
    root.dataset.frame=String(index);
    root.dataset.playing=String(running);
    const last=index===count-1;
    const setLabel=(b,s)=>{b.title=s;b.setAttribute('aria-label',s);};
    setLabel(play,running?'暂停':last?'重新播放':'播放');
    setLabel(next,last&&wrap?'回到第一步':'下一步');
    seek.value=String(index);
    seek.setAttribute('aria-valuetext',describe(index));
    get('position').textContent=(index+1)+' / '+count;
    prev.disabled=!index;
    next.disabled=last&&!wrap;
  }
  function pause() {
    clearTimeout(timer);
    running=false;
    settle();
    refresh();
  }
  function display(n,moving=true) {
    settle();
    index=Math.max(0,Math.min(count-1,n));
    paint(index);
    refresh();
    if(moving) animate();
  }
  function jump(n,moving=true){pause();display(n,moving);}
  function schedule() {
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!running || document.hidden || !root.isConnected) return pause();
      display(index+1);
      if(index===count-1){ running=false; refresh(); }
      else schedule();
    },2600/Number(speed.value));
  }
  play.onclick=()=>{
    if(running) return pause();
    const bounds=artwork.getBoundingClientRect();
    if(bounds.top>=innerHeight || bounds.bottom<=0) artwork.scrollIntoView({block:'center',behavior:'instant'});
    if(index===count-1) display(0,false);
    running=true;refresh();schedule();
  };
  seek.oninput=()=>jump(Number(seek.value),false);
  prev.onclick=()=>jump(index-1);
  next.onclick=()=>jump(index===count-1&&wrap?0:index+1);
  get('reset').onclick=()=>{pause();speed.value='1';reset();display(initial,false);};
  speed.onchange=()=>{if(running)schedule();};
  root.addEventListener('pointerdown',e=>{
    if(!e.target.closest('[data-play],[data-speed]'))pause();
  },opts);
  root.addEventListener('keydown',e=>{
    if(e.target.matches('select,input') || !e.target.closest('.motion-controls,#trace-steps,#trace-scene'))return;
    const keys={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:count-1};
    if(!Object.hasOwn(keys,e.key))return;
    e.preventDefault();jump(keys[e.key]);
    if(e.target.closest('#trace-steps')) root.querySelector('[data-step][aria-pressed=true]')?.focus({preventScroll:true});
  },opts);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')pause();},opts);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},opts);
  window.addEventListener('pagehide',pause,opts);
  reduce.addEventListener('change',pause,opts);
  const artwork=root.querySelector('#trace-scene')||root;
  const observer=new IntersectionObserver(rows=>{if(!rows.at(-1).isIntersecting)pause();});
  observer.observe(artwork);
  releaseMotion=()=>{pause();observer.disconnect();listener.abort();releaseMotion=null;};
  refresh();
  return {jump,pause,sync(n){pause();index=n;refresh();animate();}};
}

const engineeringScenes = {
  "INFRA-001": ["DGX B300 上的四类流量各走哪个端口", [
    ["四类流量", "登录、读文件、管理设备和交换 GPU 数据各有自己的网络，排查时先找出变慢的操作。"],
    ["2 × 400 GbE", "每块 GPU 经 ConnectX-8 分接蓝、绿两侧，一侧故障时另一侧还有机会传输。"],
    ["存储路径", "文件能正常读出，说明这次读请求走通了存储网络，计算链路仍可能有故障。"],
    ["SSH 与 BMC", "SSH 经主机服务网络登录，管理接口 BMC 另走带外网络，二者要分开检查。"],
    ["计算平面", "沿两侧的叶交换机和脊交换机分别查路由与流量，看慢下来的作业还在用哪一侧。"]
  ]],
  "INFRA-002": ["两颗交换芯片怎样连接八块 GPU", [
    ["源端 HBM", "选定发送数据的 GPU 后，从它的显存出发，沿着这批字节经过的器件找下去。"],
    ["9 + 9", "同一块 GPU 的两组端口各接一颗芯片，这就给同一对通信端点提供了并行路径。"],
    ["交叉开关", "字节到达芯片入口后，交叉开关按目标 GPU 选择出口，图中折线表示这次选择。"],
    ["出口链路", "选好出口之后，还要经过目标一侧的物理链路，字节才能从芯片到达接收端。"],
    ["目标端 HBM", "把终点放在接收端显存，就能看清这次传输经过了两端的链路和中间的交换芯片。"]
  ]],
  "INFRA-004": ["节点减半时，哪些端口留给扩容", [
    ["512 GPU", "一个扩展单元按满配规划，首期只接入 32 台时，另一半节点的位置仍需预留。"],
    ["16 台叶交换机", "从叶交换机往下数，整套设计有 512 条节点线缆，分期接入会留下空端口。"],
    ["8 台脊交换机", "往上还要单独清点叶脊之间的线缆，削减上联会改变节点间可选的路径。"],
    ["1 个 SU", "保留完整的叶脊拓扑，首批节点能沿原定路径通信，下一批也有确定的端口可接。"]
  ]],
  "INFRA-005": ["断开一条光链路后，数据从哪里走", [
    ["双平面", "同一块 GPU 可以经两个独立平面抵达对端，先看每条路径各自承担的流量。"],
    ["A · 400 GbE", "上方链路标着 400 GbE。这个速率只算 A 平面，还没把另一条路径算进去。"],
    ["A + B", "两侧畅通时可以分担流量，判断故障影响还要留出作业正常运行时的带宽作对照。"],
    ["仅 B 可用", "A 断开后，作业可能还能通过 B 继续传输。把此时测得的带宽和作业要求的下限比一比。"]
  ]],
  "INFRA-006": ["模块上的 1.6T 怎样分到两个端口", [
    ["144 个端口", "左边每个点代表一个逻辑端口，排成方阵方便清点，实际面板布局另查设备图。"],
    ["800 Gb/s", "挑出其中一个逻辑端口，沿这一条连接计算时，只取该端口规格表中的速率。"],
    ["1.6 Tb/s", "把同一模块内两路的标称速率相加，得到 1,600 Gb/s 的合计值。"],
    ["2 × 800 Gb/s", "右侧两条线分别接入各自的对端，只接一条时，可用的端口速率仍是单路的数值。"]
  ]],
  "INFRA-008": ["端口报错时，作业也在变慢吗", [
    ["变慢时段", "先把作业用时升高的区间圈出来，沿同一条时间轴查看端口在这段时间发生了什么。"],
    ["Active", "拓扑图能指出作业经过哪个端口，即使端口正在传输数据，也可能发生拥塞或错误恢复。"],
    ["计数增量", "用窗口末尾的计数减去起点读数，左边较早发生的那次跳变就不会计入本次增量。"],
    ["时间重合", "沿途计数升高与作业变慢恰好重合，还要对照当时的拥塞信号和路由才能追查原因。"]
  ]],
  "INFRA-009": ["从内存到文件系统，沿途怎样换算速率", [
    ["40 GB/s", "先按单个节点每秒读写的有效字节数计算，参考设计给出的目标还要高于这个值。"],
    ["320 Gb/s", "把字节数换成比特数后，网卡和主机通道至少要搬运这么多数据，协议开销另算。"],
    ["5 GB/s", "若存储网络只有 40 Gb/s，即使忽略所有开销，也只能传到换算基准的八分之一。"],
    ["> 40 GB/s", "端口速率足够时，介质、文件系统和并发请求仍会影响节点最终能读写多少字节。"]
  ]],
  "INFRA-010": ["数据什么时候要离开机架", [
    ["72 GPU", "两块 GPU 位于同一机架时，数据通过架内的 NVLink 交换托盘就能到达对端。"],
    ["8 个机架", "每增加一个这样的机架，就多出一个独立的互连域，图中每个竖框代表一个域。"],
    ["Quantum-X800", "把接收端移到第二个机架，发送端的数据就得先离开原来的域，经上方网络进入相邻机架。"],
    ["576 GPU", "把八个竖框中的设备数相加，得到整个单元的规模，每个框内仍只有 72 块卡。"]
  ]],
  "INFRA-013": ["沿着两条路径区分作业通信与服务卸载", [
    ["GPU 作业", "图中上方跟踪 GPU 发往其他节点的数据，下方跟踪主机卸载的服务，两者走不同路径。"],
    ["ConnectX-9", "这块网卡把作业数据送入计算网络，连接规格给出上限，作业拿到的带宽需要测量。"],
    ["BlueField-4", "主机可以借助 DOCA，把网络、存储和安全服务交给下方的数据处理器执行。"],
    ["两条路径", "上面的路径传递 GPU 之间的数据，下面的路径承接主机卸载的服务。两处的带宽要分开测。"]
  ]],
  "INFRA-015": ["两个 Pod 何时能一起开工", [
    ["项目配额", "配额规定了项目有权使用的资源量，即使额度够用，可用的卡也可能分散在几个作业手里。"],
    ["成组准入", "示例中的两个 Pod 必须同时开始，调度器等到两者所需的资源都能分配时才一并放行。"],
    ["跨架放置", "资源数量已经凑齐，图中两块卡却分处两个机架，训练时要经过跨机架的通信路径。"],
    ["作业完工时间", "集群利用率高时，单个作业仍可能等很久，对照排队时长和放置位置，才能解释完工时间。"]
  ]],
  "INFRA-023": ["从哪一段开始偏离正常带宽", [
    ["NCCL rank", "从参与通信的进程出发，对照拓扑矩阵找到它使用的 GPU，再定位相连的网卡。"],
    ["本机符合基线", "先用本地互传工具单测两块 GPU 之间的路径，结果符合基线后再看跨节点的部分。"],
    ["HCA 端口", "从发送端 GPU 找到对应的主机通道适配器，核对端口当前的链路类型与速率。"],
    ["原始带宽下降", "不跑集合通信也能复现带宽下降，排查范围就缩到两端适配器、沿途链路和交换网络。"],
    ["复测集合通信", "原始传输恢复后，若按相同条件复测集合通信仍慢，继续核对进程亲和性、网卡映射与配置。"]
  ]],
  "INFRA-024": ["斜线和水平线在哪里相交", [
    ["40 FLOP/B", "把算子的浮点运算总数除以显存读写字节数，就能在横轴上找到这个点。"],
    ["320 TFLOP/s", "显存带宽按 8 TB/s 计算。每字节做 40 次浮点运算，吞吐上限就是 320 TFLOP/s。"],
    ["250 FLOP/B", "用计算峰值除以显存带宽，得到拐点的位置，本例的算术强度还在它左边。"],
    ["单卡", "片上数据多用几次就能减少显存读写，跨卡互连的带宽在这里派不上用场。"],
    ["跨节点", "若工作负载扩展到多台机器，需把节点间集合通信与机内通信分开计时。"]
  ]],
  "INFRA-025": ["缩短一段计算能省下多少时间", [
    ["100 ms", "从请求进入服务计到结果返回，所有串行阶段都要算进这段时间。"],
    ["60 ms", "假设其余阶段的耗时不变，缩短内核执行时间也省不掉排队和访问缓存的开销。"],
    ["40 ms", "在框架算子的执行记录里定位目标内核，只有这段时间会随本次优化缩短。"],
    ["20 ms", "内核速度翻倍后只用原来一半时间，图中两条时间线的右端因此错开。"],
    ["1.25×", "其余 60 ms 加上内核的 20 ms，整次请求用时 80 ms。加速比是 100 除以 80。"],
    ["尾延迟", "若跨卡等待变长，少数请求仍可能超时，平均延迟下降也不能保证达标。"]
  ]],
  "INFRA-026": ["从整张网格找到发指令的线程", [
    ["Grid", "左图每个小格都代表一个线程块，整张图给出了这次内核启动的范围。"],
    ["Cluster", "框内的线程块属于同一个簇，协作时可以访问簇内其他块的共享内存。"],
    ["CTA", "放大选中的线程块，块内线程共享一片存储，本课还由这个块管理张量内存。"],
    ["4 warps", "右图把四个线程束编在一组，具体哪几行参与某次操作，要看指令的约定。"],
    ["Warp", "每组 32 个点代表一个线程束，束内线程协作执行指令，各自的寄存器仍分开保存。"],
    ["1 个线程", "亮点标出发令者，箭头指向实际执行整块矩阵乘加的硬件单元。"]
  ]],
  "INFRA-027": ["同一行数据的两种排法", [
    ["i = 1", "从零开始编号，第二行的四个元素共用一个行号，列号依次递增。"],
    ["2 × 2", "前两个元素落在左上块，后两个落在右上块，块内列号从零重新计起。"],
    ["步长 1 或 4", "行优先时右移一列只跨一个元素，列优先时则要跨过一整列的四个元素。"],
    ["偏移 7 或 13", "从矩阵起点数起，末尾的 d 分别位于这两个位置，取回的值应当相同。"],
    ["4 个地址", "相邻线程若要读取分散的位置，硬件可能需要分几次取齐这些数据。"]
  ]],
  "INFRA-028": ["一块数据从发出请求到允许读取", [
    ["源块", "左边高亮的区域是这次要搬走的数据，右边的共享内存还在等它。"],
    ["描述符", "发令线程把源数据的排布和分块方式交给引擎，引擎据此定位每个元素。"],
    ["传输中", "箭头表示引擎正在搬数据，这段时间里线程有机会处理其他工作。"],
    ["待确认", "图里的格子已经填满。消费者还得等屏障确认本轮传输完成，才能读这批数据。"],
    ["mbarrier", "引擎上报传输完成，屏障核对本轮登记的字节数和参与条件后才能放行。"],
    ["可读取", "消费者通过本轮等待后，才能把这块数据作为矩阵乘加的输入。"]
  ]],
  "INFRA-029": ["同一块缓冲区什么时候能重写", [
    ["0 号 · 首轮", "第一块和第三块数据共用同一片存储，必须用阶段区分两次交接。"],
    ["预期字节数", "生产者先说明这轮要搬多少数据，屏障才有依据判断传输是否结束。"],
    ["写入中", "异步引擎正在写第一块数据，消费者若在此时读取，可能只拿到一部分。"],
    ["full", "上方的信号把读取权交给消费者，这一刻生产者还不能覆盖原来的数据。"],
    ["读取结束", "消费者用完第一块之后，生产者才有机会把第三块数据写到原处。"],
    ["empty", "下方的信号允许生产者重写，消费者接下来要等新一轮数据就绪。"]
  ]],
  "INFRA-030": ["沿 K 维累加时谁保存中间结果", [
    ["A 和 B", "共享内存里的两个输入块对应同一段 K 维，乘积会贡献给同一块输出。"],
    ["tcgen05.mma", "线程发出这条指令时，运算刚交给硬件，累加器中的新值还不能取用。"],
    ["矩阵乘加", "计算单元把这一对输入块的乘积加到此前各段已经算出的结果上。"],
    ["TMEM", "用 Lane 和列号定位一个 32 位累加值，下一段乘加仍可在原处更新。"],
    ["协同读回", "确认累加器更新完成后，线程束才能发起读回，这次读取本身也需要等待。"],
    ["写回显存", "寄存器里的数值可以使用后，收尾阶段才可按输出要求转换精度。"]
  ]],
  "INFRA-031": ["两次乘加之间为什么要换尺度", [
    ["64 MiB", "每个头有 4096 行，每行 4096 个分数，若用 FP32 保存，每个占 4 字节。"],
    ["当前 K/V 块", "固定左上方的查询 Q。K 和 V 的同一行对应同一个位置，图中取出两者的第二行。"],
    ["分数块 S", "查询与当前键块相乘后，张量内存里只需暂存这部分位置的分数。"],
    ["行最大值", "掩码生效后，逐行更新最大值。若最大值变大，就要把之前的分母和加权和一起缩小。"],
    ["加权和", "W 是当前块还没归一化的权重。用 W 乘以对应的 V，再把这部分贡献加到刚才调整过的加权和上。"],
    ["输出 O", "每行的加权和除以最终分母即可写回，显存因此省下整张分数表的读写。"]
  ]],
  "INFRA-032": ["请求到哪一步才用上 GPU", [
    ["HTTP", "客户端把提示词发给 API 服务。这时请求已到达，GPU 可能还在处理上一批输入。"],
    ["输入就绪", "记下分词结束的时刻，再和引擎选中请求的时刻相比，就能量出这段等待。"],
    ["Engine Core", "调度器决定本步处理哪些请求，KV 管理器为这些请求安排存储。"],
    ["GPU worker", "从引擎选中请求到执行器真正开始计算，中间的延迟要单独记录。"],
    ["流式输出", "模型给出结果后，还要经过引擎和接口服务，客户端才能看到新内容。"]
  ]],
  "INFRA-033": ["首个输出和后续间隔怎么量", [
    ["2,048 个输入", "从请求到达就开始计时，等待调度的时间也算在首次输出的延迟里。"],
    ["Prefill", "模型处理提示词时，把各层的键和值留下来，供解码时查询。"],
    ["TTFT", "提示词的键和值已经存进缓存。直到第一个 token 发出，排队、预填充和首次采样的时间都算在内。"],
    ["Decode", "模型利用刚生成的 token 和已有历史，计算下一个位置的输出分布。"],
    ["1 个间隔", "从第二次输出的时刻减去第一次，就得到首个输出间隔（ITL）。这段时间也可能包括等调度的时间。"],
    ["3 个间隔", "逐个比较相邻输出的间隔，才能看出生成过程中哪一步让人等得更久。"]
  ]],
  "INFRA-034": ["一个 token 要留下多少字节", [
    ["8 个 KV 头", "多个查询头可以共用键和值，所以估算容量时要数实际存储的 KV 头。"],
    ["64 KiB", "单看键，每层有 8 × 128 个元素，每个占两字节，再乘以 32 层。"],
    ["128 KiB", "值向量和键向量在本例中一样大，因此每个位置都要留出两份空间。"],
    ["历史 KV", "下一轮会产生自己的查询向量，所以前一轮的查询用完就可以丢开。"],
    ["512 MiB", "单条序列留存 4,096 个位置时，光是历史键值就需要半个 GiB。"]
  ]],
  "INFRA-035": ["十个 token 分别存在哪一块", [
    ["位置 5", "从零开始编号，第六个 token 的位置是 5。要读它的键和值，先得找到它所在的块。"],
    ["L1 偏移 1", "用 5 除以每块的容量 4，商给出逻辑块号，余数给出块内偏移。"],
    ["L1 → P2", "逻辑块号从零开始，因此查的是块表第二项，里面记着物理块号 2。"],
    ["P2 偏移 1", "物理块 2 保存位置 4 到 7 的键值，偏移 1 正好指向第二个槽。"],
    ["7 → 2 → 9", "把块表换成另一组有效映射，只要对应的键值也搬过去，注意力结果就不变。"]
  ]],
  "INFRA-036": ["第五个 token 为什么要再拿一块", [
    ["1 块", "分配器一次给出四个槽位，后面三个 token 可以沿用这次分配。"],
    ["4 / 4", "长度从三增到四，只需写入最后一个空槽，块表仍然只含一项。"],
    ["等待分配", "新位置已经跨过块边界，如果空闲池里没有块，这次写入就得等。"],
    ["空 3 格", "块表新增一项后，第五个位置落在新块开头，后面三个槽位可以接着用。"],
    ["占用归零", "若别的请求仍在复用其中一块，就要等最后一个引用消失才能回收它。"]
  ]],
  "INFRA-037": ["三条请求怎样共用五次前向计算", [
    ["2 条等待", "C 在第一步开始时还没到达，因此第一批只能从 A 和 B 中选。"],
    ["A + B", "调度器把本步的 token 预算分给两条请求，下一步还可以重新选择。"],
    ["1 次前向", "执行器把两条请求合在一起计算，采样后各自判断是否还要继续生成。"],
    ["A + B + C", "C 在第二步开始前到达并获准加入，因此它无需等到 A 退出。"],
    ["B + C", "A 离开后，第三、四步仍能一起处理 B 和 C，直到 B 也满足停止条件。"],
    ["仅 C", "第五步开始时只剩 C。如果这时有新请求到达，调度器可以再看本步是否容得下它。"]
  ]],
  "INFRA-038": ["选中了请求，缓存放得下吗", [
    ["1 块可用", "空闲池里有容量，调度器还得检查优先级和本步剩余的 token 预算。"],
    ["选中 B", "如果此时唯一的空闲块已被占用，B 即使入选也无法按计划写入新历史。"],
    ["2 个独占块", "A 的映射仍然有效，所以这一步只需要为新加入的 B 分配一个块。"],
    ["两张块表", "两条请求可以有相同的逻辑块号，各自的表项会把读取引向不同位置。"],
    ["共同执行", "现在可以把 A 和 B 放进同一批。要知道它们能否按时返回，还得在实际负载下计时。"],
    ["归还 1 块", "A 退出后，后续请求可以复用它空出的容量，B 的历史仍留在原处。"]
  ]]
};

// These controlled counterexamples never change the stored lesson or its worked solution.
// The pivot is the earliest revealing step for side-by-side predictions.
const comparisons = {
  CS03: {labels:['写入 x','改写副本'],pivot:3,title:'指针指向哪个对象',steps:[
    null,null,null,
    ['*p = 12','先让 p 指向 copy，再执行同一条赋值。写入沿新地址落到副本里。'],
    ['7, 12, 12','依次读 x、*p、copy。x 保持初值，后两个表达式现在指向同一份存储。']
  ]},
  CS05: {labels:['0x12345678','0x01020304'],pivot:2,title:'两种字节序，同一个整数',steps:[
    ['0x01020304','把每对十六进制数字看成一个字节，最右边的 04 权重最低。'],
    ['04 03 02 01','小端布局把最低有效字节放在起始地址，因此先看到 04。'],
    ['01 02 03 04','大端布局从最高有效字节开始，地址加一后看到 02。'],
    ['0x01020304','读回时只要采用和写入相同的字节序，两份存储就给出同一个值。'],
    ['0x03','把整数右移八位后取低八位，得到 03。它在小端布局的位置是 +1，在大端布局则是 +2。']
  ]},
  CS06: {labels:['127 + 1','255 + 1'],pivot:3,title:'有进位，补码也溢出了吗',steps:[
    ['11111111','八个 1 按无符号数读是 255，按补码读是 −1。第二个输入仍是 1。'],
    ['256 或 0','先不截断。无符号输入的数学和是 256，补码输入的数学和是 0。'],
    ['00000000','第九位的进位为 1，只保留低八位便得到八个 0。'],
    ['0, 0','结果的八位都为 0，两种读法在这里一致。'],
    ['补码无溢出','第九位进位为 1。补码下的 −1 加 1 得到 0，仍在八位补码可表示的范围内。']
  ]},
  CODE01: {labels:['1 + 1','1 + 0'],pivot:4,title:'两个输入不同时，哪一盏灯亮',steps:[
    ['a=1, b=0','只把第二个输入改为 0，保留原来的两个逻辑门。'],
    ['2, 1','电路仍有两个输出位。高位的权重为 2，低位的权重为 1。'],
    ['XOR = 1','输入不同，异或门使低位亮起。'],
    ['AND = 0','只有一个输入为 1，与门的输出为 0，没有进位。'],
    ['01₂ = 1','进位为 0，低位为 1，读出的和是 1。'],
    ['OR = 1','这次或门也输出 1。把第二个输入切回 1，就会看到单用或门漏掉的进位。']
  ]},
  'INFRA-008': {labels:['报错与变慢重合','报错更早'],pivot:2,steps:[
    null,null,
    ['增量为 0','把三次跳变都移到阴影左边。作业变慢的这段时间里，累计错误数一直没变。'],
    ['先后有别','两张图的最终读数相同。这张图里的错误发生得更早，还得查作业变慢时的路由和拥塞记录。']
  ]},
  'INFRA-025': {labels:['内核速度 2 倍','内核速度 4 倍'],pivot:3,steps:[
    null,null,null,
    ['10 ms','把内核速度提高到原来的四倍。原来需要 40 ms 的部分只用 10 ms，加上其余 60 ms，共 70 ms。'],
    ['约 1.43×','同一次请求从 100 ms 缩短到 70 ms。再快的内核也省不掉另外 60 ms。'],
    ['复测尾延迟','若并行执行改变了等待时间，图里的串行加法就不再适用。要在原负载下重新计时。']
  ]},
  'INFRA-034': {labels:['8 个 KV 头','4 个 KV 头'],pivot:4,steps:[
    ['4 个 KV 头','假设只把 KV 头数减半。层数、每个头的维度和元素精度都保持不变。'],
    ['32 KiB','一个 token 的键在 32 层共占 32 × 4 × 128 × 2 字节，也就是 32 KiB。'],
    ['64 KiB','值向量再占 32 KiB。键和值加起来，每个位置需要 64 KiB。'],
    ['历史 KV','头数改变了需要保存的数据量。下一步仍用新的查询读取先前的键和值。'],
    ['256 MiB','4,096 个位置各占 64 KiB，总共 256 MiB，恰好减半。分片和块内空位另算。']
  ]},
  'INFRA-036': {labels:['两块都独占','共享第一块'],pivot:4,title:'请求结束，哪些块能归还',steps:[
    null,
    ['两个引用','假设第一块刚写满，另一条请求复用这四个 token 的键和值。两个请求现在指向同一块。'],
    ['等待分配','第一块已经写满。无论有没有其他请求读它，第五个 token 都要另找空间。'],
    ['独占第二块','第五个 token 写在第二块的开头。另一条请求只引用第一块。'],
    ['归还 1 块','本次请求结束，第二块可以交还空闲池。第一块仍有一个引用，不能覆盖。']
  ]},
  'INFRA-035': {labels:['块表 7, 2, 9','块表 2, 7, 9'],pivot:3,title:'位置 5 现在存在哪一块',steps:[
    null,null,
    ['L1 → P7','假设已经对调两块的内容并同步更新映射。第二个逻辑块现在对应物理块 7。'],
    ['P7 偏移 1','把数据和表项一起对调，位置 5 就从物理块 2 移到了 7。它在块内仍排第二，偏移为 1。'],
    ['2 → 7 → 9','从块表第一项开始读，取回的位置仍从 0 到 9。如果只改表项却不移动数据，就会读错历史。']
  ]}
};

const sceneExtensions=[];
// Short labels keep both the original technical term and the diagram legible.
const motionLabels={
  1:'接口 计算 存储 管理 组网',2:'源显存 发送 交换 接收 目标显存',4:'节点 叶交换机 脊交换机 扩展单元',
  5:'GPU 平面A 平面B 对端',6:'交换机 逻辑口 收发器 对端',8:'作业异常 定位端口 计数变化 比对时段',
  9:'节点内存 存储网卡 存储网络 文件系统',10:'机架内 多机架 互连 集群规模',13:'工作负载 计算路径 主机服务 交换网络',
  15:'配额 准入 放置 观测',23:'进程 机内路径 就近网卡 跨机网络 对端',
  24:'算术强度 显存带宽 计算峰值 机内互连 跨机网络',25:'请求 调度 算子 内核 GPU 通信',
  26:'网格 线程块簇 线程块 线程束组 线程束 线程',27:'下标 分块 映射 存储位置 硬件访问',
  28:'全局内存 描述符 搬运 共享内存 屏障 读取',29:'选缓冲 登记 搬入 可读 读完 可写',
  30:'输入 提交 乘加 累加 读回 写出',31:'输入 分块 分数 权重 累加 归一化',
  32:'请求 接口 调度 执行 返回',33:'到达 预填充 首个输出 解码 输出间隔 后续间隔',
  34:'输入 生成 保留 读历史 增长',35:'序列 逻辑块 块表 物理块 读取',
  36:'首块 填满 跨界 新映射 释放',37:'队列 选择 计算 判断 归还 下一步',38:'等待 选择 分配 查表 执行 释放'
};
function traceNames(lesson,diagram) {
  const words=lesson.id.startsWith('INFRA-')?motionLabels[Number(lesson.id.slice(6))]?.split(' '):null;
  return lesson.trace.map((s,i)=>diagram?.nodes[i]?.[0]||words?.[i]||'第 '+(i+1)+' 步');
}
// Each row is one observed state. No timing or causal edge is inferred from column order.
function stateScene(scene,i,g,pinned=null) {
  if(!scene) return '';
  const {kind,labels,frames,focus}=scene;
  const {w,rect,text,wire,path,group,dot}=g, n=labels.length, current=frames[i], active=focus[i];
  const prev=pinned===null?i-1:pinned, previous=frames[prev];
  const changed=j=>previous && previous[j]!==current[j];
  const name=prev<0?'初始值':'第 '+(prev+1)+' 步', now='第 '+(i+1)+' 步';
  const fit=(x,y,s,available,tone='ink',size=16,bold=550)=>{
    const units=Array.from(s).reduce((v,c)=>v+(/[\x20-\x7e]/.test(c)?.62:1),0);
    const span=units*size;
    const str=text(x,y,s,tone,size,bold);
    return span>available?str.replace('<text ','<text textLength="'+available+'" lengthAdjust="spacingAndGlyphs" '):str;
  };
  const cell=(x,y,width,height,val,tone,hot=false,moved=false,round=6)=>{
    const glyph=fit(x+width/2,y+height/2,val,width-8,tone,w>400?17:15,hot?700:550);
    return group(rect(x,y,width,height,tone,round)+(moved?travel(glyph,0,-7):glyph),hot);
  };
  let svg='';
  // A lane history is useful for correlating participant states. Earlier rows
  // stay visible while later observations remain hidden until the reader seeks.
  if(['timeline','network','table'].includes(kind) && pinned===null){
    const a=30, cw=(w-a-5)/n, count=frames.length, dy=Math.min(42,158/count);
    const cx=j=>a+(j+.5)*cw, cy=k=>36+(k+.5)*dy;
    const lanes=kind!=='table';
    labels.forEach((label,j)=>{
      if(lanes)svg+=path('M'+cx(j)+' 29V'+(cy(count-1)+dy*.36),'muted',1,'2 6');
      if(kind==='network') svg+=rect(cx(j)-cw/2+2,3,cw-4,26,j===active?'teal':'base',13);
      svg+=fit(cx(j),16,label,cw-10,j===active?'teal':'ink',w>400?16:14,650);
    });
    if(!lanes)svg+=path('M8 31H'+(w-6),'muted',1);
    for(let k=0;k<count;k++){
      const y=cy(k), here=k===i;
      if(k>i){
        labels.forEach((_,j)=>svg+=dot(cx(j),y,1.6,'muted'));
        continue;
      }
      svg+=text(14,y,String(k+1),here?'teal':'muted',14,here?700:500);
      if(!lanes&&here)svg+=rect(a,y-dy*.43,w-a-5,dy*.86,'teal',5);
      frames[k].forEach((v,j)=>{
        const update=k>0&&v!==frames[k-1][j], hot=here&&j===active;
        const tone=hot?'solid':here&&update?'amber':here?'teal':'base';
        if(!lanes&&!here)svg+=fit(cx(j),y,v,cw-8,'muted',w>400?16:14);
        else if(!lanes&&!hot&&!update) svg+=fit(cx(j),y,v,cw-8,'teal',w>400?16:14);
        else svg+=cell(cx(j)-cw/2+2,y-dy*.42,cw-4,dy*.84,v,tone,hot,here&&update,kind==='network'?10:5);
      });
    }
    return svg;
  }
  if(kind==='memory'||kind==='pipeline'){
    const cw=(w-16)/n, lane=kind==='pipeline', x=j=>8+j*cw;
    if(previous){
      svg+=text(9,14,'上排 · '+name,'muted',14,550,'start');
      svg+=text(w-9,14,'下排 · '+now,'teal',14,650,'end');
    } else svg+=text(9,24,now,'teal',14,650,'start');
    labels.forEach((label,j)=>{
      const mid=x(j)+cw/2, gap=lane?4:1, y=previous?136:90;
      if(previous){
        svg+=cell(x(j)+gap,32,cw-2*gap,39,previous[j],'base',false,false,lane?9:2);
        if(changed(j))svg+=wire('M'+mid+' 76V98',true,'amber');
        else svg+=path('M'+mid+' 79V96','muted',1,'2 4');
      }
      svg+=fit(mid,y-16,label,cw-5,j===active?'teal':'ink',w>400?16:14,650);
      svg+=cell(x(j)+gap,y,cw-2*gap,49,current[j],j===active?'solid':changed(j)?'amber':'teal',j===active,changed(j),lane?9:2);
      if(lane)svg+=path('M'+(x(j)+9)+' '+(y+56)+'h'+(cw-18),j===active?'teal':'muted',j===active?4:1);
    });
    return svg;
  }
  // Stack, queue and register snapshots. A pinned step can also be compared
  // directly with any other step without altering the lesson or learner state.
  const dy=Math.min(48,168/n), left=w*.27, right=w*.68, cw=w*.29;
  svg+=text(left+cw/2,14,previous?name:'—','muted',14,600);
  svg+=text(right+cw/2,14,now,'teal',14,650);
  labels.forEach((label,j)=>{
    const hot=j===active, y=31+(j+.5)*dy, h=dy*.82;
    svg+=fit(left*.5,y,label,left-13,hot?'teal':'ink',w>400?16:15,hot?700:550);
    if(previous){
      svg+=cell(left,y-h/2,cw,h,previous[j],'base',false,false,kind==='queue'?h*.49:5);
      if(changed(j))svg+=wire('M'+(left+cw+6)+' '+y+'H'+(right-8),true,'amber');
      else svg+=text((left+cw+right)/2,y,'=','muted',16);
    } else svg+=path('M'+(left+cw*.18)+' '+y+'h'+(cw*.64),'muted',1,'2 4');
    svg+=cell(right,y-h/2,cw,h,current[j],hot?'solid':changed(j)?'amber':'teal',hot,changed(j),kind==='queue'?h*.49:5);
  });
  return svg;
}

const experimentControls={
  CS22:['哪次访问挤走了块 0？','每行装 4 字节。先改第 4 次访问的地址，再看第 5 次能否命中。',['第 4 个地址',[8,4,12,16]],['缓存组数',[2,4,8]]],
  CS69:['拆开后的首 token 延迟','比较相同的请求。虚线画在合部署的 90 ms 处，传输与计算不能重叠。',['缓存大小 · MB',[240,120,480]],['有效带宽 · GB/s',[24,8,12,16,32,48]]],
  CS71:['32 个线程各读一个 float','每行是一段 32 字节的地址空间，八格各占 4 字节。深色格子是这次读取的位置。只列出用到的区段。',['起点 · 字节',[0,4,16,32]],['步长 · 元素',[1,2,4,8]]],
  CS72:['哪几个请求按时返回？','每一条代表一个请求。虚线表示首 token 的 80 ms 期限。最慢解码间隔超过 25 ms，也算超时。',['内核 · ms',[30,15,10]],['请求 7 重试 · ms',[30,20,0]]]
};
function interactiveModel(id){
  const item=experimentControls[id];
  if(!item) return '';
  const [title,hint,...choices]=item;
  return '<div class="test-bench"><h3>'+esc(title)+'</h3><p>'+esc(hint)+'</p>'+
    '<div class="bench-inputs">'+choices.map(([key,values])=>'<label>'+esc(key)+'<select>'+
    values.map(v=>'<option>'+v+'</option>').join('')+'</select></label>').join('')+
    '</div><svg role="img"></svg><output aria-live="polite"></output></div>';
}
function mountModel(id){
  const root=$('.test-bench');
  if(!root)return;
  const selectors=Array.from(root.querySelectorAll('select')),plot=root.querySelector('svg');
  const {rect,text,path}=sceneKit(360);
  function paint(){
    const [a,b]=selectors.map(s=>Number(s.value));
    let svg='',height=164,desc='';
    const value=v=>Number(v.toFixed(2));
    if(id==='CS22'){
      const slots=new Map();
      let hits=0, lastHit=false;
      ['地址','块','组','标记','结果'].forEach((v,j)=>svg+=text(32+j*71,12,v,'muted',14));
      [0,3,4,a,0].forEach((addr,i)=>{
        const block=Math.floor(addr/4), slot=block%b, tag=Math.floor(block/b);
        const hit=slots.get(slot)===tag;
        if(hit)hits++;
        lastHit=hit;
        const y=40+i*27;
        svg+=rect(3,y-11,354,23,hit?'teal':slots.has(slot)?'amber':'base',4);
        [addr,block,slot,tag,hit?'命中':slots.has(slot)?'替换':'填入'].forEach((s,j)=>svg+=text(32+j*71,y,s,hit?'teal':'ink',14,600));
        slots.set(slot,tag);
      });
      desc='5 次访问中命中 '+hits+' 次。最后一次读地址 0 '+(!lastHit?'需要重新装入。':'仍能命中。');
      height=165;
    } else if(id==='CS71'){
      const blocks=new Map();
      for(let lane=0;lane<32;lane++){
        const p=a+4*b*lane, section=32*Math.floor(p/32);
        if(!blocks.has(section))blocks.set(section,new Set());
        blocks.get(section).add((p-section)/4);
      }
      const two=blocks.size>8;
      const size=two?15:30, cols=two?2:1, row=two?20:28;
      let k=0;
      for(const [addr,used] of blocks){
        const x=(k%cols)*180, y=Math.floor(k/cols)*row+5;
        svg+=text(x+(two?45:86),y+(row-4)/2,addr,'ink',14,550,'end');
        for(let i=0;i<8;i++)svg+=rect(x+(two?52:95)+size*i,y,size-3,row-5,used.has(i)?'solid':'base',2);
        k++;
      }
      height=Math.ceil(blocks.size/cols)*row+6;
      desc=blocks.size+' 段，共 '+blocks.size*32+' 字节。有效载荷占 '+value(400/blocks.size)+'%。行首数字是该段的起始字节地址。';
    } else if(id==='CS69'){
      const ms=a/b, split=75+ms;
      const scale=t=>t*1.86;
      height=102;
      for(const [index,total] of [90,split].entries()){
        const y=13+index*44;
        svg+=text(3,y+12,index?'拆开':'合并','ink',14,600,'start');
        svg+=rect(42,y,scale(index?75:90),24,'teal',3);
        if(index)svg+=rect(42+scale(75),y,scale(ms),24,'amber',3);
        svg+=text(356,y+12,value(total)+' ms','ink',14,600,'end');
      }
      svg+=path('M'+(42+scale(90))+' 4v88','ink',1.5,'3 4');
      desc='橙色部分是搬运用时 '+value(ms)+' ms。'+(split===90?'两种部署刚好打平。':'拆开后'+(split<90?'省下 ':'多用 ')+value(Math.abs(split-90))+' ms。');
    } else {
      const rows=[[15,20],[20,25],[25,20],[35,20],[35,28],[40,20],[15,20],[5,24]];
      let good=0;
      rows.forEach(([wait,gap],i)=>{
        const ttft=wait+30+a+(i===6?b:0),ok=ttft<=80&&gap<=25, y=4+i*26;
        good+=Number(ok);
        svg+=text(9,y+10,i+1,'muted',14)+rect(23,y,ttft*2.15,20,ok?'teal':'amber',3);
        svg+=text(28,y+10,ttft+' ms','ink',14,600,'start');
        svg+=text(354,y+10,ttft>80?'首枚超时':gap>25?'间隔超时':'达标',ok?'teal':'amber',14,550,'end');
      });
      svg+=path('M195 1v211','ink',1.5,'3 4');
      height=214;desc='1 秒里有 '+good+' 个请求同时满足两项要求。第 5 个请求的最慢间隔为 28 ms。';
    }
    plot.setAttribute('viewBox','0 0 360 '+height);
    plot.setAttribute('aria-label',desc);
    plot.innerHTML=svg;
    root.querySelector('output').textContent=desc;
  }
  selectors.forEach(s=>s.addEventListener('change',paint));
  paint();
}

function tracePanel(lesson,diagram) {
  const names=traceNames(lesson,diagram);
  const story=engineeringScenes[lesson.id], choice=comparisons[lesson.id];
  const title=diagram?.title || story?.[0] || '按顺序查看各个环节';
  const stages=lesson.trace.map((step,i)=>{
    const value=diagram?.nodes[i]?.[1];
    return `<button class="trace-button" type="button" data-step="${i}" aria-controls="trace-detail" aria-label="${esc(names[i]+' · '+(value||step.label))}">
      <span class="trace-node">${esc(names[i])}</span>${value?`<code hidden>${esc(value)}</code>`:''}</button>`;
  }).join('');
  return `<section id="walkthrough" data-nav="动态推演" class="trace-panel" aria-labelledby="trace-title">
    <div class="trace-head"><h2 id="trace-title">${esc(title)}</h2>
      ${story?'<button class="switch-language" type="button" aria-pressed="false">英文说明</button>':diagram?.scene?'<button type="button" class="hold-state" data-pin-step aria-pressed="false" aria-label="固定当前步骤与其他步骤比较">固定这一步</button>':'<span>示意图 · 可逐步查看</span>'}
    </div>
    ${choice?`<div class="trace-comparison" role="group" aria-label="比较两种输入">
      ${choice.labels.map((label,n)=>`<button type="button" data-example="${n}" aria-pressed="${!n}">${esc(label)}</button>`).join('')}
    </div>`:''}
    <div class="trace-stage">
      <svg id="trace-scene" role="img" tabindex="0" aria-describedby="trace-detail"></svg>
      <div class="trace-readout">
        <div id="trace-detail" class="trace-detail" aria-live="polite" aria-atomic="true"></div>
        <div class="trace-measure" inert aria-hidden="true"></div>
      </div>
    </div>
    ${motionBar('trace',lesson.trace.length)}
    <div class="trace-steps" id="trace-steps" role="group" aria-label="跳到指定步骤">${stages}</div>
    ${diagram?.source_code?`<details class="answer source-code"><summary>查看 C 源码</summary>
      <pre><code>${esc(diagram.source_code)}</code></pre></details>`:''}
  </section>`;
}
function mountTrace() {
  const root=$('#walkthrough'), scene=$('#trace-scene'), lesson=current;
  const diagram=diagramFor(lesson.id), names=traceNames(lesson,diagram);
  const steps=[...root.querySelectorAll('[data-step]')];
  const choice=comparisons[lesson.id], story=engineeringScenes[lesson.id];
  const title=$('#trace-title'), original=title.textContent, language=root.querySelector('.switch-language');
  const inputs=[...root.querySelectorAll('[data-example]')];
  let alt=false,english=false,pinned=null;
  mountModel(lesson.id);
  const pin=root.querySelector('[data-pin-step]');
  function panel(i,alternate=alt) {
    const step=lesson.trace[i];
    const note=(alternate&&choice.steps[i])||story?.[1][i];
    const label=diagram&&!alternate?step.label:names[i];
    const val=note?.[0]||diagram?.nodes[i]?.[1]||step.label;
    const prose=note?.[1]||step.detail;
    const local=`<strong>${esc(label)}</strong>
      <span class="trace-value${diagram?' numeric':''}">${esc(val)}</span>${paras(prose)}`;
    return story&&!alternate?`<div ${english?'hidden':''}>${local}</div>
      <div lang="en" ${english?'':'hidden'}><span class="trace-value">${esc(step.label)}</span>${paras(step.detail)}</div>`:local;
  }
  function describe(i){
    const note=(alt&&choice.steps[i])||story?.[1][i];
    const label=english?lesson.trace[i].label:(note?.[0]||diagram?.nodes[i]?.[1]||lesson.trace[i].label);
    return names[i]+' · '+label;
  }
  const draw=i=>{
    const g=sceneKit(scene.clientWidth<460?360:560);
    const custom=stateScene(diagram?.scene,i,g,pinned)||foundationScene(lesson.id,i,g,alt)||fabricScene(lesson.id,i,g,alt)||kernelScene(lesson.id,i,g,alt)||servingScene(lesson.id,i,g,alt)||sceneExtensions.map(draw=>draw(lesson.id,i,g)).find(Boolean);
    scene.dataset.variant=custom?'mechanism':'sequence';
    scene.setAttribute('viewBox','0 0 '+g.w+' 200');
    const state=diagram?.scene;
    const desc=k=>state.labels.map((v,j)=>v+' '+state.frames[k][j]).join('，');
    scene.setAttribute('aria-label',describe(i)+(state?'。'+desc(i)+(pinned!==null?'。对照第 '+(pinned+1)+' 步，'+desc(pinned):''):''));
    scene.innerHTML=g.defs+(custom||sequenceScene(lesson.trace,i,g));
  };
  function paint(i) {
    // Size the rail for the longest step so playback never moves the buttons.
    const measure=root.querySelector('.trace-measure');
    const layout=String(english);
    if(measure.dataset.layout!==layout) {
      measure.dataset.layout=layout;
      measure.innerHTML=(choice&&!english?[false,true]:[false]).map(a=>
        lesson.trace.map((s,k)=>'<div class="trace-detail">'+panel(k,a)+'</div>').join('')
      ).join('');
    }
    traceIndex=i;
    title.textContent=alt&&choice.title?choice.title:original;
    inputs.forEach((btn,n)=>btn.setAttribute('aria-pressed',String(Number(alt)===n)));
    if(language){
      language.style.visibility=alt?'hidden':'';
      language.inert=alt;
      language.setAttribute('aria-pressed',String(english));
      language.textContent=english?'中文说明':'英文说明';
    }
    steps.forEach((btn,k)=>{
      btn.setAttribute('aria-pressed',String(k===i));
      btn.setAttribute('aria-label',describe(k));
    });
    if(lesson.id==='CS03' && diagram?.source_code){
      const code=root.querySelector('.source-code code');
      root.querySelector('.source-code summary').textContent=alt?'查看对照例的 C 源码':'查看 C 源码';
      code.textContent=alt?diagram.source_code.replace('    *p = 12;', '    p = &copy;\n    *p = 12;'):diagram.source_code;
    }
    if(pin){
      pin.setAttribute('aria-pressed',String(pinned!==null));
      pin.textContent=pinned===null?'固定这一步':'取消对照 · 第 '+(pinned+1)+' 步';
      pin.setAttribute('aria-label',pinned===null?'固定这一步，与其他步骤比较':pin.textContent);
    }
    $('#trace-detail').innerHTML=panel(i);
    draw(i);
  }
  paint(0);
  const player=motionPlayer(root,'trace',steps.length,paint,describe,()=>{alt=english=false;pinned=null;});
  if(pin)pin.onclick=()=>{
    player.pause();
    pinned=pinned===null?traceIndex:null;
    paint(traceIndex);
  };
  steps.forEach((btn,i)=>btn.onclick=()=>player.jump(i));
  inputs.forEach((btn,k)=>btn.onclick=()=>{
    if(k===Number(alt)){player.pause();return;}
    alt=!!k;english=false;
    player.jump(Math.max(traceIndex,choice.pivot));
  });
  if(language)language.onclick=()=>{english=!english;player.jump(traceIndex,false);};
  // A viewBox change also changes intrinsic height. Finish the current resize before repainting.
  let resizeFrame=0;
  const sizeObserver=new ResizeObserver(()=>{
    if(resizeFrame || scene.viewBox.baseVal.width===(scene.clientWidth<460?360:560)) return;
    resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=0;
      if(scene.isConnected && scene.viewBox.baseVal.width!==(scene.clientWidth<460?360:560)) draw(traceIndex);
    });
  });
  sizeObserver.observe(scene);
  const cleanup=releaseMotion;
  releaseMotion=()=>{sizeObserver.disconnect();cancelAnimationFrame(resizeFrame);cleanup();};
}

function guides(lesson) {
  const videos = lesson.video_guides || [], assignments = lesson.assignments || [];
  if (!videos.length && !assignments.length) return '';
  return `<details class="answer resource-guides"><summary>相关视频和作业（选学）</summary><div><p class="field-hint">这节课只需看和当前问题有关的片段。看完整视频和做外部作业的时间另算，不占今天的 20 分钟。</p>${videos.length ? '<h3>相关视频</h3>' : ''}<ul class="sources">${videos.map(video => `<li><a href="${esc(video.url)}" target="_blank" rel="noopener noreferrer">${esc(video.title)} ↗</a><p>${esc(video.focus)}</p></li>`).join('')}</ul>${assignments.length ? '<h3>配套作业</h3>' : ''}<ul class="sources">${assignments.map(assignment => `<li><a href="${esc(assignment.url)}" target="_blank" rel="noopener noreferrer">${esc(assignment.title)} ↗</a><p>环境：${esc(assignment.environment)}<br>练习内容：${esc(assignment.artifact)}</p></li>`).join('')}</ul></div></details>`;
}
function variation(lesson, diagram) {
  const cases = practiceCases().filter(item => item.link_ids.includes(lesson.id));
  return `<section id="variation" data-nav="换个条件" class="section">
    <h2>换个条件</h2>
    ${paras(lesson.transfer)}
    ${interactiveModel(lesson.id)}
    ${diagram ? `<div class="challenge">
      <p>${technicalText(diagram.challenge)}</p>
      <details class="answer"><summary>查看推导</summary><div>${paras(diagram.answer)}</div></details>
    </div>` : ''}
    <aside class="limits"><h3>${lesson.reading_zh ? '资料与实测范围' : '适用条件'}</h3>${paras(lesson.limits)}</aside>
    ${diagram?.extension?`<details class="answer cpu-probe"><summary>${esc(diagram.extension.title)}</summary>
      <div>${paras(diagram.extension.body)}<pre><code>${esc(diagram.extension.source)}</code></pre>${paras(diagram.extension.expected)}</div>
    </details>`:['CS20','CS23','CS40','CS71'].includes(lesson.id)?'<a class="case-link" href="#lesson/CS24">在自己的 CPU 上比较行读、列读与两个线程 · CS24 ↗</a>':''}
    ${gpuLessonLink(lesson.id)}
    ${cases.map(item => `<a class="case-link" href="#case/${item.id}">设计题 · ${esc(item.title)} ↗</a>`).join('')}
  </section>`;
}
function publicLink(url, label) {
  try { const parsed = new URL(url); if (parsed.protocol !== 'https:') return esc(label); }
  catch (_) { return esc(label); }
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
}
function unitChips(ids) {
  return `<div class="unit-chips">${(ids || []).map(id => {
    const unit = unitFor(id); if (!unit) return '';
    return unit.status === 'ready' ? `<a href="#lesson/${encodeURIComponent(id)}">${esc(id)} · ${esc(readingTitle(id))}</a>` : `<span title="${esc(unit.title)}">${esc(id)} · 待编写</span>`;
  }).join('')}</div>`;
}
let gpuObserver;
// Optional, read-only GPU exercises. No progress, feedback or device APIs.
const gpuStudy = () => data.manifest.practice?.gpu_study;
const gpuSources = refs => `<div class="gpu-refs">${refs.map(r=>publicLink(r.url,r.title)).join('')}</div>`;
const gpuNumber = n => Number(n.toFixed(2)).toLocaleString('en-US');
function gpuLessonLink(id) {
  const study = gpuStudy();
  if (!study) return '';
  const entry = Object.entries(study.labs).find(([,lab]) => lab.link_ids.includes(id));
  const path = study.path.find(s => s.link_ids.includes(id));
  if (!entry && !path) return '';
  const [key, title] = entry ? [entry[0],entry[1].title] : ['path',path.title];
  return `<a class="gpu-lesson-link" href="#gpu/${esc(key)}">现代 GPU 编程 · ${esc(title)} →</a>`;
}
function gpuRoute(study) {
  const rows = study.path.map((part,i) => `<section class="gpu-stage" id="gpu-part-${i}" data-nav="${esc(['执行与布局','性能模型','读 TIRx','GEMM 作业','注意力与测量','推理请求'][i] || part.title)}">
      <span class="gpu-no">${String(i+1).padStart(2,'0')}</span><div>
      <h2>${esc(part.title)}</h2>
      ${paras(part.task)}
      <a class="case-link" href="#${esc(part.dest)}">${part.dest.startsWith('case/')?'试做设计题':'打开交互图'} →</a>
      <details class="answer"><summary>核对思路</summary><div>${paras(part.check)}</div></details>
      ${gpuSources(part.sources)}
      ${unitChips(part.link_ids)}
    </div></section>`);
  return `<header class="hero"><h1>从数组下标到一次推理请求</h1>
    <p class="question">按 MLC 中文教材和 CMU 机器学习系统课选读。每次选一个问题，花 15–20 分钟推一遍。代码和原讲义留作扩展。</p></header>
    ${rows.join('')}`;
}
function renderGpu(key) {
  const study = gpuStudy();
  if (!study) return renderMap();
  current = null;
  const labs = study.labs;
  const tabs = Object.entries(labs).map(([id,lab])=>[id,lab.tab]).concat([['path','阅读与作业']]);
  if (!tabs.some(([id])=>id===key)) key = 'roofline';
  const lab = labs[key];
  document.title = (lab?.title || '阅读与作业') + ' · 现代 GPU 编程';
  $('#reader').innerHTML = `<article class="gpu" data-lab="${esc(key)}">
    <div class="breadcrumb"><a href="#map">学习地图</a> / 现代 GPU 编程<span>MLC × CMU</span></div>
    <nav class="gpu-tabs" aria-label="现代 GPU 编程">${tabs.map(([id,name])=>
      `<a href="#gpu/${esc(id)}" ${key===id?'aria-current="page"':''}>${esc(name)}</a>`).join('')}</nav>
    ${lab ? `<header id="gpu-start" data-nav="${esc(lab.tab)}" class="hero"><h1>${esc(lab.title)}</h1>
      <p class="question">${esc(lab.lead)}</p></header>
      <figure id="gpu-plot" aria-label="${esc(lab.tab)}交互图"></figure>
      <section class="gpu-detail" id="gpu-how" data-nav="计算依据">${paras(lab.detail)}</section>
      <section class="gpu-check" id="gpu-check" data-nav="自己试算">
        <h2>${esc(lab.question)}</h2>
        <div class="gpu-options" role="group" aria-label="选择答案，页面内核对">
          ${lab.choices.map((label,i)=>`<button type="button" data-pick="${i}" aria-pressed="false">${esc(label)}</button>`).join('')}
        </div>
        <p role="status" id="gpu-feedback"></p>
        <details class="answer"><summary>查看推导</summary><div>${paras(lab.answer)}</div></details>
        <details class="answer"><summary>用 Python 核对图中的数值</summary><pre><code>${esc(lab.python)}</code></pre></details>
      </section>
      <section class="gpu-reading" id="gpu-more" data-nav="课文与出处"><h2>接着读</h2>
        ${unitChips(lab.link_ids)}${gpuSources(lab.sources)}
        <a href="#gpu/path">查看教材、讲义与作业的对应关系 →</a>
      </section>` : gpuRoute(study)}
    <footer class="gpu-sources">
      <details class="answer" ${lab?'':'open'}><summary>源码版本与 GPU 要求</summary>
        <div>${paras(study.toolchains)}${gpuSources(study.resources)}</div>
      </details>
      <div class="row"><span>核对于 ${esc(study.checked_at)} · 练习仅在当前页面计算</span>
        <a href="#map">回到课程目录 →</a></div>
    </footer></article>`;
  if (lab) {
    const plots = {roofline:rooflineChart,handoff:handoffChart,gemm:gemmChart,attention:attentionChart};
    plots[key]($('#gpu-plot'),lab);
    $('#gpu-plot').addEventListener('keydown',e=>{
      const btn = e.target.closest('[data-soft],[data-version]');
      if (!btn || !['ArrowLeft','ArrowUp','ArrowDown','ArrowRight','Home','End'].includes(e.key)) return;
      const list = [...btn.parentNode.querySelectorAll('button')];
      const pos = e.key==='Home'?0:e.key==='End'?list.length-1:
        list.indexOf(btn)+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);
      e.preventDefault();
      list[pos]?.focus();
      list[pos]?.click();
    });
    $('.gpu-options').addEventListener('click', e=>{
      const button = e.target.closest('[data-pick]');
      if (!button) return;
      for (const node of $('.gpu-options').children) node.setAttribute('aria-pressed',String(node===button));
      const ok = Number(button.dataset.pick) === lab.correct;
      $('#gpu-feedback').textContent = ok ? '答对了。' + lab.answer : ({
        roofline:'再看水平段。把两次带宽乘以 400，分别与 2,000 比较。',
        handoff:'再看屏障的两项计数。线程已经到了，传输还差多少字节？',
        gemm:'打开第 5 步和第 6 步，看看还有哪些条件一起变了。',
        attention:'试着把旧分母 2 和新权重 1.5 直接相加，再用 12.5 除以这个和。'
      })[key];
    });
  }
  
}

// Logarithmic axes keep the low-intensity end legible; the slider itself is linear.
function rooflineChart(plot) {
  const presets = [10,40,250,400];
  plot.innerHTML = `<div class="gpu-caption"><b>Roofline</b><span>理论上界 · 双对数坐标</span></div>
    <div class="gpu-metric" aria-live="polite" aria-atomic="true"></div>
    <svg id="roof-curve" role="img" aria-label="横轴为算术强度，纵轴为性能上限"></svg>
    ${motionBar('gpu',presets.length)}
    <div class="gpu-settings">
      <div class="row"><label for="gpu-intensity">算术强度</label><output for="gpu-intensity"></output></div>
      <input id="gpu-intensity" type="range" min="1" max="1000" step="1" value="10">
      <div class="row"><div class="gpu-presets" role="group" aria-label="算术强度预设">
        ${presets.map(i=>`<button type="button" data-intensity="${i}">${i}</button>`).join('')}
      </div><label>HBM 带宽 <select id="gpu-bw">
        <option value="4">4 TB/s</option><option value="8" selected>8 TB/s</option><option value="16">16 TB/s</option>
      </select></label></div>
    </div><figcaption id="gpu-reading"></figcaption>`;
  const input = $('#gpu-intensity'), bw = $('#gpu-bw'), svg = $('#roof-curve');
  const peak = 2000;
  function marker() {
    const next = presets.findIndex(v=>v>+input.value);
    return next<0 ? presets.length-1 : Math.max(0,next-1);
  }
  function draw() {
    const width = Math.max(215,svg.clientWidth);
    const top=37, end=width-21, left=48, bottom=203;
    const i = +input.value, b = +bw.value, knee = peak/b, p = Math.min(i*b,peak);
    const x = v => left + (end-left)*Math.log10(v)/3;
    const y = v => bottom - (bottom-top)*Math.log(v/4)/Math.log(peak/4);
    const label = (px,py,str,anchor='middle')=>`<text x="${px}" y="${py}" text-anchor="${anchor}">${str}</text>`;
    const pts = `M${left},${y(b)} L${x(knee)},${top} H${end}`;
    svg.setAttribute('viewBox',`0 0 ${width} 255`);
    svg.setAttribute('aria-label',`算术强度 ${i} FLOP/B，上限 ${p} TFLOP/s，拐点 ${knee} FLOP/B。`);
    svg.innerHTML = `<path class="roof-fill" d="${pts} V${bottom} H${left} Z"/>
      ${[4,10,100,1000,2000].map(v=>`<path class="roof-grid" d="M${left},${y(v)}H${end}"/>${label(left-9,y(v)+4,v,'end')}`).join('')}
      ${[1,10,100,1000].map(v=>`<path class="roof-grid" d="M${x(v)},${top}V${bottom}"/>${label(x(v),bottom+20,v)}`).join('')}
      ${label(1,16,'TFLOP/s','start')}${label(end,247,'算术强度 · FLOP/B','end')}
      <path d="M${x(knee)},${top} V${bottom}" class="roof-knee"/>
      ${label(x(knee),16,'拐点 '+knee)}
      <path class="roof-line" d="${pts}"/>
      <circle cx="${x(knee)}" cy="${top}" r="4" fill="#096658"/>
      <path d="M${left},${y(p)}H${x(i)}V${bottom}" class="roof-guide"/>
      <circle data-emphasis cx="${x(i)}" cy="${y(p)}" r="11" fill="#b5572730"/>
      <circle cx="${x(i)}" cy="${y(p)}" r="6" fill="#ac4b19" stroke="white" stroke-width="2"/>`;
    plot.querySelector('output[for="gpu-intensity"]').textContent = (presets.includes(i)?'':'手动 · ')+i+' FLOP/B';
    plot.querySelector('.gpu-metric').innerHTML = `<b>${gpuNumber(p)}</b> TFLOP/s <span>${i===knee?'两者相交':i<knee?'受带宽限制':'受计算限制'} · 峰值的 ${gpuNumber(100*p/peak)}%</span>`;
    $('#gpu-reading').textContent = `min(2000, ${b} × ${i}) = ${gpuNumber(p)} TFLOP/s。算术强度达到 ${gpuNumber(knee)} FLOP/B 后，曲线变平。`;
    if (!presets.includes(i)) {
      $('#gpu-reading').textContent += ` 当前使用手动值，播放时切换到 ${presets[(marker()+1)%presets.length]} FLOP/B。`;
    }
    for (const btn of plot.querySelectorAll('[data-intensity]')) btn.setAttribute('aria-pressed',String(btn.dataset.intensity===input.value));
  }
  const paint = j => { input.value = presets[j]; draw(); };
  const describe = j => presets.includes(+input.value) ?
    `预设 ${j+1}，${presets[j]} FLOP/B` : `手动 ${input.value} FLOP/B`;
  draw();
  const player = motionPlayer(plot,'gpu',presets.length,paint,describe,()=>{bw.value='8';},0);
  function manual() {
    draw();
    // The four markers are examples. Leave a custom intensity untouched until a step is chosen.
    player.sync(marker());
  }
  input.oninput = bw.onchange = manual;
  $('.gpu-presets').onclick = e => {
    if (e.target.dataset.intensity) { input.value = e.target.dataset.intensity; manual(); }
  };
  gpuObserver = new ResizeObserver(draw);
  gpuObserver.observe(svg);
}

function handoffChart(plot) {
  let mask = 0, phase = 0, firstTile = 1;
  plot.innerHTML = `<div class="gpu-caption"><b>Blackwell · 一轮交接</b><span>输入就绪与乘加完成</span></div>
    <div class="transfer" aria-label="数据流向">
      <div class="gpu-box" id="tile-box"><b>HBM → 共享内存</b><div class="gpu-pair">
        <button type="button" data-tile="1">送达 A</button><button type="button" data-tile="2">送达 B</button>
      </div><small>每块 2,048 B</small></div>
      <span class="gpu-arrow" aria-hidden="true"></span>
      <div class="gpu-box" id="mma-box"><b>Tensor Core</b><button type="button" id="mma">发起乘加</button><small></small></div>
      <span class="gpu-arrow" aria-hidden="true"></span>
      <div class="gpu-box" id="acc-box"><b>TMEM → 寄存器</b><button type="button" id="read-acc">读回结果</button><small></small></div>
    </div>
    <div class="gpu-counter" aria-live="polite"></div>
    ${motionBar('gpu',6)}
    <figcaption id="transfer-note" role="status"></figcaption>`;
  const tiles = plot.querySelectorAll('[data-tile]');
  const mma = $('#mma'), read = $('#read-acc');
  function update() {
    const pending = mask === 3 ? 0 : mask ? 2048 : 4096;
    tiles.forEach((btn,i)=>{
      const arrived = Boolean(mask & Number(btn.dataset.tile));
      btn.disabled = arrived;
      btn.textContent = arrived ? ['A 已到','B 已到'][i] : ['送达 A','送达 B'][i];
    });
    mma.disabled = mask !== 3 || phase > 1;
    mma.textContent = ['发起乘加','乘加完成','已完成','已完成'][phase];
    read.disabled = phase !== 2;
    read.textContent = phase===3?'已读回':'读回结果';
    $('#mma-box small').textContent = mask!==3?'等待输入': ['输入已齐','等待完成通知','已收到通知','已收到通知'][phase];
    $('#acc-box small').textContent = ['等待乘加','正在累加','可以读回','输出就绪'][phase];
    $('.gpu-counter').innerHTML = `<span>输入屏障</span><span>待到线程 <b>0</b></span>
      <span>待传输 <b>${gpuNumber(pending)} B</b></span><span>本轮等待 <b>${pending?'未通过':'已通过'}</b></span>`;
    $('#transfer-note').textContent = pending===4096?'提交线程已登记 4,096 字节并到达屏障。点 A 或 B，让第一块数据到达。':
      pending?`${mask===1?'A':'B'} 已在共享内存里，另一块还在路上。虽然线程都到了，乘加仍要等。`:
      ['两项计数都归零。等待本轮输入完成后，可以用这一对数据发起乘加。',
       '乘加已发出，并通过 tcgen05.commit 关联完成通知。结果还没准备好。点“乘加完成”模拟硬件发来通知。',
       '收到完成通知并通过等待后，按规定同步，再从 TMEM 读回累加器。',
       '读回指令也已完成，寄存器里的值可以使用了。再试一次，把 A 和 B 的到达次序对调。'][phase];
  }
  // Preserve a manually chosen B-first arrival when seeking backwards or replaying.
  function paint(n) {
    mask = n===0 ? 0 : n===1 ? firstTile : 3;
    phase = Math.max(0,n-2);
    update();
  }
  const describe = n => ['等待两块输入',firstTile===1?'A 已到':'B 已到','输入已齐','乘加已发出','收到完成通知','读回结果'][n];
  update();
  const player = motionPlayer(plot,'gpu',6,paint,describe,()=>{firstTile=1;},0);
  function manual(n) { paint(n); player.sync(n); }
  tiles.forEach(btn=>btn.onclick=()=>{
    if (!mask) firstTile = Number(btn.dataset.tile);
    manual(mask?2:1);
  });
  mma.onclick=()=>manual(phase+3);
  read.onclick=()=>manual(5);
  plot.querySelector('[data-reset]').id='again';
}

function gemmChart(plot,lab) {
  // Use positions on a logarithmic axis. An absent measurement has no dot.
  const axis = ms => (Math.log10(ms)+2)*25;
  const data = lab.steps;
  plot.innerHTML = `<div class="gpu-caption"><b>GEMM · FP16 · 4096³</b><span>B200 · 教材作者计时</span></div>
    <div class="gemm-head"><span>选择步骤</span><div>${['0.01','0.1','1','10','100'].map(v=>`<span>${v}</span>`).join('')}</div><span>毫秒</span></div>
    <div id="gemm-rows" role="group" aria-label="各版本耗时，横轴为对数刻度">
    ${data.map((step,i)=>`<button type="button" data-version="${i+1}" aria-controls="gemm-focus">
      <span><small>${i===9?'—':String(i+1).padStart(2,'0')}</small>${esc(step.label)}</span>
      <svg width="100%" height="20" aria-hidden="true">
        ${[0,25,50,75,100].map(x=>`<line x1="${x}%" x2="${x}%" y2="20" />`).join('')}
        ${step.ms==null?'':`<line class="elapsed" x2="${axis(step.ms)}%" y1="10" y2="10"/><circle cx="${axis(step.ms)}%" cy="10" r="4"/>`}
      </svg><span>${step.ms==null?'未列':esc(step.ms)}</span></button>`).join('')}
    </div>
    <div class="gpu-settings"><label>比较基准 <select id="gemm-base">
      ${data.map((s,i)=>s.ms==null?'':`<option value="${i}">${i===9?'cuBLAS':'第 '+(i+1)+' 步'} · ${esc(s.ms)} ms</option>`).join('')}
    </select></label><span>对数刻度 · 越靠左越快</span></div>
    ${motionBar('gpu',data.length)}
    <div id="gemm-focus" aria-live="polite"></div>
    <figcaption>固定时钟，每版计时 1,000 次。未列耗时的行不参加比较。作业第 8 步另加了 4 级流水线。</figcaption>`;
  // Start the tour at the measured baseline. Row 10 is the cuBLAS comparison.
  let selected = 0;
  const buttons = plot.querySelectorAll('[data-version]'), base = $('#gemm-base');
  function selectRow(i) {
    selected = i;
    const step = data[i], ref = data[Number(base.value)];
    const homework = i===9?'库函数对照':`教材 ${i+1} · 作业 ${i+1+(i>=7?1:0)}`;
    buttons.forEach((btn,k)=>btn.setAttribute('aria-pressed',String(k===i)));
    const ratio = step.ms == null ? null : ref.ms / step.ms;
    const label = step.ms==null ? '无单独计时' :
      `${gpuNumber(2*4096**3/(step.ms*1e9))} TFLOP/s · 相对基准 ${ratio >= .1 ? gpuNumber(ratio) : Number(ratio.toPrecision(3))}×`;
    $('#gemm-focus').innerHTML = `<div class="row"><b>${homework}</b><span>${label}</span></div>${paras(step.why)}`;
  }
  const describe = n => `${n===9?'cuBLAS 对照':'教材第 '+(n+1)+' 步'}，${data[n].ms==null?'未列耗时':data[n].ms+' 毫秒'}`;
  selectRow(selected);
  const player = motionPlayer(plot,'gpu',data.length,selectRow,describe,()=>{base.value='0';},selected);
  function manual(n) { selectRow(n); player.sync(n); }
  buttons.forEach((b,i)=>b.onclick=()=>manual(i));
  base.onchange=()=>manual(selected);
}

function attentionChart(plot) {
  plot.innerHTML = `<div class="gpu-caption"><b>在线 Softmax · 单行</b><span>每块 2 个位置</span></div>
    <div id="soft-steps" role="group" aria-label="在线累加推演">
      ${['第一块','换尺度','加入第二块','归一化'].map((s,i)=>`<button type="button" data-soft="${i}">${i+1} · ${s}</button>`).join('')}
    </div>
    <div class="gpu-matrix" aria-label="两块输入和有效权重">
      <span>分数</span><b>0</b><b>0</b><b>ln 2</b><b>ln 4</b>
      <span>值 V</span><span>2</span><span>4</span><span>6</span><span>8</span>
      <span id="weight-kind">权重</span>${[0,1,2,3].map(()=>`<span class="gpu-weight"></span>`).join('')}
    </div>
    <div id="soft-result" aria-live="polite"></div>
    <div id="soft-compare" hidden>
      <label><input type="checkbox" id="skip-scale">对照实验 · 漏掉旧分母的缩放</label>
      <p id="soft-error" role="status"></p>
    </div>
    ${motionBar('gpu',4)}
    <figcaption>这四个数代表一行里的四个位置。下方估算把整个头的所有行都存下来需要多少空间。</figcaption>
    <div class="gpu-space"><div class="row"><label>序列长度 L <select id="seq-len">
      ${[4096,8192,16384,32768,65536,131072].map(n=>`<option ${n===131072?'selected':''} value="${n}">${gpuNumber(n)}</option>`).join('')}
      </select></label><label>每个分数 <select id="seq-bytes"><option value="2">BF16</option><option value="4">FP32</option></select></label>
    </div><p id="score-space" aria-live="polite"></p></div>`;
  const scores = [0,0,Math.log(2),Math.log(4)], values = [2,4,6,8];
  const chips = plot.querySelectorAll('[data-soft]');
  // State is (reference score, denominator, unnormalized weighted sum).
  // Rebase both accumulators before incorporating the new tile.
  const first = {m:scores[0], den:2, num:values[0]+values[1]};
  const m2 = Math.max(first.m,...scores.slice(2)), scale = Math.exp(first.m-m2);
  const rebased = {m:m2,den:first.den*scale,num:first.num*scale};
  const merged = scores.slice(2).reduce(({m,den,num},s,i)=>{
    const w = Math.exp(s-m);
    return {m,den:den+w,num:num+w*values[i+2]};
  },rebased);
  const compare = $('#skip-scale');
  function renderComparison() {
    const wrongDen = first.den + (merged.den-rebased.den);
    $('#soft-error').textContent = compare.checked ?
      `误算结果 ${merged.num} ÷ ${wrongDen} ≈ ${gpuNumber(merged.num/wrongDen)}。用错分母后，四个系数的和只有 ${gpuNumber(merged.den/wrongDen)}，小于 1。` : '';
  }
  let step = 0;
  function show(n) {
    step = n;
    chips.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===step)));
    const {m,den,num} = [first,rebased,merged,merged][n];
    // Reconstruct individual weights only to draw the four bars.
    const weights = scores.map((s,i)=>n<2 && i>1 ? 0 : Math.exp(s-m));
    $('#soft-compare').hidden = n!==3;
    compare.checked = false;
    renderComparison();
    $('#weight-kind').textContent = n===3?'概率':'权重';
    plot.querySelectorAll('.gpu-weight').forEach((cell,i)=>{
      const w = n===3 ? weights[i]/den : weights[i];
      cell.innerHTML = !w?'—':`<span>${Number(w.toFixed(4))}</span><svg width="100%" height="8" aria-hidden="true"><rect data-emphasis width="${w*100}%" height="6" rx="3"></rect></svg>`;
    });
    const explain = [
      '第一块的最大值为 0，两个权重都是 1。权重和为 2，加权和为 2 + 4 = 6。第二块还没加进来。',
      '第二块的最大值是 ln 4。旧权重同乘 exp(0 − ln 4) = ¼，原来的两项和也要一起缩小。',
      '新权重是 ½ 和 1。分母加上 1.5，加权和加上 ½ × 6 + 1 × 8 = 11。',
      `把加权和除以权重和，${num} ÷ ${den} = ${num/den}。整行直接计算也得到 (2 + 4 + 12 + 32) ÷ 8 = 6.25。`
    ];
    $('#soft-result').innerHTML = `<div class="gpu-counter"><span>参考值 m <b>${n?'ln 4':'0'}</b></span>
      <span>权重和 ℓ <b>${den}</b></span><span>加权和 u <b>${num}</b></span></div>
      <p>${explain[n]}</p>`;
  }
  const len=$('#seq-len'), bytes=$('#seq-bytes');
  function storage() {
    const total = Number(len.value)**2 * Number(bytes.value);
    const size = total>=2**30?total/2**30+' GiB':total/2**20+' MiB';
    $('#score-space').innerHTML = `${gpuNumber(Number(len.value))}² × ${Number(bytes.value)} B = <b>${size}</b>。只算一个样本、一个头的一张稠密分数矩阵。KV 缓存和其他张量另计，实际节省量要看原实现。`;
  }
  function reset() { len.value='131072'; bytes.value='2'; storage(); }
  show(0);
  storage();
  const player = motionPlayer(plot,'gpu',4,show,n=>chips[n].textContent,reset,0);
  function manual(n) { show(n); player.sync(n); }
  chips.forEach((btn,n)=>btn.onclick=()=>manual(n));
  plot.querySelector('[data-prev]').id='soft-back';
  plot.querySelector('[data-next]').id='soft-next';
  compare.onchange=()=>{ renderComparison(); player.sync(step); };
  len.onchange=bytes.onchange=()=>{ storage(); player.sync(step); };
}



function caseLinks() {
  if (!practiceCases().length) return '';
  return `<section class="case-links">
    <h2>系统设计题</h2>
    ${practiceCases().map(item => `<a href="#case/${item.id}"><span>${esc(item.title)}</span><span>→</span></a>`).join('')}
  </section>`;
}

// Compute the three examples in the browser. Each control varies one of the stated assumptions.
function modelControls(id) {
  if (id === 'layout') {
    return `<label for="model-value">整列起始偏移（字节）</label>
      <input type="range" id="model-value" min="0" max="60" step="4" value="0">
      <output for="model-value" id="model-display"></output>`;
  }
  if (id === 'network') {
    return `<label for="model-value">有效带宽（Gbit/s）</label>
      <input type="range" id="model-value" min="40" max="200" step="5" value="100">
      <output for="model-value" id="model-display"></output>
      <label class="model-extra"><input type="checkbox" id="overlap" checked> 排队与传输重叠</label>`;
  }
  return `<label for="model-value">第一条旧请求的初始长度</label>
    <input type="range" id="model-value" min="1" max="32" step="1" value="15">
    <output for="model-value" id="model-display"></output>
    <label class="model-extra"><input type="checkbox" id="prefill-first"> 先做预填充</label>`;
}
function updateModel(id) {
  const value = Number($('#model-value').value);
  $('#model-display').textContent = value;
  const rows = $('#model-report');
  if (id === 'layout') {
    const lines = Math.floor((value + 127) / 64) + 1;
    const segments = Math.floor((value + 127) / 32) - Math.floor(value / 32) + 1;
    rows.innerHTML = `<p>从第 ${value} 字节读到第 ${value + 127} 字节，包含两个端点。</p>
      ${segmentStrip('CPU 缓存行', 64, value, lines)}
      ${segmentStrip('GPU 访问段', 32, value, segments)}`;
  } else if (id === 'network') {
    const transit = 2000 / value;
    const start = $('#overlap').checked ? Math.max(12, transit) : 12 + transit;
    const finish = start + 8;
    const decision = finish === 32 ? '两边打平' : finish < 32 ? '远端更早' : '本机更早';
    rows.innerHTML = `<p>传输耗时 ${transit.toFixed(1)} ms，远端从第 ${start.toFixed(1)} ms 开始解码。${decision}。</p>
      ${timeBar('本机', 32, 70)}${timeBar('远端', finish, 70)}`;
  } else {
    const prefill = $('#prefill-first').checked;
    const blocks = [value+1,17,33,8].map(n => Math.ceil(n/16));
    const total = blocks.reduce((sum, count) => sum + count, 0);
    const message = total > 7 ? '超出容量，两项工作无法全部完成。' :
      prefill ? '旧请求在第 16 ms 完成，超过时限 1 ms。' : '旧请求在第 10 ms 完成，新请求在第 16 ms 完成。两项都准时。';
    rows.innerHTML = `<p>共需 ${blocks.join(' + ')} = ${total} 块，容量为 7 块。${message}</p>
      ${total > 7 ? '' : timeBar('旧请求', prefill ? 16 : 10, 18) + timeBar('新请求', prefill ? 6 : 16, 18)}`;
  }
}
function segmentStrip(label, size, offset, count) {
  const start = Math.floor(offset/size);
  const chunks = Array.from({length:count}, (_, i) => {
    const base = (start+i)*size;
    const bytes = Math.min(base+size, offset+128) - Math.max(base,offset);
    return `<span><meter value="${bytes}" max="${size}" aria-label="第 ${i+1} 段"></meter>${bytes} B</span>`;
  }).join('');
  return `<div class="segments"><strong>${label} × ${count}</strong>${chunks}</div>`;
}
function timeBar(label, ms, max) {
  return `<div class="time-bar"><span>${label}</span><meter value="${ms}" max="${max}" aria-label="${label}完成时间"></meter>
    <strong>${Number(ms.toFixed(1))} ms</strong></div>`;
}
function renderCase(id) {
  current = null;
  const item = practiceCases().find(row => row.id === id);
  if (!item) return renderMap();
  const interactive = ['layout','network','serving'].includes(item.id);
  document.title = `${item.title} · 系统设计题`;
  $('#reader').innerHTML = `<header class="hero">
      <div class="breadcrumb"><a href="#map">学习地图</a> / 系统设计题</div>
      <h1>${esc(item.title)}</h1>
    </header>
    <article class="case-study">
      ${paras(item.setup)}
      <div class="reference-table"><table>
        <thead><tr>${item.headings.map(label => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
        <tbody>${item.rows.map(row => `<tr>${row.map(value => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      ${paras(item.question)}
      <details class="answer"><summary>查看推导</summary><div>${paras(item.solution)}</div></details>
      <section class="model"><h2>换个条件再算一次</h2>
        ${interactive ? `<div class="model-input">${modelControls(item.id)}</div>
          <div id="model-report" aria-live="polite"></div>` : ''}
        <details class="answer"><summary>为什么结果会变？</summary><div>${paras(item.variation)}</div></details>
      </section>
      <h2>独立核对</h2>${paras(item.check)}
      <ul class="sources">${item.sources.map(source => `<li>${publicLink(source.url,source.title)}
        <p>${esc(source.locator)}${source.checked_at ? ' · '+esc(source.checked_at) : ''}</p></li>`).join('')}</ul>
      ${unitChips(item.link_ids)}
    </article>`;
  if (interactive) {
    $('.model-input').addEventListener('input', () => updateModel(item.id));
    updateModel(item.id);
  }
  
}

// Public networking companion. The diagrams model a write, not a hardware trace.
const networkPages = [
  {id:'rdma', tab:'IB 与 RoCE', title:'一次 RDMA 写入，两种网络路径',
    lead:'服务器 A 要把 1 KiB 数据写进服务器 B 的内存。原生 InfiniBand（IB）和以太网上的 RoCEv2 都能完成这次远程直接内存访问（RDMA）。切换网络，看看哪些报头变了，哪些字段仍由网卡处理。',
    terms:'InfiniBand RoCEv2 RDMA Write QP CQ ACK rkey SM LID UDP 4791 BTH 以太网 网卡 ConnectX GPUDirect ibv_devinfo',
    links:['INFRA-001','INFRA-023'], sources:['verbs','ibta','roce3','headers','gdr','nv']},
  {id:'traffic', tab:'拥塞控制', title:'两台服务器都发 800G，出口会怎样？',
    lead:'两条流同时汇入同一个端口，这种多对一通信叫作 incast。把发送速率调低，观察队列何时停止增长，再比较 IB 和 RoCEv2 怎样把压力传回去。',
    terms:'IB InfiniBand RoCEv2 ECN CNP PFC credit VL 信用 流控 丢包 DCQCN Spectrum-X 自适应路由',
    links:['INFRA-005','INFRA-008'], sources:['ibta','dcqcn','pfc','qos','congestion','ib']},
  {id:'products', tab:'产品与架构', title:'读懂 NVIDIA 的 800G 网络架构',
    lead:'同一代网卡能接入两种计算网络。沿着 DGX Vera Rubin NVL72 的一个 800G 端口往外看，先辨认网卡和交换机，再算一台交换机能接多少条这样的链路。',
    terms:'IB InfiniBand RoCEv2 RDMA Quantum-X800 Q3400-RA Q3450-LD XDR CPO Spectrum-X Spectrum-6 SN6000 SN6600 SN6810-LD SN6800-LD ConnectX-8 ConnectX-9 CX8 CX9 SuperNIC BlueField-4 DPU Vera Rubin NVL72 LinkX SHARP 交换机 光模块 leaf spine 胖树 fat-tree',
    links:['INFRA-004','INFRA-006','INFRA-010','INFRA-013'], sources:['nv','ibspec','sn6pdf','cx8','cx9','rubin','dpu','cable','manual','stack']},
  {id:'serdes', tab:'SerDes', title:'SerDes 怎样用一对线传送八位数据？',
    lead:'芯片每隔 1 ns 同时交出八位数据。串行器（Serializer）把它们依次发出去，解串器（Deserializer）再把它们拼回一个字节。点逐位播放，看看接收端怎样读出连续的两个 1。',
    terms:'物理层 串行器 解串器 采样 波形 NRZ PAM4 CDR lane XDR 差分线 以太网 800G',
    links:['CODE03','INFRA-009'], sources:['serdes','cdr','pam','cable']}
];
const networkSources = {
  dcqcn:['NVIDIA DOCA · DCQCN 的标记、反馈和逐流调速','https://networking-docs.nvidia.com/doca/archive/3-6-1/dcqcn-cc-algorithm'],
  pfc:['NVIDIA Cumulus Linux 5.19 · PFC 暂停与背压传播','https://docs.nvidia.com/networking-ethernet-software/cumulus-linux-519/Layer-1-and-Switch-Ports/Quality-of-Service/#priority-flow-control-pfc'],
  verbs:['NVIDIA DOCA 3.6.1 · RDMA 操作、内存注册与完成队列','https://networking-docs.nvidia.com/doca/archive/3-6-1/rdma-aware-networks-programming-guide'],
  ibta:['Mellanox · Introduction to InfiniBand，第 14–15 页的交换、流控与传输层','https://network.nvidia.com/pdf/whitepapers/IB_Intro_WP_190.pdf#page=14'],
  roce3:['NVIDIA DOCA 3.6.1 · RoCEv1 和 RoCEv2 的协议栈','https://networking-docs.nvidia.com/doca/archive/3-6-1/rdma-over-converged-ethernet'],
  headers:['NVIDIA Holoscan · 单包写入的 BTH 与 RETH 字段（文档以 UC 为例）','https://docs.nvidia.com/holoscan/sensor-bridge/fpga-ip/dataplane#roce'],
  gdr:['NVIDIA DOCA GPUNetIO · 网卡队列、GPU 显存与同步','https://developer.nvidia.com/blog/unlocking-gpu-accelerated-rdma-with-nvidia-doca-gpunetio/'],
  qos:['NVIDIA Cumulus Linux 5.19 · RoCE 的 ECN、PFC 和有损配置','https://docs.nvidia.com/networking-ethernet-software/cumulus-linux-519/Layer-1-and-Switch-Ports/Quality-of-Service/RDMA-over-Converged-Ethernet-RoCE/'],
  congestion:['NVIDIA · Spectrum-X 的自适应路由、端点拥塞和多平面负载均衡','https://developer.nvidia.com/blog/giga-scale-ai-ethernet-evolution-spectrum-x-ethernet-rewrites-rules/'],
  ib:['NVIDIA Quantum-X800 · 自适应路由、遥测与 SHARP v4','https://www.nvidia.com/en-us/networking/products/infiniband/quantum-x800/'],
  nv:['NVIDIA Networking · 计算网络与基础设施网络','https://www.nvidia.com/en-us/networking/'],
  ibspec:['Quantum-X800 交换机规格表 · 第 2–3 页，端口与连接器','https://dam-cdn.nvd.orangelogic.com/AssetLink/35m40gksfm2l23257j071cjd655b37w0.pdf#page=2'],
  sn6pdf:['Spectrum SN6000 规格表 · 第 3、5 页，交换芯片与端口组合','https://dam-cdn.nvd.orangelogic.com/AssetLink/1o25xh0a04ml72827g2bh1s3nywv47tc.pdf#page=3'],
  cx8:['ConnectX-8 SuperNIC · 第 2 页，IB 和以太网的端口配置','https://dam-cdn.nvd.orangelogic.com/AssetLink/335j4q8w18mbs6q3b21kxph7nu74d1sr.pdf#page=2'],
  cx9:['ConnectX-9 SuperNIC · 第 2 页，端口速率与 RoCEv2 加速','https://dam-cdn.nvd.orangelogic.com/AssetLink/1xajom0f4mf51d306ki5kj3686wi5575.pdf#page=2'],
  rubin:['DGX Vera Rubin NVL72 · GPU、ConnectX-9 与 BlueField-4 数量','https://www.nvidia.com/en-us/data-center/dgx-vera-rubin-nvl72/'],
  dpu:['BlueField-4 DPU · 网络、存储和安全卸载','https://www.nvidia.com/en-us/networking/products/data-processing-unit/'],
  manual:['Q32xx 与 Q34xx 用户手册 · 第 43–44 页，Q3450 CPO 光路两端','https://docs.nvidia.com/networking/display/nvidia-q32xx-and-q34xx-xdr-800gb-s-infiniband-switch-systems-user-manual.pdf#page=43'],
  stack:['Spectrum-X 验证组合 · Vera Rubin NVL72，2026 年 12 月 v3.1.0','https://networking-docs.nvidia.com/software/spectrumx-solution-stack'],
  cable:['NVIDIA LinkX · XDR 的 200G PAM4 信号与光纤连接','https://www.nvidia.com/en-us/networking/interconnect/'],
  serdes:['新思科技 · 串行器、解串器和引脚数量','https://www.synopsys.com/zh-cn/glossary/what-is-serdes.html'],
  cdr:['MathWorks · 怎样根据边沿调整采样时钟','https://www.mathworks.com/help/serdes/ug/clock-data-recovery-in-serdes-system.html'],
  pam:['Synopsys · NRZ 与 PAM4 的符号率','https://www.synopsys.com/articles/pam4-400g-ethernet.html']
};
const netRef = (key,label) => publicLink(networkSources[key][1],label || networkSources[key][0]);
function networkLessonLink(id) {
  const page=networkPages.find(p=>p.links.includes(id));
  if(!page)return '';
  const note=id==='INFRA-006'?`<p>读图时留意光路的两端。${netRef('manual','Q3450 的连接清单')}把 1.6T 双端口模块放在对端的可插拔交换机上。Q3450-LD 自身采用共封装光学，每个数据端口仍为 800 Gb/s。</p>`:'';
  return note+`<a class="gpu-lesson-link" href="#network/${page.id}">网络图解 · ${page.title} →</a>`;
}
function renderNetwork(key) {
  const page=networkPages.find(p=>p.id===key) || networkPages[0];
  const next=networkPages[(networkPages.indexOf(page)+1)%networkPages.length];
  document.title=page.title+' · 计算机体系课程';
  $('#reader').innerHTML=`<article class="gpu network" data-topic="${page.id}">
    <div class="breadcrumb"><a href="#map/cluster">GPU 集群</a> / 网络图解 <span>${networkPages.indexOf(page)+1} / 4</span></div>
    <nav class="gpu-tabs" aria-label="网络图解">${networkPages.map(p=>`<a href="#network/${p.id}" ${page===p?'aria-current="page"':''}>${p.tab}</a>`).join('')}</nav>
    <header class="hero" id="net-start" data-nav="${page.tab}"><h1>${page.title.replace('，','，<wbr>')}</h1><p class="question">${page.lead}</p></header>
    <div id="network-content"></div>
    <section class="section" id="net-refs" data-nav="原始资料"><h2>原始资料</h2>
      <div class="field-hint">核对日期 2026 年 12 月 22 日 · 仅列本篇使用的章节与规格</div>
      <ul class="sources">${page.sources.map(k=>`<li>${netRef(k)}</li>`).join('')}</ul>
    </section>
    <section id="net-related" data-nav="关联课程"><h2>关联课程</h2>${unitChips(page.links)}</section>
    <nav class="sequence" aria-label="专题导航"><a href="#network/${next.id}">${next.id==='rdma'?'回到起点':'下一篇'} · ${next.title} →</a>
    <a href="#map/cluster">回到 GPU 集群课程 →</a></nav></article>`;
  const mount={rdma:mountRdma,traffic:mountTraffic,products:mountProducts,serdes:mountSerdes};
  mount[page.id]($('#network-content'));
}
function netChoices(name,options,active=0) {
  return `<div class="net-choices" role="group" aria-label="${name}">${options.map((item,i)=>
    `<button type="button" value="${i}" aria-pressed="${i===active}">${item}</button>`).join('')}</div>`;
}
function netSelect(group,fn) {
  group.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    fn(Number(button.value));
  });
}
function netCheck(question,answer) {
  return `<details class="answer"><summary>${question}</summary><div>${paras(answer)}</div></details>`;
}

// One RC Write Only packet, no optional headers or link trailers drawn.
function mountRdma(host) {
  const steps=['提交','封包','转发','写入','确认'];
  host.innerHTML=`<figure class="net-figure" aria-label="同一条可靠连接写请求的两种封装">
    <div class="row">${netChoices('承载网络',['InfiniBand','RoCEv2'])}<span class="net-hint">RC · RDMA Write · 1 KiB</span></div>
    <div id="net-route"></div>
    <div class="net-wire" id="net-wire"></div>
    <div class="net-steps">${netChoices('写入步骤',steps.map((s,i)=>(i+1)+' '+s),2)}</div>
    <figcaption id="net-step" aria-live="polite"></figcaption>
    </figure>
    <section class="section explanation" id="net-queue" data-nav="两端如何协作">
    <h2>写到哪里，由谁决定？</h2>
    <p>把 B 上的一段数组想成目的地。B 先向网卡注册这块内存，划定可写的范围，得到一个内存区域（Memory Region，MR）。B 通过控制通道把起始地址和远端访问键 <code>rkey</code> 告诉 A。假如 B 授权了 4 KiB，A 从偏移 1 KiB 处写 1 KiB，写到的是第 1024 至 2047 号字节，编号从 0 开始。</p>
    <p>两端各有一对队列（Queue Pair，QP），一条负责发送，一条负责接收。这里选用可靠连接（Reliable Connection，RC），把 A 和 B 的 QP 配成一对。A 把写请求交给网卡，网卡直接从已注册的源缓冲区取数。B 的网卡核对权限和范围后，通过直接内存访问（DMA）把数据放到指定位置。这就是远程直接内存访问（Remote Direct Memory Access，RDMA）。</p>
    <p>普通 Write 的目的地址已经写在请求里，B 的程序无需为这次写入预先排一条接收请求。若改成 Send，B 就得先提供接收缓冲区。CPU 仍负责建连、授权和应用同步。硬件卸载省去了每个数据包都要经过操作系统网络栈和对端应用搬运的步骤。</p>
    ${netCheck('把起始偏移改到 3584 字节，还能写入 1 KiB 吗？','不能。3584 + 1024 = 4608，超过了这块 MR 的 4096 字节上限。即使交换机正确送达、rkey 也匹配，接收网卡仍会拒绝越界访问。')}
    </section>
    <section class="section explanation" id="net-layers" data-nav="封装与转发">
    <h2>交换机找端口，网卡找队列和内存</h2>
    <p>停在第 3 步切换网络。图里橙色部分是负责投递的外层报头。原生 IB 子网由子网管理器（Subnet Manager，SM）给端口分配本地标识符（LID），计算并下发表项。交换机读取本地路由头（LRH）里的目的 LID，找到通往 B 的出口。</p>
    <p>RoCE 是在以太网上承载 RDMA（RDMA over Converged Ethernet）的方法。早期的 RoCEv1 限于二层。RoCEv2 在传输报头外加上 UDP 和 IP，目的 UDP 端口为 4791。以太网交换机按 MAC 地址做二层转发，跨子网时路由设备根据目的 IP 选下一跳。这里用不到 IB 子网的 LID。</p>
    <p>两条路径都保留了基本传输头（BTH）。其中的目的 QP 号把包交给对应连接，包序号（PSN）帮助网卡识别顺序和缺口。这里假设路径允许一个包携带 1 KiB 数据。写入包还带扩展头（RETH），包含远端地址、rkey 和长度。大块写入可以分包，这些字段随首包传输。图中省略了可选字段、校验和链路尾部。</p>
    ${netCheck('UDP 本身不重传，为什么这里的 RoCEv2 仍能可靠传输？','本例选了 RC。两端网卡在 RDMA 传输层维护序号和确认状态，必要时重试，超过重试限制会报错。UDP 负责封装。换成不可靠连接 UC，就不能沿用 RC 的交付保证。')}
    </section>
    <section class="section explanation" id="net-completion" data-nav="完成的含义">
    <h2>写操作成功后，B 的程序知道吗？</h2>
    <p>本例要求网卡报告完成（signaled）。A 轮询完成队列（Completion Queue，CQ），从完成项（CQE）读到成功，就可以复用这次发送的源缓冲区。B 的应用仍可能在等通知。普通 Write 不会在对端自动产生接收完成项。若约定使用 Write with Immediate，B 要预先提交接收请求，随后可以从接收完成项取得通知。</p>
    <p>换到 GPU 服务器，支持 GPUDirect RDMA 的网卡可以在合适的 PCIe 拓扑和驱动配置下直接访问已注册的显存，省去经主机内存中转的步骤。GPU 开始读取这批数据前，程序仍须按平台要求完成同步，确保写入对 GPU 可见。</p>
    </section>
    <section class="section explanation" id="net-identify" data-nav="辨认实际网络">
    <h2>看到 ConnectX，能判断走的是哪张网吗？</h2>
    <p>同一款 ConnectX 网卡可以有不同的端口配置。判断一次写入走哪张网，先找到作业所用的设备和端口，再核对链路类型与转发方式。</p>
    <table><caption>同一次 RC 写入经过的两种网络</caption>
      <thead><tr><th scope="col">检查对象</th><th scope="col">原生 IB</th><th scope="col">RoCEv2</th></tr></thead>
      <tbody><tr><th scope="row">链路类型</th><td>InfiniBand</td><td>Ethernet</td></tr>
      <tr><th scope="row">包往哪走</th><td>子网内按目的 LID 转发</td><td>二层看 MAC，三层看 IP</td></tr>
      <tr><th scope="row">写入哪块内存</th><td colspan="2">目的 QP 标识连接，网卡按地址、长度和 rkey 核对访问范围</td></tr>
      <tr><th scope="row">产品示例</th><td>Quantum-X800</td><td>Spectrum-X 以太网</td></tr></tbody>
    </table>
    <p>在装有 RDMA 工具的 Linux 主机上，可以用 <code>ibv_devinfo</code> 只读查询。假设在作业使用的端口下看到以下两行。</p>
    <pre><code>state:      PORT_ACTIVE (4)
link_layer: Ethernet</code></pre>
    ${netCheck('工具名里有 ib，这个端口正在使用原生 IB 吗？','这个端口已激活，链路层是以太网。工具名沿用了 IB verbs 接口的名字。仅凭这两行还不能断定作业正在使用 RoCEv2，需要继续核对作业所选的地址类型和实际流量。')}
    </section>`;
  let fabric=0, step=2;
  function draw(){
    const ib=fabric===0;
    const labels=['A 内存','A 网卡',ib?'IB 交换机':'IP 路由','B 网卡','B 内存'];
    const active=[0,1,2,4,1][step];
    const values=['1 KiB',step===4?'CQE':'QP 7',ib?'LID 42':'10.0.2.8','QP 9',step>=3?'1 KiB':'待写入'];
    const details=[
      'A 将一条工作请求放进 QP 7 的发送队列，指定本地源地址、长度、远端地址和 rkey，随后通知网卡取走请求。',
      ib?'A 的网卡读出 1024 字节，写入目的 QP 号 9 和本次写入的地址等字段。外层的目的 LID 42 标识 B 的 IB 端口。':'A 的网卡取出同样的 1024 字节和写入参数，封装成目的 IP 为 10.0.2.8、UDP 目的端口为 4791 的以太网帧。',
      ib?'IB 交换机用目的 LID 42 查转发表。它只需找到下一跳，目标数组在 B 的哪个地址由接收网卡处理。':'图中选取跨子网的一跳。路由设备根据目的 IP 10.0.2.8 查表，更新下一跳的以太网头。目的 QP 9 和写入地址保持不变。',
      'B 的网卡定位 QP 9，核对包序号、rkey、写权限及地址范围，将 1024 字节放入已授权的内存。普通 Write 不消耗 B 的接收请求。',
      'B 的网卡返回 RC 确认（ACK）。A 的网卡为这条要求报告完成的请求生成成功 CQE。此时仍不知道 B 的程序是否读过这些数据。'
    ];
    $('#net-route').innerHTML=`<div class="net-path ${step===4?'net-return':''}">${labels.map((label,i)=>
      `<div class="endpoint ${i===active?'active':''}"><b>${label}</b>${netIcon(i)}<span>${values[i]}</span></div>`).join('')}</div>`;
    const outer=ib?['LRH · LID 42']:['Ethernet','IP · 10.0.2.8','UDP · 4791'];
    $('#net-wire').innerHTML=`<div class="net-hint">${step===4?'确认沿反向返回 · 下方保留原始写入包':'写入包的主要字段 · 按封装顺序排列'}</div>
      <div class="net-fields">${outer.map(t=>`<span>${t}</span>`).join('')}
      <b>BTH · QP 9</b><b>RETH · 地址与 rkey</b><i>1 KiB</i></div>`;
    $('#net-step').innerHTML=`<strong>${step+1} / 5　${steps[step]}</strong> ${details[step]}`;
  }
  netSelect(host.querySelector('.net-choices'),n=>{fabric=n;draw();});
  netSelect(host.querySelector('.net-steps .net-choices'),n=>{step=n;draw();});
  draw();
}
function netIcon(i) {
  const shape=i===0||i===4?
    '<rect x="8" y="5" width="44" height="32" rx="4"/><path d="M16 13h28M16 21h28M16 29h28"/><path stroke-width="5" d="M18 21h15"/>':
    i===2?'<rect x="3" y="8" width="54" height="26" rx="4"/><path d="M11 16h38M11 23v4m6-4v4m6-4v4m6-4v4m6-4v4m6-4v4m6-4v4"/>':
    '<rect x="7" y="4" width="46" height="31" rx="3"/><path d="M15 35v4h23v-4M7 12h7v14H7m18-12h12v12H25zM37 17h8M37 23h8M28 10v4m6-4v4M28 26v5m6-5v5"/>';
  return `<svg aria-hidden="true" viewBox="0 0 60 42" stroke="currentColor" fill="none" stroke-width="2" stroke-linejoin="round">${shape}</svg>`;
}

function mountTraffic(host) {
  host.innerHTML=`<figure class="net-figure" aria-label="两台发送端共用一个 800G 出口">
    <div class="row"><label for="net-rate">每台发送速率</label><output id="net-rate-value" for="net-rate"></output></div>
    <input type="range" id="net-rate" min="200" max="800" step="100" value="800">
    <div class="net-flow"><div><span id="net-a"></span><span id="net-b"></span></div>
      <svg viewBox="0 0 48 74" aria-hidden="true"><path d="M0 14H9Q17 14 21 26T35 37H46M0 60H9Q17 60 21 48T35 37M39 31L46 37 39 43"/></svg>
      <div><strong>交换机</strong><small id="net-offered"></small></div><b>→</b>
      <div><strong>接收端</strong><small>上限 800G</small></div></div>
    <div class="net-hint">从空队列开始，在最初 10 μs 内到达的数据</div>
    <div class="net-track" aria-hidden="true"><span id="net-sent"></span><span id="net-backlog"></span></div>
    <div class="row net-amounts"><span id="net-through"></span><span id="net-wait"></span></div>
    <figcaption id="net-total" aria-live="polite"></figcaption>
    </figure>
    <section class="section explanation" id="net-buffer" data-nav="队列怎么算">
    <h2>多出来的字节去了哪里？</h2>
    <p>两台各发 800 Gb/s，一秒钟合计到达 1600 Gb，出口最多送走 800 Gb。把差额换算成字节，每微秒就多出 100 kB。即使只持续 10 μs，也要给这次突发多留 1 MB 缓存。若持续 100 μs，所需空间还会增加到 10 MB。</p>
    <p>图中把速率看成连续流量，假定反馈尚未生效、缓存足够、无丢包，忽略包头开销。这里用十进制，1 kB 是 1000 字节。真实设备会在缓存耗尽前尝试限流，实际上能排多少数据取决于缓存配置。</p>
    ${netCheck('队列里已经有 1 MB，两端各降到 400G，能排空吗？','各发 400G 时总输入刚好等于输出，已有的 1 MB 会留下。两端若都降到 200G，出口每秒可多送走 400 Gb，即每微秒 50 kB，排空 1 MB 需要 20 μs。')}
    </section>
    <section class="section explanation" id="net-credit" data-nav="IB 信用流控">
    <h2>InfiniBand 怎样避免下一跳收不下？</h2>
    <p>同一条物理链路上可以划分多个虚拟通道（Virtual Lane，VL）。对普通数据 VL，下游端口通告自己能接收多少数据，上游据此记下可用的信用额度（credit）。发送一个包前，上游先检查该 VL 的额度够不够。额度用尽就等待，等下游释放接收缓存并更新额度再继续发。</p>
    <p>这个许可能管到相邻端口。若最后一个出口一直忙，上游也会逐级等候，形成背压。它和接收网卡返回的 RC 确认不同，拿到一跳的信用只能说明下一跳有缓存可用。Quantum-X800 还支持根据遥测调速和自适应选路，用来减轻持续拥塞。</p>
    </section>
    <section class="section explanation" id="net-feedback" data-nav="RoCE 拥塞反馈">
    <h2>RoCEv2 怎样让发送端慢下来？</h2>
    <p>以数据中心量化拥塞通知（DCQCN）为例。交换机看到出口队列增长，按策略在支持显式拥塞通知（ECN）的 IP 包上标记 CE。目的网卡收到带标记的包后，向源网卡回送拥塞通知包（CNP）。源网卡根据反馈降低对应 QP 的发送速率，随后在拥塞消退时逐步恢复。</p>
    <div class="net-feedback" aria-label="ECN 和 CNP 的反馈路径"><span>交换机<br><b>标记 CE</b></span><i>→</i><span>目的网卡<br><b>发回 CNP</b></span><i>→</i><span>源网卡<br><b>调低速率</b></span></div>
    <p>另一种信号只传一跳。启用优先级流控（Priority Flow Control，PFC）后，接收缓存紧张的端口可以让邻居暂停某个优先级的流量。共享这个优先级的其他流也可能一起等，背压还可能向上游扩散。NVIDIA Cumulus Linux 5.19 既有 PFC 配合 ECN 的无损配置，也提供使用 ECN、不开 PFC 的有损配置。看到 RoCEv2 这个名字，仍须检查实际配置。</p>
    </section>
    <section class="section explanation" id="net-routing" data-nav="自适应路由">
    <h2>换一条路能解决吗？</h2>
    <p>如果两台叶交换机之间有多条上行路径，自适应路由可以把包送去相对空闲的出口。Spectrum-X 还让 SuperNIC 结合往返时间（RTT）与拥塞标记调速，并在多个独立网络平面之间分配流量。前面的 DCQCN 例子只说明一种反馈机制，具体算法随平台和配置而变。</p>
    <p>回到图中的接收端。无论中间经过哪台交换机，两个发送端最终都要共用同一条 800G 链路。要让队列不再增长，需要把两条流的总速率压到 800G 以内，或让接收端真正用上更多链路。</p>
    </section>`;
  const slider=$('#net-rate');
  function update(){
    const r=slider.valueAsNumber, input=r*2, sent=Math.min(input,800), excess=input-sent;
    const sentKB=sent*10/8, waitKB=excess*10/8;
    $('#net-rate-value').textContent=r+' Gb/s';
    slider.setAttribute('aria-valuetext',r+' Gb/s');
    $('#net-a').textContent='A · '+r+'G';
    $('#net-b').textContent='B · '+r+'G';
    $('#net-offered').textContent='流入 '+input+'G';
    $('#net-sent').style.width=(sent/16)+'%';
    $('#net-backlog').style.width=(excess/16)+'%';
    $('#net-through').textContent='已转发 '+sentKB+' kB';
    $('#net-wait').textContent='仍排队 '+waitKB+' kB';
    $('#net-total').textContent=input>800?
      `每秒多到达 ${excess} Gb。10 μs 内需要额外缓存 ${waitKB} kB。`:
      input===800?'收发刚好平衡。新到达的数据不再增加排队量，原有积压也不会减少。':
      `输入低于出口上限。若已有排队数据，10 μs 内最多还可以送走 ${1000-sentKB} kB。`;
  }
  slider.oninput=update;
  update();
}

function mountProducts(host) {
  const models=[
    {name:'Q3400-RA', family:'Quantum-X800', protocol:'InfiniBand XDR', cages:72, ref:'ibspec'},
    {name:'SN6600', family:'Spectrum-6', protocol:'Ethernet · RoCEv2', cages:64, ref:'sn6pdf'}
  ];
  host.innerHTML=`<figure class="net-figure" aria-label="从单条通道换算到交换机端口">
    <div class="row">${netChoices('选择交换机',['IB · Q3400-RA','以太网 · SN6600'])}<span class="net-hint">2026-12-22 核对</span></div>
    <div id="net-hardware"></div>
    <figcaption id="net-capacity" aria-live="polite"></figcaption>
    </figure>
    <section class="section explanation" id="net-chassis" data-nav="机架与网卡">
    <h2>单口 800G，为什么每块 GPU 有 1.6T？</h2>
    <p>${netRef('rubin','DGX Vera Rubin NVL72 的规格表')}把三种连接分开列。机架内的 72 块 Rubin GPU 通过 NVLink 交换系统互连。跨机架的计算网络有 144 个单端口 ConnectX-9 VPI 接口，每个 800 Gb/s。另列的 18 个双端口 BlueField-4 用于基础设施服务，下面单算计算网络。</p>
    <p>144 个端口除以 72 块 GPU，平均每块对应两个端口。每块 GPU 的标称连接带宽就是 2 × 800 Gb/s = 1.6 Tb/s。只用其中一条 800G 链路，单向上限换成字节是 800 ÷ 8 = 100 GB/s。要接近两条链路的总和，还要看 GPU 到网卡的拓扑、流量分配以及接收端的能力。</p>
    <p>网卡的 VPI（Virtual Protocol Interconnect）表示可按支持的模式接入 IB 或以太网。同一个端口一次选一种链路协议，切换模式后端口上限仍是 800 Gb/s。部署时网卡、线缆、交换端口和软件必须配套。</p>
    <table><caption>主机端器件与配置示例</caption><thead><tr><th scope="col">器件</th><th scope="col">读规格时关注什么</th></tr></thead><tbody>
      <tr><th scope="row">${netRef('cx8','ConnectX-8')}</th><td>这版 SuperNIC 规格列出 IB 可用 1 × 800G，双口以太网为 2 × 400G，两者总上限均为 800 Gb/s。</td></tr>
      <tr><th scope="row">${netRef('cx9','ConnectX-9')}</th><td>IB 或以太网可用 1 × 800G 或 2 × 400G，支持 RoCEv2 和 GPUDirect RDMA。单个器件合计最高 800 Gb/s。</td></tr>
      <tr><th scope="row">${netRef('dpu','BlueField-4 DPU')}</th><td>数据处理器承担网络、存储和安全服务卸载，平台最高 800 Gb/s。上述 DGX 的规格写作双端口、每口 400 Gb/s。</td></tr>
    </tbody></table>
    </section>
    <section class="section explanation" id="net-fabric" data-nav="交换网络">
    <h2>两套交换网络各做了什么？</h2>
    <p>采用 InfiniBand 时，ConnectX 作为主机通道适配器（HCA）接入 Quantum-X800。子网管理器负责发现拓扑和建立转发表。对受支持的集合通信，SHARP v4 可以让交换机参与归约。例如两条下行分支分别贡献 3 和 5，交换机能先合成部分和 8，再把这个结果送上去。这需要通信库和网络共同启用，普通 RDMA Write 会原样传送数据。</p>
    <p>采用 RoCEv2 时，ConnectX 在以太网模式下接入 Spectrum 交换机。Spectrum-X 指这套由网卡、交换机和软件协同工作的以太网平台，Spectrum-6 是交换芯片，SN6600 是采用该芯片的交换机型号。交换机观察出口拥塞并选择路径，网卡结合反馈控制注入网络的流量。实际搭建时可查${netRef('stack','Spectrum-X 验证组合')}，其中 2026 年 12 月的 Vera Rubin NVL72 v3.1.0 条目把 ConnectX-9 固件、Cumulus Linux、DOCA Host 与 NCCL 版本列在一起。</p>
    </section>
    <section class="section explanation" id="net-spine" data-nav="叶脊拓扑">
    <h2>从一台交换机扩到两层网络</h2>
    <p>服务器先接叶交换机（leaf），不同叶交换机通过脊交换机（spine）互连。在下面这个小网络里，A 和 B 分属两台叶交换机。试着换一台脊交换机，看看哪几段链路仍然共用。</p>
    <figure class="net-figure net-fabric" aria-label="两台叶交换机和两台脊交换机之间的两条可选路径">
      ${netChoices('选择中间路径',['经过脊交换机 1','经过脊交换机 2'])}
      <svg viewBox="0 0 320 162" role="img" aria-label="A 接入左侧叶交换机，B 接入右侧叶交换机。左右叶交换机都连接两台脊交换机。">
        <path d="M76 138V82H76V26L244 82V26L76 82M244 82V138" fill="none" stroke="#91aba2" stroke-width="2"/>
        <path id="net-highlight" fill="none" stroke="#ad542e" stroke-width="4" stroke-linejoin="round"/>
        ${['脊交换机 1','脊交换机 2','叶交换机 A','叶交换机 B','主机 A','主机 B'].map((label,j)=>
          `<g transform="translate(${j%2?244:76} ${26+56*Math.floor(j/2)})"><rect x="-48" y="-14" width="96" height="28" rx="5" fill="${j<4?'#126b5c':'#d7ebe3'}"/>
          <text y="5" text-anchor="middle" font-size="14" fill="${j<4?'white':'#125144'}">${label}</text></g>`).join('')}
      </svg>
      <figcaption id="net-via" aria-live="polite"></figcaption>
    </figure>
    <p>再把端口数放大。用 144 口的 Q3400-RA 搭一张单平面、上下行等带宽的两层胖树（fat-tree）。每台叶交换机留 72 口接主机，其余 72 口各连一台脊交换机。每台脊交换机能接 144 台叶交换机，整张网最多接 144 × 72 = 10,368 个主机端口。这里假定每条链路等速，每对叶、脊之间只连一条线，且没有预留端口。若一台服务器占用多个端口，服务器数量就会相应减少。</p>
    ${netCheck('SN6600 留一半 800G 端口作上行，还能接多少个单口主机？','128 个数据口里有 64 个上行，另 64 个可接主机，每侧各 51.2 Tb/s。若用 96 个口接主机、只留 32 个上行，跨叶流量的下行与上行带宽比是 3∶1。')}
    </section>
    <section class="section explanation" id="net-optics" data-nav="光模块与 CPO">
    <h2>光引擎挪到了哪里？</h2>
    <p>在上图两款可插拔机型中，高速电信号从交换芯片沿电路板走到面板的 OSFP 插槽。使用光模块时，光电转换发生在模块里。共封装光学（Co-Packaged Optics，CPO）把光引擎移到交换芯片的封装内，缩短高速电通路。光引擎位置变了，单口速率可以保持不变。</p>
    <table><caption>按厂商规格列出的共封装光学机型</caption><thead><tr><th scope="col">机型</th><th scope="col">数据端口与交换容量</th></tr></thead><tbody>
      <tr><th scope="row">${netRef('ibspec','Q3450-LD')}</th><td>Quantum-X Photonics，144 × 800G IB，合计 115.2 Tb/s。对端若是可插拔交换机，${netRef('manual','组网清单')}中的双端口 1.6T 模块装在对端。</td></tr>
      <tr><th scope="row">${netRef('sn6pdf','SN6810-LD')}</th><td>一颗 Spectrum-6，128 × 800GbE，合计 102.4 Tb/s。</td></tr>
      <tr><th scope="row">${netRef('sn6pdf','SN6800-LD')}</th><td>四颗 Spectrum-6，合计 409.6 Tb/s。每个光连接器的四条 200G 通道分接四颗芯片。规格表列出 2048 × 200GbE，800G 数据口一栏为空。</td></tr>
    </tbody></table>
    <p>这些是官网和规格表列出的配置。兼容性要回到具体料号、固件和介质核对。标称速率不含对应用有效吞吐的承诺，也无法说明某个集群已经部署了哪套设备。</p>
    </section>`;
  function draw(i){
    const model=models[i], ports=model.cages*2, total=ports*800/1000;
    $('#net-hardware').innerHTML=`<div class="net-system">
      <div>${netIcon(1)}<b>ConnectX-9</b><small>单口 800G</small></div>
      <div class="net-lanes"><b>4 × 200G</b><svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
        ${[3,10,17,24].map(y=>`<path d="M0 ${y}H99m-4 -2.5 4 2.5 -4 2.5"/>`).join('')}</svg><small>${model.protocol}</small></div>
      <div>${netIcon(2)}<b>${model.name}</b><small>${model.family}</small></div></div>
      <div class="row net-hint"><span>${model.name} · ${model.cages} 个 OSFP 数据插槽</span><span>每格两行，各代表 1 个 800G 口</span></div>
      <div class="net-cages" aria-hidden="true">${'<i></i>'.repeat(model.cages)}</div>`;
    $('#net-capacity').innerHTML=`<strong>${model.cages} × 2 = ${ports} 个数据端口</strong>　${ports} × 800 Gb/s = ${total} Tb/s。${netRef(model.ref,model.name+' 规格表')}中一个双端口插槽就能接两条上图的 800G 链路。`;
  }
  netSelect(host.querySelector('.net-choices'),draw);
  draw(0);
  function via(index) {
    $('#net-highlight').setAttribute('d',`M76 138V82L${index?244:76} 26 244 82V138`);
    $('#net-via').textContent=`A → 叶 A → 脊 ${index+1} → 叶 B → B。改道能避开拥塞的上行链路，两端主机接入的链路仍然是原来的两条。`;
  }
  netSelect(host.querySelector('.net-fabric .net-choices'),via);
  via(0);
}

function mountSerdes(host) {
  host.innerHTML=`<figure class="net-figure net-scope" aria-label="八位数据的串行和并行转换">
    <div class="row">${netChoices('信号编码',['NRZ','PAM4'])}<span class="net-hint" id="net-baud"></span></div>
    <svg id="net-wave" role="img"></svg>
    <div class="row net-hint"><span class="net-key">串行信号</span><span class="net-sample">采样点</span><span id="net-interval"></span></div>
    <div class="net-play">
      <button type="button" id="net-play"></button>
      <div><div class="row"><label for="net-progress" id="net-count"></label><output for="net-progress" id="net-byte"></output></div>
      <input type="range" min="0" max="8" value="8" step="1" id="net-progress"></div>
    </div>
    <figcaption id="net-observation"></figcaption>
    </figure>
    <section class="section explanation" id="net-sample-time" data-nav="采样时钟">
    <h2>电压没有跳变，怎样知道收到了两位？</h2>
    <p>先选两电平的不归零编码（NRZ）。这里按从左到右的顺序发送 <code>10110010</code>，一个符号携带一位，1 ns 内要发八个符号。一个符号占 125 ps。第 3 位和第 4 位都是 1，于是高电平从 250 ps 一直保持到 500 ps。两个橙点分别落在 312.5 ps 和 437.5 ps，两次采样都读到 1。</p>
    <p>接收端用信号的跳变来校正本地时钟。在短暂没有跳变的区间，时钟仍按已经恢复的节拍工作。这个过程叫时钟与数据恢复（Clock and Data Recovery，CDR）。找准采样点后，接收端还要确定哪些位属于同一组。图中预先给定了字节边界，并假设时钟已经锁定。</p>
    </section>
    <section class="section explanation" id="net-pam" data-nav="PAM4 与通道">
    <h2>四个电平怎样传两位？</h2>
    <p>把上方切换到四电平脉冲幅度调制（PAM4）。本例从低到高把电平标成 <code>00、01、11、10</code>，相邻电平的编码只差一位。原来的八位分成 <code>10、11、00、10</code>，四次采样就够了。在同样的 8 Gb/s 下，符号率从每秒 80 亿次（8 GBd）降到每秒 40 亿次（4 GBd）。</p>
    <p>若电压摆幅相同，四个等距电平之间的间隔只有两电平时的三分之一。噪声、信道衰减和相邻符号相互干扰都会让判决更困难。真实链路需要均衡、时钟恢复和纠错，图中的方波只演示符号与比特的关系。</p>
    <p>在${netRef('cable','NVIDIA XDR')}上，一条高速通道（lane）使用 200G 级 PAM4。把四条这样的通道并在一起，就有一个 800 Gb/s 端口。端口标称速率和实际线路上的编码速率口径不同，精确波特率还需要查编码和前向纠错开销。图中只画单向传输，全双工电链路另有反向通道。</p>
    ${netCheck('如果固定的是每秒 80 亿个符号，换成 PAM4 会怎样？','每个符号可传两位，理想原始比特率变成 16 Gb/s。这个字节只占 4 个符号，发送时间变成 0.5 ns。图上固定的是比特率，所以切换编码时两条时间轴都保留 1 ns。')}
    </section>`;
  const svg=$('#net-wave'), slider=$('#net-progress'), play=$('#net-play');
  const bits='10110010';
  let group=1, count=8, timer=null, frame;
  function plot(){
    const w=Math.floor(svg.getBoundingClientRect().width);
    if(!w)return;
    const narrow=w<470, side=Math.min(116,Math.round(w*.17)), col=narrow?20:30;
    const step=narrow?22:25, top=34, cy=top+step*4, bottom=top+step*8;
    const symbols=8/group, unit=(w-side*2)/symbols;
    const levels=group===1?['0','1']:['00','01','11','10'];
    const value=i=>bits.slice(i*group,(i+1)*group);
    const y=i=>cy+33-66*levels.indexOf(value(i))/(levels.length-1);
    const x=i=>side+unit*i;
    const text=(a,b,t,size=13,c='#263e39')=>`<text x="${a}" y="${b}" fill="${c}" font-size="${size}" text-anchor="middle">${t}</text>`;
    const path=(d,c,width=1,fill='none',dash='none')=>`<path d="${d}" stroke="${c}" stroke-width="${width}" fill="${fill}" stroke-linejoin="round" stroke-dasharray="${dash}"/>`;
    svg.setAttribute('viewBox',`0 0 ${w} ${bottom+31}`);
    svg.setAttribute('aria-label',`${group===1?'NRZ':'PAM4'}，输入 ${bits}。已采样 ${count} 个符号，得到 ${bits.slice(0,count*group)||'空'}。`);
    let out=text(w/2,18,'串行传输 · 8 Gb/s',narrow?12:14);
    for(const send of [true,false]){
      const flip=a=>send?a:w-a, color=send?'#096658':'#a3471b';
      const a=col+(narrow?9:18),b=side-(narrow?9:16);
      out+=text(flip(side/2),18,send?(narrow?'输入':'并行输入'):count===symbols?(narrow?'输出':'并行输出'):(narrow?'接收':'接收缓存'),narrow?12:14);
      out+=path(`M${flip(a)} ${top+2}L${flip(b)} ${cy-13}v26L${flip(a)} ${bottom-2}Z`,color,1,send?'#d8eee6':'#f9e4d6');
      for(let i=0;i<8;i++){
        const yy=top+(i+.5)*step, show=send||i<count*group;
        const active=count<symbols&&Math.floor(i/group)===count-1;
        const shade=active?color:!show?'#e7eeeb':send?'#d6ebe3':'#f8e5d7';
        out+=path(`M${flip(col+1)} ${yy}H${flip(a)}`+(active?`L${flip(b)} ${cy}`:''),active?color:'#adbfba',active?2:1);
        out+=`<rect x="${send?1:w-1-col}" y="${yy-step/2+1}" width="${col}" height="${step-2}" rx="4" fill="${shade}"/>`;
        out+=text(flip(col/2+1),yy+5,show?bits[i]:'·',14,active?'#fff':'#192b2a');
      }
      out+=path(`M${send?flip(b):flip(side-1)} ${cy}H${send?flip(side-1):flip(b)}m-4 -3l4 3 -4 3`,color,1.6);
      out+=text(flip(side/2),bottom+20,send?'串行器':'解串器',narrow?12:14);
    }
    for(let i=0;i<=symbols;i++){
      out+=path(`M${x(i)} ${cy-47}v94`,'#c5d5cf',1,'none','3 4');
      if(i<symbols)out+=text(x(i+.5),cy-57,value(i),narrow?14:16,i<count?'#152d29':'#61736f');
    }
    if(group===2)for(let j=0;j<4;j++)out+=path(`M${side} ${cy+33-j*22}H${w-side}`,'#dbe2de');
    for(let i=0;i<symbols;i++){
      out+=path(`M${x(i)} ${i?y(i-1):y(i)}V${y(i)}H${x(i+1)}`,i<count?'#096658':'#9cadab',2.5);
      if(i<count)out+=`<circle cx="${x(i+.5)}" cy="${y(i)}" r="5" fill="#b9521b" stroke="white" stroke-width="1.5"/>`;
    }
    out+=path(`M${side} ${cy+52}H${w-side}`,'#94aaa3');
    for(let i=0;i<=symbols;i++)out+=path(`M${x(i)} ${cy+52}v5`,'#94aaa3');
    out+=text(side,cy+72,'0',12)+text(w/2,cy+72,'500 ps',12)+text(w-side,cy+72,'1 ns',12);
    svg.innerHTML=out;
  }
  function show(){
    slider.max=String(8/group);
    slider.value=String(count);
    $('#net-baud').textContent=8/group+' GBd · 每符号 '+group+' 位';
    $('#net-count').textContent='已采样 '+count+' / '+slider.max+' 次';
    $('#net-byte').textContent=bits.slice(0,count*group)+'·'.repeat(8-count*group);
    $('#net-interval').textContent='间隔 '+group*125+' ps';
    $('#net-observation').textContent=group===1?
      '第 3、4 位共用一段连续的高电平，接收端按时钟在这段高电平上读了两次。':
      '同一字节按 10、11、00、10 分组。每个符号携带两位，四个采样点就能还原八位数据。';
    play.textContent=timer!==null?'暂停':count>0&&count<8/group?'继续':group===1?'逐位播放':'逐符号播放';
    plot();
  }
  function stop(){clearInterval(timer);timer=null;}
  function pause(){if(timer!==null){stop();show();}}
  play.onclick=()=>{
    if(timer!==null)return pause();
    if(count===8/group)count=0;
    timer=setInterval(()=>{
      if(document.hidden||!svg.isConnected)return pause();
      count++;
      if(count===8/group)stop();
      show();
    },670);
    show();
  };
  slider.oninput=()=>{stop();count=slider.valueAsNumber;show();};
  netSelect(host.querySelector('.net-choices'),i=>{stop();group=i+1;count=8/group;show();});
  const resize=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(plot);});
  resize.observe(svg);
  const visible=new IntersectionObserver(entries=>{if(!entries[0].isIntersecting)pause();});
  visible.observe(svg);
  const listener=new AbortController();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},{signal:listener.signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')pause();},{signal:listener.signal});
  releaseMotion=()=>{stop();listener.abort();resize.disconnect();visible.disconnect();cancelAnimationFrame(frame);releaseMotion=null;};
  show();
}

const foundations = [
  ['data','程序与数据','同一串比特可以表示整数、地址或浮点数。调用 print 时，程序怎么知道该打印哪一个？'],
  ['machine','指令与电路','一条加法指令从寄存器取数，送进加法器，再把结果写回寄存器。'],
  ['performance','算法与性能','改变循环顺序和数据布局，比较要做多少次运算、搬多少字节。'],
  ['runtime','编译与运行','一个变量从源码走到寄存器，途中谁决定它的类型、地址和生存期？'],
  ['systems','系统与并发','两个线程同时读写文件，内核什么时候会让其中一个等一等？'],
  ['distributed','分布式通信','一次远程调用迟迟没有返回。请求可能丢在哪里，服务又怎样找到彼此？'],
  ['consistency','时间与一致性','把几台机器的日志放在一起，判断事件先后，检查事务和副本的状态。'],
  ['applications','系统案例','手机掉线、视频卡顿、大规模计算变慢，背后可能是不同的资源限制。']
];
const engineering = [
  ['cluster','GPU 集群','两张 GPU 互传数据，在一台机器里怎么走？跨机器时又经过哪段网络？'],
  ['kernel','CUDA 与性能','以一个矩阵块为例，算一算从读入到乘加、写回，时间分别花在哪里。'],
  ['inference','大模型推理','提示词先做预填充，回复再逐个 token 生成。两个阶段都需要分配缓存。']
];
const groups = [...foundations, ...engineering];
function category(id) {
  if (id.startsWith('INFRA-')) {
    const num = Number(id.slice(6));
    return num < 24 ? 'cluster' : num < 32 ? 'kernel' : 'inference';
  }
  for (const [prefix, key] of [['CODE','machine'],['PP','performance'],['CC','runtime'],['OSX','systems']]) {
    if (id.startsWith(prefix)) return key;
  }
  const n = Number(id.slice(2));
  const i = [8,16,24,32,40,52,64,72].findIndex(end => n <= end);
  return foundations[i]?.[0] ?? 'applications';
}
function mapText(value) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/\b(infra|cs|cc|pp|code|osx)[-\s]*0*(\d+)\b/g, '$1$2#');
}
// The overview and each full lesson share the same frames and playback controls.
const mapExamples = [
  ['CS01','Python 输出','运行 print(5)，为什么管道里读到的却是 53 和 10？'],
  ['INFRA-030','GPU 乘加','矩阵分块送进 Tensor Core 后，部分和存在哪里？'],
  ['INFRA-032','推理请求','按下发送后，请求到哪一步才用上 GPU？'],
  ['INFRA-023','多卡通信','跨机通信变慢，先查 GPU 互连还是网络？']
];
function showMapExample(id) {
  const [selected,,question] = mapExamples.find(([key])=>key===id) || mapExamples[0];
  releaseMotion?.();
  current = lessonFor(selected);
  $('#map-paths').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.value===selected)));
  $('#map-demo').innerHTML = `<h2>${esc(question)}</h2>${tracePanel(current,diagramFor(selected))}
    <div class="row"><a class="continue" href="#lesson/${selected}">进入本课 · ${esc(readingTitle(selected))} →</a>
    <span class="field-hint">${current.minutes} 分钟</span></div>`;
  mountTrace();
}
function renderMap(filter='all',example) {
  document.title='计算机体系课程 · Computer Systems';
  const overview = [['all','全部课程'],['base','基础全册']];
  const tabs = [...overview, ...groups, ['cases','系统设计题']];
  const active = tabs.some(([key]) => key === filter) ? filter : 'all';
  const tabLink = ([k,t]) => `<a href="#map/${k}" ${k===active?'aria-current="page"':''}>${t}</a>`;
  const chapterOptions = list => list.map(([key,name]) =>
    `<option value="${key}" ${key===active?'selected':''}>${name}</option>`).join('');
  const selected = active === 'base' ? foundations : groups.filter(([k]) => active === 'all' || active === k);
  const chapters = selected.map(([key,title,intro]) => {
    const items = data.lessons.filter(l => category(l.id) === key).map(l => ({
      id:l.id, title:readingTitle(l.id), minutes:l.minutes,
      text:mapText([l.id,title,l.title,readingTitle(l.id),l.question,l.reading_zh?.question,...(l.book_refs || [])].join(' '))
    }));
    return {key,title,intro,items};
  });
  const exercises = active === 'all' || active === 'cases' ? practiceCases() : [];
  $('#reader').innerHTML = `<header class="hero map-heading">
    <div class="breadcrumb"><a href="../#notes">Computer Systems</a> / 中文课程</div>
    <div class="row"><h1>计算机体系课程</h1>
    <a href="#map/all" id="all-topics">全部 ${data.lessons.length} 节课 ↓</a></div>
    </header>
    <nav id="map-paths" aria-label="推演主题">${mapExamples.map(([id,label])=>
      `<button type="button" value="${id}">${label}</button>`).join('')}</nav>
    <section id="map-demo" aria-label="课程推演"></section>
    <a class="gpu-banner" href="#gpu"><svg width="80" height="46" viewBox="0 0 80 46" aria-hidden="true">
      <path d="M4 42L45 5H76V42Z" fill="#d5ede3"/><path d="M4 42L45 5H76" fill="none" stroke="currentColor" stroke-width="2.5"/>
      <path d="M28 20V42" stroke="#ad542e" stroke-dasharray="3 2"/><circle cx="28" cy="20" r="4" fill="#ad542e"/>
    </svg><span><b>现代 GPU 编程</b><small>四张交互图 · Roofline、异步搬运、GEMM 和注意力</small></span><span>→</span></a>
    <a class="gpu-banner net-banner" href="#network/rdma"><svg width="80" height="46" viewBox="0 0 80 46" aria-hidden="true">
      <path d="M9 35 24 11 40 35 56 11 71 35M9 35 56 11M24 11 71 35" fill="none" stroke="#8fb5a9" stroke-width="1.5"/>
      <path d="M9 35 24 11 71 35" stroke="#ad542e" stroke-width="2.6" fill="none"/>
      <path d="M2 30h14v10H2zM33 30h14v10H33zM64 30h14v10H64zM15 6h18v10H15zM47 6h18v10H47z" fill="currentColor"/>
    </svg><span><b>InfiniBand 与 RoCEv2</b><small>追踪一次 RDMA 写入 · 拥塞控制、NVIDIA 产品架构与 SerDes</small></span><span>→</span></a>
    <div id="map-tools">
      <nav class="chapter-tabs" aria-label="按主题筛选">
        <div>${overview.map(tabLink).join('')}${engineering.map(tabLink).join('')}${tabLink(['cases','系统设计题'])}</div>
        <div>${foundations.map(tabLink).join('')}</div>
      </nav>
      <div class="map-selector">
        <select aria-label="选择课程章节" id="map-selector">
          ${chapterOptions(overview)}
          <optgroup label="系统基础">${chapterOptions(foundations)}</optgroup>
          <optgroup label="工程实践">${chapterOptions(engineering)}</optgroup>
          ${chapterOptions([['cases','系统设计题']])}
        </select>
      </div>
      <div class="map-search">
        <input type="search" id="query" autocomplete="off" aria-label="搜索课名、问题、教材或编号" aria-controls="matches" placeholder="搜索课名、问题、教材或编号">
        <span role="status" id="match-count" aria-atomic="true"></span>
      </div>
    </div>
    <div id="matches"></div>`;
  showMapExample(example);
  $('#map-paths').onclick = event=>{
    const chosen=event.target.closest('button');
    if(!chosen)return;
    showMapExample(chosen.value);
    history.replaceState(null,'','#map/'+active+'/'+chosen.value);
    buildSectionNav();
  };
  const query = $('#query');
  $('#all-topics').onclick = event=>{
    event.preventDefault();
    query.value='';
    if(active!=='all')location.hash='map/all';
    else{
      filterRows();
      $('#map-tools').scrollIntoView({block:'start'});
      query.focus({preventScroll:true});
    }
  };
  function filterRows() {
    const terms = mapText(query.value.trim()).split(/\s+/);
    const match = text => terms.every(term => text.includes(term));
    let count = 0;
    const sections = chapters.map(({key,title,intro,items}) => {
      const results = items.filter(item => match(item.text));
      if (!results.length) return '';
      count += results.length;
      const number = String(groups.findIndex(([k]) => k === key) + 1).padStart(2, '0');
      return `<section class="map-stage" id="group-${key}" data-nav="${title}">
        <details class="topic-list" ${terms.some(Boolean)||selected.length===1?'open':''}>
        <summary><span class="chapter-number">${number}</span>${title}<small>${results.length} 节</small></summary>
        <p>${intro}</p>${results.map(l => `<article class="unit-card"><a href="#lesson/${esc(l.id)}">
        <span class="unit-code">${esc(l.id)}</span><h3>${esc(l.title)}</h3><span class="unit-state">${esc(l.minutes)} 分钟 →</span>
        </a></article>`).join('')}</details></section>`;
    }).join('');
    const cases = exercises.filter(c => match(mapText([c.title,c.id,c.question,'系统设计题'].join(' '))));
    const network = ['all','cluster'].includes(active) ? networkPages.filter(p =>
      match(mapText([p.title,p.tab,p.terms,'网络图解 GPU 集群'].join(' ')))) : [];
    const feature = network.length && (active === 'cluster' || terms.some(Boolean)) ?
      `<section id="net-results" class="case-links" data-nav="网络图解"><h2>网络图解</h2>
       ${network.map(p=>`<a href="#network/${p.id}">${p.title}<span>→</span></a>`).join('')}</section>` : '';
    $('#match-count').textContent = [count || (!cases.length && !feature) ? `${count} 节课` : '', feature ? `${network.length} 篇图解` : '', cases.length ? `${cases.length} 道题` : ''].filter(Boolean).join(' · ');
    $('#matches').innerHTML = (feature + sections + (cases.length ? `<section id="challenges" data-nav="系统设计题" class="case-links">
      <h2>系统设计题</h2>${cases.map(c => `<a href="#case/${esc(c.id)}">${esc(c.title)} <span>→</span></a>`).join('')}</section>` : '')) ||
      `<p class="public-notes">当前范围没有匹配的内容。${active!=='all'?'<a href="#map/all" id="widen-search">在全部课程中搜索</a>':'请试试更短的关键词。'}</p>`;
    buildSectionNav();
  }
  $('#map-selector').onchange = event => { location.hash = 'map/' + event.target.value; };
  query.oninput = filterRows;
  filterRows();
}
function renderLibrary() {
  document.title='教材与作业 · 计算机体系课程';
  $('#reader').innerHTML=`<header class="hero"><div class="breadcrumb"><a href="#map">课程目录</a> / 参考资料</div>
    <h1>教材与作业</h1><p class="question">这六本书可以按主题挑着读。原书、讲义和代码的授权各有不同，请查阅相应发布方的说明。</p>
    <a href="#gpu/path">查看现代 GPU 编程的阅读路线与作业 →</a><br>
    <a href="#network/products">NVIDIA 网络产品、规格表与架构资料 →</a></header>
    <section class="public-notes" id="shelf" data-nav="基础教材">
      ${data.books.map(b=>`<article><h3>${esc(b.zh_title)} · 第 ${esc(b.edition)} 版</h3><p>${esc(b.title)}</p>${paras(b.purpose)}</article>`).join('')}</section>
    ${[['guides','大学课程与作业'],['open_books','公开教材与源码'],['articles','核心文章']].map(([key,label])=>
      `<section class="public-notes" id="${key}" data-nav="${label}"><h2>${label}</h2>
      ${data.resources[key].map(r=>`<article><h3>${publicLink(r.url,r.title)}</h3>${paras(r.reason || '')}
        <div class="resource-links">${r.repo_url?publicLink(r.repo_url,'源码'):''} ${r.exercises_url?publicLink(r.exercises_url,'练习与作业'):''}</div>
        </article>`).join('')}</section>`).join('')}`;
}
function renderLesson(lesson) {
  current=lesson;
  const id=lesson.id, guide=lesson.reading_zh, diagram=diagramFor(id), ex=lesson.experiment;
  const index=data.lessons.indexOf(lesson);
  const more=lesson.reading_zh?`<details class="answer"><summary>阅读英文讲解</summary><div lang="en">${paras([lesson.question,...lesson.explanation])}</div></details>`:'';
  const paragraphs=guide?.paragraphs || lesson.explanation;
  const adjacent=pos=>{
    const other=data.lessons[pos];
    return other?`<a href="#lesson/${esc(other.id)}">${pos<index?'上一节':'下一节'} · ${esc(readingTitle(other.id))} →</a>`:'<a href="#map">回到目录 →</a>';
  };
  document.title=readingTitle(id)+' · 计算机体系课程';
  $('#reader').innerHTML=`<header id="opening" data-nav="本课问题" class="hero lesson-header">
    <div class="breadcrumb"><a href="#map">课程目录</a> / <a href="#map/${category(id)}">${groups.find(([key])=>key===category(id))[1]}</a> / <span class="eyebrow">${esc(id)}</span><span class="time">${esc(lesson.minutes)} 分钟</span></div>
    <h1>${esc(readingTitle(id))}</h1><p class="question">${technicalText(guide?.question || lesson.question)}</p>
    </header>
    ${tracePanel(lesson,diagram)}<section class="explanation">
      <div id="mechanism" data-nav="原理详解">${lessonParagraphs(paragraphs)}${more}
        ${networkLessonLink(id)}
        ${id==='INFRA-034'?'<p><a href="../kv-cache/" hreflang="en">英文图解练习 · 从每个头的 128 维算到每个 token 的 128 KiB →</a></p>':''}</div>
    </section>
    <section class="section public-experiment lab-card" id="exercise" data-nav="动手实验"><h2>动手实验</h2>
      ${paras(ex.instruction)}
      ${ex.download?`<a download href="${esc(ex.download)}">下载 ${esc(ex.download)} ↓</a>
      <p class="field-hint">在脚本所在目录使用 Python 3 运行。涉及 C 的例子需要本地编译器。</p>`:''}
      ${ex.command?`<pre><code>${esc(ex.command)}</code></pre>`:''}
      <details class="answer"><summary>核对预期结果</summary><div>${paras(ex.expected)}</div></details>
      <details class="answer"><summary>查看解答</summary><div class="lesson-answer">${paras(lesson.answer)}</div></details>
    </section>
    ${variation(lesson,diagram)}
    <section class="section" id="references" data-nav="出处与阅读">
      <h2>出处与阅读</h2>${paras(bookRefs(lesson.book_refs))}
      <details class="answer"><summary>参考资料</summary><ul class="sources">
      ${lesson.sources.map(s=>`<li>${publicLink(s.url,s.title)}<p>${esc(s.locator)}${s.checked_at?' · '+esc(s.checked_at):''}</p></li>`).join('')}</ul></details>
      ${guides(lesson)}
    </section>
    <nav class="sequence" aria-label="章节导航">${adjacent(index-1)}${adjacent(index+1)}</nav>`;
  mountTrace();
}
function route() {
  releaseMotion?.();
  if(!data) return;
  gpuObserver?.disconnect();
  gpuObserver=null;
  current=null;
  const [area,key,example] = location.hash.slice(1).split('/');
  const withinMap = area === 'map' && key && $('#map-tools');
  const priorQuery = withinMap ? $('#query').value : '';
  const nav=['gpu','library','network'].includes(area)?area:'map';
  document.querySelectorAll('.topbar nav a').forEach(a=>{
    a.classList.toggle('active',a.id==='nav-'+nav);
    if(a.classList.contains('active')) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  if(area==='gpu') renderGpu(key);
  else if(area==='network') renderNetwork(key);
  else if(area==='case') renderCase(key);
  else if(area==='library') renderLibrary();
  else if(area==='lesson' && lessonFor(key))renderLesson(lessonFor(key));
  else {
    renderMap(area==='map'?key:'all',example);
    if (priorQuery) {
      $('#query').value = priorQuery;
      $('#query').oninput();
    }
  }
  buildSectionNav();
  if (withinMap) {
    $('#map-tools').scrollIntoView({block:'start'});
  } else {
    window.scrollTo(0,0);
  }
}
window.addEventListener('hashchange',()=>{
  const switching = location.hash.startsWith('#map/') && $('#map-tools');
  if (location.hash !== '#reader') route();
  const target = switching ? ($('#map-selector').offsetWidth ? $('#map-selector') : $('.chapter-tabs [aria-current]')) : $('#reader');
  target?.focus({preventScroll:true});
});
fetch('lessons.json?v=6a1116c8290e').then(r=>{
  if(!r.ok) throw new Error('Unavailable');
  return r.json();
}).then(payload=>{data=payload;route();}).catch(()=>{
  $('#reader').innerHTML='<p>课程暂时无法加载，请刷新重试。</p><a href="../#notes">返回 Computer Systems</a>';
});

