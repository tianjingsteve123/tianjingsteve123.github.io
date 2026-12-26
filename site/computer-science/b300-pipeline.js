// Logical stages only. Each tile contains one pair of input slices with K = 16.
window.drawB300Pipeline = function drawB300Pipeline(root) {
  const stages = [
    'TMA 将第 0 块写入缓冲 A。首批数据就绪后，MMA 才能读取。',
    'MMA 从 A 读第 0 块，TMA 同时把第 1 块写入 B。两者用不同的缓冲区。',
    '确认 MMA 已经用完 A，TMA 才能用第 2 块覆盖它。这时 MMA 从 B 读第 1 块。',
    'MMA 从 A 读第 2 块。B 释放后，TMA 将最后一块写入 B。',
    'MMA 从 B 读第 3 块。四次乘加的结果累积在 TMEM 中。',
    '等待最后一次乘加完成。线程从 TMEM 取回结果，再经寄存器写到全局内存。'
  ];
  const lanes = [
    ['TMA','块 0','块 1','块 2','块 3','—','—'],
    ['MMA','—','块 0','块 1','块 2','块 3','—'],
    ['TMEM','初值','+ 0','+ 1','+ 2','+ 3','取回']
  ];
  let phase = 1;
  root.classList.add('b3-pipe');
  root.innerHTML = `
    <div class="b3p-axis">先后顺序 → <span>等宽格只表示阶段</span></div>
    <div class="b3p-plot" role="img" aria-label="TMA 依次搬入第 0 到第 3 块，MMA 晚一个阶段读取各块，计算结果都累加到 TMEM。">
      <div class="b3p-names">${lanes.map(row=>`<b>${row[0]}</b>`).join('')}</div>
      ${stages.map((_,i)=>`<div class="b3p-col"><b>T${i}</b>${lanes.map((row,l)=>
        `<span class="b3p-${row[i+1]==='—'?'empty':l}">${row[i+1]}</span>`).join('')}</div>`).join('')}
    </div>
    <div class="b3p-key">TMEM 行的「+ n」表示累加第 n 块的矩阵乘积。</div>
    <div class="b3p-buffers"></div>
    <div class="bar">
      <button type="button">上一步</button>
      <button type="button" class="advance">下一步</button>
      <span class="pos"></span>
    </div>
    <div class="msg" aria-live="polite"></div>`;
  const cols = root.querySelectorAll('.b3p-col');
  const [prev,next] = root.querySelectorAll('button');
  function buffer(name,parity){
    const write = phase<4 && phase%2===parity;
    const read = phase>0 && phase<=4 && (phase-1)%2===parity;
    const tile = write?phase:phase-1;
    const op = write?'TMA 写':read?'MMA 读':'空闲';
    const arrow = write?'M2 10H27m-6 -6 6 6-6 6':'M27 10H2m6 -6-6 6 6 6';
    return `<div class="b3p-buffer b3p-${write?0:read?1:'empty'}">
      <b>缓冲 ${name}</b>
      <svg viewBox="0 0 106 20" width="106" height="20" aria-hidden="true">
        ${read||write?`<path d="${arrow}" fill="none" stroke="currentColor" stroke-width="1.8"/>`:''}
        ${Array.from({length:5},(_,i)=>`<rect x="${34+i*14}" y="2" width="12" height="16" rx="1.3" fill="currentColor" opacity="${write||read?1:0.2}"/>`).join('')}
      </svg>
      <span>${op}${write||read?'块 '+tile:''}</span>
    </div>`;
  }
  function show(){
    cols.forEach((col,i)=>col.classList.toggle('b3p-here',i===phase));
    root.querySelector('.b3p-buffers').innerHTML=buffer('A',0)+buffer('B',1);
    root.querySelector('.msg').textContent=stages[phase];
    root.querySelector('.pos').textContent='T'+phase+' / T5';
    prev.disabled=phase===0;
    next.textContent=phase===5?'从头看':'下一步';
  }
  prev.onclick=()=>{phase=Math.max(0,phase-1);show();};
  next.onclick=()=>{phase=(phase+1)%stages.length;show();};
  show();
};
