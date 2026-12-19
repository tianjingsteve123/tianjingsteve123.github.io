import {box, line, txt, dot, arrow, path} from './ink.js?v=09be6f72c224';

// Each scenario follows the inputs in its Ray lab. Colors reinforce the labels.
const repeat = (n, fn) => Array.from({length:n}, (_, k) => fn(k)).join('');
const key = (x,y,color,label) => dot(x,y,4,color) + txt(x+10,y,label,'muted',13,'start');
function tile(x,y,w,h,label,tint) {
  return box(x,y,w,h,tint || 'panel',tint || 'edge',4)
    + txt(x+w/2,y+h/2,label,tint?'ink':'white',14);
}

export default {
  'ray-01': {
    title: 'Twelve batches, one producer',
    states: [
      {label:'Cap of 2', caption:'The driver submits two batches right away. Each of the next ten waits for one completion. The driver then collects the last two references.'},
      {label:'Cap of 4', caption:'The driver submits four batches right away. Each of the next eight waits for one completion. The driver then collects the last four references.'}
    ],
    draw(i) {
      const cap = [2,4][i], waits = 12-cap;
      return txt(10,17,'Submissions','muted',14,'start') + txt(310,17,'12 batches','white',14,'end')
        + repeat(12,k=>tile(10+25*k,37,22,33,String(k+1),k<cap?'blue':'gold'))
        + key(15,88,'blue','Free slot') + key(133,88,'gold','Wait before submit')
        + line(10,106,310,106,'edge',1)
        + txt(10,134,waits+' waits','gold',18,'start')
        + arrow(101,134,128,134)
        + txt(144,134,'Drain '+cap,'mint',15,'start')
        + repeat(cap,k=>box(290-k*20,121,15,26,'mint','none',3));
    }
  },
  'ray-02': {
    title: 'One key, one output row',
    states: [
      {label:'First writes', caption:'The first three writes use different keys, A1, B1 and B2. Each creates one row.'},
      {label:'Replay B1', caption:'The fourth write repeats B1 with value 2. The value matches the existing row, so the output still has three rows.'},
      {label:'Conflict', caption:'The fourth write gives B1 a value of 9. The check rejects it because B1 already holds 2. A blind overwrite would hide the conflict.'}
    ],
    draw(i) {
      const tint = i===2?'gold':'mint';
      let s = txt(12,14,'Write attempts','muted',13,'start') + txt(308,14,'Keyed output','muted',13,'end');
      for(const [k,id] of ['A1','B1','B2'].entries()) {
        const y=30+k*34, label=id+'  ·  '+(k+1);
        s+=tile(12,y,89,25,label) + arrow(107,y+12,212,y+12)
          + tile(219,y,89,25,label,k===1 && i?'mint':'blue');
      }
      return s + (i ? tile(12,132,89,25,i===2?'B1  ·  9':'B1  ·  2',tint)
        + path('M107 144 H162 V85',tint,2) + arrow(162,85,212,85,tint)
        + txt(308,145,i===2?'Rejected':'Same value',tint,14,'end')
        : txt(160,146,'3 attempts  ·  3 rows','blue',15));
    }
  },
  'ray-03': {
    title: 'Two bundles of four GPUs',
    states: [
      {label:'6 + 2', caption:'Node A has six free GPUs and node B has two. After the first stage takes four GPUs on A, the second stage cannot split its bundle across the two nodes.'},
      {label:'4 + 4', caption:'Each node fits one four-GPU bundle. The replica can start with its two pipeline stages on separate nodes.'},
      {label:'4 + 3 + 1', caption:'Node A fits the first stage. Neither B nor C has room for the second, even though they have four free GPUs between them.'}
    ],
    draw(i) {
      const nodes=[[6,2],[4,4],[4,3,1]][i], ready=nodes.filter(n=>n>=4).length;
      return txt(10,15,'8 free GPUs','muted',14,'start')
        + txt(310,15,ready+' of 2 bundles fit',ready===2?'mint':'gold',14,'end')
        + nodes.map((n,j)=>{
          const y=nodes.length===3?35+40*j:45+57*j;
          return txt(10,y+14,'Node '+'ABC'[j],'white',14,'start')
            + box(78,y,230,28,'panel','edge',5)
            + repeat(n,k=>box(84+37*k,y+5,32,18,n>=4&&k<4?'mint':'blue','none',2))
            + (n>=4?box(80,y+1,151,26,'none','mint',4):'');
        }).join('');
    }
  },
  'ray-04': {
    title: 'Which timings can we compare?',
    states: [
      {label:'Request x', caption:'Both mock servers count 128 prompt tokens and stop normally. Server B takes 10 ms longer. Equal counts alone cannot tell us whether the tokens match.'},
      {label:'Request y', caption:'The same request produced 64 input tokens on A and 66 on B. Check the template and tokenizer before comparing latency.'},
      {label:'Request z', caption:'Both servers count 32 prompt tokens. Server A stops normally and B hits a length limit. Check output lengths and generation limits before comparing times.'}
    ],
    draw(i) {
      const rows=[[[128,'stop',80],[128,'stop',90]],[[64,'stop',45],[66,'stop',44]],[[32,'stop',40],[32,'length',30]]][i];
      let s = txt(11,17,'Mock','muted',13,'start')
        + ['Tokens','Finish','Time'].map((v,j)=>txt(92+87*j,17,v,'muted',13)).join('');
      rows.forEach((row,r)=>{
        const y=34+43*r;
        s+=txt(24,y+16,r?'B':'A','white',16);
        row.forEach((v,c)=>{
          const mismatch = rows[0][c]!==rows[1][c];
          const tint=c===2?(i?null:'mint'):mismatch?'gold':'blue';
          s+=tile(53+87*c,y,78,32,c===2?v+' ms':String(v),tint);
        });
      });
      return s + line(10,121,310,121,'edge',1)
        + txt(160,144,['B takes 10 ms longer','Prompt lengths differ','Finish reasons differ'][i],i?'gold':'mint',16);
    }
  },
  'ray-05': {
    title: 'When does a warm cache pay off?',
    states: [
      {label:'50 ms queue', caption:'The warm replica reuses 3,584 of 4,096 tokens. With a 50 ms wait and 10.24 ms of prefill for the last 512, it beats the idle replica by 21.68 ms.'},
      {label:'Break-even', caption:'Reusing 3,584 tokens saves 3,584 × 0.02 ms, or 71.68 ms. With a wait that long, both replicas finish prefill at 81.92 ms.'},
      {label:'100 ms queue', caption:'The warm replica waits 100 ms and spends 10.24 ms on prefill. The idle replica processes all 4,096 tokens in 81.92 ms, saving 28.32 ms in this model.'}
    ],
    draw(i) {
      const queue=[50,71.68,100][i], scale=2.62;
      let s=key(15,15,'gold','Queue') + key(105,15,'mint','Prefill')
        + txt(310,15,'Model time','muted',13,'end');
      for(const [label,wait,work,y] of [['Warm',queue,10.24,56],['Cold',0,81.92,121]]){
        s+=txt(12,y-15,label,'white',15,'start') + txt(308,y-15,(wait+work).toFixed(2)+' ms','white',15,'end')
          + box(12,y,296,20,'panel','edge',3)
          + (wait? box(12,y,wait*scale,20,'gold','none',1):'')
          + box(12+wait*scale,y,work*scale,20,'mint','none',1);
      }
      const x=12+81.92*scale;
      return s+line(x,51,x,149,'white',1.3,true);
    }
  },
  'ray-06': {
    title: 'How long does the backlog last?',
    states: [
      {label:'30 s startup', caption:'Each second, 12 requests arrive and one replica serves 8. At 30 seconds, a second replica doubles capacity and clears the backlog of 120 in another 30 seconds.'},
      {label:'10 s startup', caption:'The second replica starts at 10 seconds, with 40 requests waiting. Both replicas serve 16 per second as 12 arrive. The queue clears at 20 seconds.'}
    ],
    draw(i) {
      const start=i?10:30, x=t=>42+t*4.4, y=n=>135-n*0.75;
      let s=txt(11,13,'Queued requests','muted',13,'start') + txt(309,13,'Time (s)','muted',13,'end');
      for(const n of [0,40,80,120]){
        s+=txt(32,y(n),String(n),'muted',13,'end') + line(x(0),y(n),x(60),y(n),'edge',1,n!==0);
      }
      for(let t=0;t<=60;t+=10) s+=txt(x(t),153,String(t),'muted',13);
      const peak=x(start), top=y(start*4);
      return s + path('M42 135 L'+peak+' '+top+' L'+x(2*start)+' 135 H306','mint',3)
        + line(peak,top,peak,135,'gold',1.5,true) + dot(peak,top,4,'gold')
        + txt(peak,top-14,'Ready','gold',13)
        + dot(x(2*start),135,4,'mint');
    }
  },
  'ray-07': {
    title: 'Restart from the last checkpoint',
    states: [
      {label:'Failure', caption:'The worker fails at step 107. Only steps 80, 90 and 100 have durable checkpoints. The newest usable state is seven updates behind.'},
      {label:'Restore', caption:'Restore the weights, optimizer, scheduler and data position together at step 100. Replay updates 101 through 107.'},
      {label:'Filter samples', caption:'Only two of the five rollouts used the policy saved at step 100. Before replay, this exercise accepts only those exact matches.'}
    ],
    draw(i) {
      const saved=[80,90,100], samples=[99,100,101,100,107], x=t=>24+10*(t-80);
      let s=txt(10,14,'Training step','muted',13,'start')
        + txt(309,14,i?'Restored at 100':'Failed at 107',i?'mint':'gold',14,'end')
        + line(24,48,224,48,'blue',2) + line(224,48,294,48,'gold',2,true);
      for(const step of [...saved,107]) {
        const tint=step===107?'gold':step===100&&i?'mint':'blue';
        s+=dot(x(step),48,5,tint) + txt(x(step),68,String(step),tint,14);
      }
      if(!i)return s + key(15,108,'blue','Saved checkpoint') + key(15,138,'gold','7 updates since last save');
      if(i===1)return s + txt(10,97,'Updates to replay','muted',13,'start')
        + repeat(7,k=>tile(10+k*43,115,39,30,String(101+k),'gold'));
      return s + txt(10,97,'Rollout policy','muted',13,'start') + txt(309,97,'2 matches','mint',14,'end')
        + samples.map((v,k)=>tile(10+k*61,115,55,30,String(v),v===100?'mint':null)).join('');
    }
  }
};
