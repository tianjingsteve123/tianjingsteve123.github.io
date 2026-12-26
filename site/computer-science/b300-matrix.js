// Register layout for FP16 A/B and FP32 C/D, mma.sync.aligned.m16n8k8.row.col.
window.drawB300Matrix = function drawB300Matrix(root) {
  const list = (n, fn) => Array.from({length:n}, (_,i) => fn(i)).join('');
  const A = (r,k) => r + k + 1;
  const B = (k,c) => (k + 1) * (c + 1);
  const D = (r,c) => (204 + 36 * r) * (c + 1);
  const owner = (name,r,c) => name === 'B' ? 4*c + (r >> 1) : 4*(r%8) + (c >> 1);
  const parts = [['A',16,A,'4 × FP16'],['B',8,B,'2 × FP16'],['D',16,D,'4 × FP32']];
  root.classList.add('b3-mat');
  root.innerHTML = `
    <div class="b3m-nav">
      <button type="button" aria-label="上一个线程">←</button>
      <label>线程<select aria-label="选择 warp 内的线程">${list(32,i=>`<option value="${i}">T${i}</option>`)}</select></label>
      <button type="button" aria-label="下一个线程">→</button>
    </div>
    <div class="b3m-caption">实心格内的白点表示该线程持有的元素。行列编号从 0 开始。</div>
    <div class="b3m-grids"></div>
    <div class="b3m-reg" aria-live="polite"></div>
    <div class="b3m-caption">选择一个输出格，查看这次点积的 8 对输入分别来自哪些线程。</div>
    <div class="b3m-tabs" role="group" aria-label="选择输出元素">${list(4,()=>'<button type="button"></button>')}</div>
    <div class="b3m-sum" aria-live="polite"></div>`;
  const pick = root.querySelector('select');
  const [prev,next] = root.querySelectorAll('.b3m-nav button');
  const tabs = [...root.querySelectorAll('.b3m-tabs button')];
  let out = 0;

  function matrix(name, rows, value, type, lane) {
    const mark = i => `<span class="b3m-num${i%2?' b3m-odd':''}">${i}</span>`;
    const row = r => mark(r) + list(8,c=>{
      const holder = owner(name,r,c);
      const tip = `${name}[${r},${c}] = ${value(r,c)} · T${holder}`;
      return `<span class="b3m-cell${holder===lane?' b3m-on':''}" title="${tip}"></span>`;
    });
    return `<div class="b3m-${name}">
      <div class="b3m-label">${name} <small>${rows}×8</small></div>
      <div role="img" aria-label="矩阵 ${name} 中 T${lane} 的寄存器片段" class="b3m-map">
        <span></span>${list(8,mark)}${list(rows,row)}
      </div>
      <div class="b3m-size">${type}</div></div>`;
  }

  function detail() {
    const lane = +pick.value, r = (lane >> 2) + (out >> 1)*8, c = 2*(lane%4) + out%2;
    tabs.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===out)));
    const sums = [];
    const terms = list(4,i=>{
      const k = 2*i, a = owner('A',r,k), b = owner('B',k,c);
      const first = A(r,k)*B(k,c), second = A(r,k+1)*B(k+1,c);
      sums.push(first+second);
      return `<div class="b3m-pair">
        <div class="b3m-k">k = ${k}, ${k+1}</div>
        <div class="b3m-who"><span class="b3m-A">A · T${a}</span><span class="b3m-B">B · T${b}</span></div>
        <div>${A(r,k)} × ${B(k,c)}</div>
        <div>+ ${A(r,k+1)} × ${B(k+1,c)}</div>
        <div class="b3m-sub">= ${first+second}</div>
      </div>`;
    });
    root.querySelector('.b3m-sum').innerHTML = `
      <div class="b3m-pairs">${terms}</div>
      <div class="b3m-answer"><strong>T${lane} 收到 D[${r},${c}]</strong>
      <span>${sums.join(' + ')} = <b>${D(r,c)}</b></span></div>
      <div class="b3m-caption">这里按 k 每两项分组，方便核算。硬件内部的累加顺序可以不同。</div>`;
  }

  function update() {
    const lane = +pick.value, g = lane >> 2, j = 2*(lane%4);
    root.querySelector('.b3m-grids').innerHTML = parts.map(p=>matrix(...p,lane)).join('');
    const pair = (name,r,c,vertical=false) => {
      const value = name==='A'?A:name==='B'?B:D;
      const r2 = r + Number(vertical), c2 = c + Number(!vertical);
      const coords = vertical ? `${r}–${r2},${c}` : `${r},${c}–${c2}`;
      return `<span>${name}[${coords}] = <b>${value(r,c)}, ${value(r2,c2)}</b></span>`;
    };
    root.querySelector('.b3m-reg').innerHTML = `
      <div class="b3m-A">${pair('A',g,j)}${pair('A',g+8,j)}</div>
      <div class="b3m-B">${pair('B',j,g,true)}</div>
      <div class="b3m-D">${pair('D',g,j)}${pair('D',g+8,j)}</div>`;
    tabs.forEach((el,i)=>{el.textContent=`D[${g+(i>>1)*8},${j+i%2}]`;});
    detail();
  }
  prev.onclick = ()=>{pick.value=String((+pick.value+31)%32);update();};
  next.onclick = ()=>{pick.value=String((+pick.value+1)%32);update();};
  pick.onchange = update;
  tabs.forEach((el,i)=>{el.onclick=()=>{out=i;detail();};});
  update();
};
