// Keep the selected input while reading and returning to the same exercise.
const exampleChoices=new Map();
// These small, deterministic cases share the numbers used in the exercises.
// Each view has an independently adjustable input and an explicit measurement boundary.
function mountExample(root, id, reading) {
  const cells=(items,cls='')=>'<div class="tokens '+cls+'">'+items.map(([label,tone])=>
    '<span class="'+(tone||'')+'">'+label+'</span>').join('')+'</div>';
  const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const lane=(name,items)=>'<div class="lane"><b>'+name+'</b>'+cells(items)+'</div>';
  const bars=(rows,max)=>'<div class="plot-bars">'+rows.map(([name,x,label,tone])=>
    '<div><b>'+name+'</b><span><meter min="0" max="'+max+'" value="'+x+'" class="'+(tone||'')+'"></meter></span><em>'+label+'</em></div>').join('')+'</div>';
  const line=(items)=>'<div class="pipe">'+items.map(([x,y,z])=>'<div class="'+(z||'')+'"><strong>'+x+'</strong><small>'+y+'</small></div>').join(icon('ArrowRight'))+'</div>';
  const fixed=(v,d=2)=>Number(v.toFixed(d)).toLocaleString('en-US',{maximumFractionDigits:d});
  const cases={
    'cp-0':['Evidence',['Latency only','Reproducible run'],1,i=>['A 12 ms latency claim',
      line([['12 ms','Median','cool'],[i?'B300':'?','GPU',i?'on':'warm'],[i?'128':'?','Input IDs',i?'on':'warm']]),
      i?'Check the revision and raw samples':'Missing input and hardware',
      'A number by itself cannot tell us which version got faster. Keep the input, hardware, software revision, baseline and timing scope with each run. This 12 ms value is an example.']],
    'cp-2':['Phase',['Prefill','Decode'],0,i=>['Two 128-token prompts',
      line([['2','Batch'],[i?1:128,'Positions','cool'],['4,096','Width','on']]),
      (i?'8,192':'1,048,576')+' hidden-state elements','Prefill covers both prompts in full. An ordinary decode step adds one position per active request. The earlier positions still matter through the KV cache.']],
    'cp-4':['Link rate',['25 GB/s','50 GB/s','100 GB/s'],1,i=>['Move 1 GiB between workers',
      line([['1 GiB','KV'],[25*2**i,'GB/s','cool'],[fixed(2**30/(25*2**i*1e6)),'ms','on']]),
      '1 GiB = 1,073,741,824 bytes','The payload is one binary GiB, or 1,073,741,824 bytes. At '+25*2**i+' billion bytes per second, the transfer alone takes about '+fixed(2**30/(25*2**i*1e6))+' ms.']],
    'engine-01':['Client clock',['64 ms','80 ms','104 ms'],0,i=>{
      const n=[64,80,104][i];
      return ['First visible text at 64 ms',
        line([['0','Send'],['8','Role only'],['64','Good','on'],['80','morning',i>=1?'on':''],['104','!',i===2?'on':'']]),
        'A → “'+['Good','Good morning','Good morning!'][i]+'” · '+n+' ms',
        'The first event at 8 ms contains only the speaker’s role. The first word, “Good,” arrives 56 ms later. The next two gaps are 16 and 24 ms. Check the server trace to see how much time the request spent in the queue.'];
    }],
    'engine-02':['Token budget',[6,8,10],1,i=>{
      const b=[6,8,10][i],a=b-2,c=Math.min(13-a,b-1);
      const row=(t,d,p)=>lane(t,seq(b,j=>j<d?['D','cool']:j<d+p?['P','on']:['·']));
      return ['13 prompt tokens, two active decoders',row('Step 1',2,a)+row('Step 2',1,c),
        'D = decode · P = prefill · '+(13-a-c)+' prompt tokens left',
        'Two requests each need one decode token, leaving '+a+' of the '+b+' slots for the new prompt. One request then finishes, so the scheduler can fit '+c+' more prompt tokens into step 2. A longer prefill can make the other stream wait.'];
    }],
    'engine-03':['Position (zero-based)',[3,4,9,11],2,i=>page([3,4,9,11][i],4)],
    'engine-04':['Prompt',['9 · A','8 · A','9 · B'],0,i=>{
      const n=i===1?8:9,h=[8,4,0][i];
      return [h+' tokens reused',lane('Cached A',seq(8,j=>[j,'cool']))+lane('Request',seq(n,j=>[j,j<h?'on':'warm'])),
        '4 slots per block · '+(n-h)+' to compute',
        ['The ninth token needs a fresh forward pass. Both earlier blocks fit before it, so the engine can reuse all eight cached positions.','The eighth token still needs a forward pass. Only seven positions precede it, so just one complete four-token block qualifies.','The tokens match, but the cache salts differ. Group B can’t reuse group A’s blocks.'][i]];
    }],
    'engine-05':['Token 1 in A',['Allowed','Masked'],0,i=>['One batch, two next tokens',
      lane('Rows',[['A0'],['A1'],['A2','on'],['B3'],['B4','cool']])+
      lane('A logits',[['1'],[i?'×':'5',i?'':'on'],['3',i?'on':'']])+lane('B logits',[['4','cool'],['0'],['2']]),
      'Greedy IDs · A = '+(i?2:1)+' · B = 0','Only the last row of each prompt supplies the next-token scores. Masking A’s winner changes its choice without shifting B’s row.']],
    'engine-06':['Captured sizes',['4, 8, 16','4, 8, 12, 16'],0,i=>['Padding costs '+(i?7:11)+' slots',
      lane('Batch',[3,5,8,9,17].map(n=>[n]))+lane('Replay',[4,8,8,i?12:16,'Eager'].map((n,j)=>[n,j===4?'warm':j===3?'on':'cool'])),
      '9 tokens → '+(i?12:16)+' replay slots','A nine-token batch needs '+(i?'three':'seven')+' padding slots to fit the next captured graph. The 17-token batch exceeds the largest graph, so it runs eagerly. Measure replay time before attributing a speedup to less padding.']],
    'engine-07':['TP × PP',['2 × 1','4 × 1','2 × 2','4 × 2'],1,i=>{
      const k=[2,4,4,8][i],mem=96/k;
      return ['96 GiB split over '+k+' GPUs',cells(seq(8,j=>['G'+j,mem>32?'warm':j<k?'on':'cool'])),
        mem+' GiB per GPU · '+(mem>32?'over budget':8/k+' replicas'),
        'Each GPU has 32 GiB left for weights. Two layouts can use the same memory and send different amounts of data. Tensor parallel workers exchange partial results. Pipeline stages pass activations.'];
    }],
    'engine-08':['Target',['ABXD','ABCD','XBCD'],0,i=>{
      const n=[2,3,0][i],target=['ABXD','ABCD','XBCD'][i];
      return ['First disagreement ends the draft',lane('Draft',seq(3,j=>['ABC'[j],j<n?'on':j===n?'warm':'']))+
        lane('Output',seq(4,j=>[j<=n?target[j]:'·',j<n?'on':j===n?'cool':''])),n+' accepted · '+target.slice(0,n+1)+' emitted',
        'The greedy verifier contributes one correction or a bonus after the accepted prefix. Later draft tokens depend on rejected history.'];
    }],
    'engine-09':['TTFT cap',['80 ms','100 ms','110 ms'],1,i=>{
      const cap=[80,100,110][i],ok=[80<=cap,110<=cap,false];
      return ['Which streams pass both limits?',bars([[80,20],[110,10],[90,30]].map(([a,b],j)=>['ABC'[j],a,a+' / '+b+' ms',ok[j]?'on':'warm']),120),
        'TTFT / TPOT · '+ok.filter(Boolean).length/2+' good requests/s','The window lasts two seconds. C always misses the 20 ms mean gap limit. A passes with an average of 20 ms even though one gap lasts 35 ms.'];
    }],
    'engine-10':['Last two waits',['10 ms','90 ms','15 ms'],1,i=>{
      const v=[10,90,15][i]+40;
      return ['Only two of 100 requests change',bars([['Median',50,'50 ms'],['p99',v,v+' ms',v>60?'warm':'on']],130),
        'Rank 99 · '+(v>60?'above':'within')+' the 60 ms limit','All 100 requests need 40 ms of work. Two wait longer in the regression. The median stays at 50 ms. Sorting by wait time puts both slow requests at the end, so the 99th captures the delay.'];
    }],
    'ray-01':['Pending cap',[2,4,6],0,i=>{
      const n=2+i*2;return ['Twelve submissions',cells(seq(12,j=>[j+1,j<n?'on':''])),(12-n)+' waits · '+n+' pending at drain',
        'The producer waits for one completion whenever the pending set fills. This bounds work in flight. A count of waits is not a latency measurement.'];
    }],
    'ray-02':['Last write',['Retry B1','New C1','Conflict'],0,i=>['Which writes are safe to replay?',
      lane('Writes',[['A1'],['B1'],['B2'],[['B1','C1','B1'][i],i===2?'warm':'cool']]),
      ['3 distinct rows','4 distinct rows','Same key, different value'][i],
      'Retrying a lost partition can repeat a write. A stable row ID and an atomic sink keep identical retries from doubling the data. Reject contradictory payloads.']],
    'ray-03':['Free GPUs',['6 + 2','4 + 4','4 + 3 + 1'],0,i=>['Two nodes need four slots each',
      [[6,2],[4,4],[4,3,1]][i].map((n,j)=>lane('Node '+(j+1),seq(n,k=>[k,n>=4&&k<4?'on':'warm']))).join(''),
      i===1?'Both bundles fit':'Eight GPUs, no legal placement',['The first bundle uses four of the six GPUs on host A. That leaves two free on each host. The second bundle needs all four on the same host.','With four GPUs free on each host, both bundles fit. Ray can now start the two stages of one replica.','Only the first host has four slots. The three slots on the second host and one on the third can’t form another local bundle.'][i]]],
    'ray-04':['Request',['x','y','z'],0,i=>['Same API, different work',
      lane('Engine A',[[[128,64,32][i],'cool'],['stop'],[[80,45,40][i]+' ms']])+
      lane('Engine B',[[[128,66,32][i],i===1?'warm':'cool'],[i===2?'length':'stop',i===2?'warm':''],[[90,44,40][i]+' ms']]),
      ['B is 10 ms slower','Prompt lengths differ','Finish reasons differ'][i],'Compare token count and termination before latency. Even equal counts do not prove the two servers received identical token IDs.']],
    'ray-05':['Warm queue',['50 ms','72 ms','100 ms'],0,i=>{
      const w=[50,72,100][i]+10.24;return ['Warm cache or empty queue?',bars([['Warm',w,fixed(w)+' ms',w<81.92?'on':'warm'],['Cold',81.92,'81.92 ms','cool']],115),
      'Break-even wait · 71.68 ms','Reusing 3,584 tokens saves 3,584 × 0.02 = 71.68 ms of prefill. With a '+[50,72,100][i]+' ms wait, the '+(w<81.92?'warm':'cold')+' replica wins by '+fixed(Math.abs(w-81.92))+' ms. This example counts only queue time and prefill.'];
    }],
    'ray-06':['Startup',['10 s','20 s','30 s'],2,i=>{
      const s=10*(i+1);return ['The queue grows before scale-out',line([['0','Start'],[4*s,'At '+s+' s','warm'],['0','At '+2*s+' s','on']]),
      'Peak · '+4*s+' requests','Twelve requests arrive each second. One replica serves eight. After startup the second raises capacity to sixteen, so the queue drains as quickly as it grew.'];
    }],
    'ray-07':['Restore step',[80,90,100],2,i=>{
      const n=80+10*i;return ['The trainer stopped at step 107',lane('Samples',[99,100,101,100,107].map(s=>[s,s===n?'on':''])),
      (107-n)+' updates to replay · '+(n===100?2:0)+' matching rollouts','Only samples produced by the restored policy qualify under this exercise’s strict version rule. A different training algorithm might accept older samples.'];
    }],
    'advanced-01':['Flags',['Legacy','Split'],1,i=>['Keep graph controls explicit',line(i?[['Off','Prefill','on'],['Off','Decode','on'],['30000','Port']]:[['Off','Graph','warm'],['30000','Port']]),
      i?'Two phase flags, one unchanged port':'One retired flag','The old switch controlled both phases. Preserving intent requires both replacements. Check unrelated options separately.']],
    'advanced-02':['Concurrency',[8,64],0,i=>{
      const a=[226.85,369.51][i],b=[116.47,236.06][i];
      return ['Mean time to first token',bars([['Before',a,a+' ms','cool'],['After',b,b+' ms','on']],400),
      fixed(a-b)+' ms saved · '+fixed(100*(a-b)/a)+'%','After a CPU tokenizer change, the contributor reported a drop from '+a+' to '+b+' ms at '+[8,64][i]+' concurrent requests on four B300s running DeepSeek-V4.1-Flash. One warm run per setting leaves the variation between runs unknown.'];
    }],
    'advanced-03':['Storage',['BF16','FP8'],0,i=>['One head, two KV pools',
      bars([['Full',160/(1+i),160/(1+i)+' MiB'],['Local',25/(1+i),25/(1+i)+' MiB','cool']],160),
      185/(1+i)+' MiB per KV head','Ten full layers retain 8,192 positions at width 512. Fifty local layers retain 512 at width 256. Count both K and V before adding the two pools.']],
    'advanced-04':['Draft length',[0,2,6],2,i=>{
      const n=4094+[0,2,6][i];return ['Does the draft fit on page 256?',lane('Page 256',seq(4,j=>[4093+j,j<2?'cool':i?'on':'']))+
        lane('Page 257',seq(4,j=>[4097+j,i===2?'on':''])),n+' tokens · '+Math.ceil(n/16)+' pages',
        'The request already occupies 4,094 positions. Each page holds 16. '+['Two slots remain on page 256.','Both draft tokens fit in the last two slots on page 256.','Two draft tokens fit on page 256. The other four require page 257.'][i]+' The request’s block table needs room for every page, even if the global pool has space.'];
    }]
  };
  function page(pos,size){
    const block=Math.floor(pos/size),off=pos%size,phys=[7,2,9][block];
    return ['Logical tokens, physical slots',lane('Logical',seq(3,j=>[j,j===block?'on':'']))+lane('Physical',[7,2,9].map((v,j)=>[v,j===block?'cool':''])),
      'Slot '+(phys*size+off)+' = '+phys+' × '+size+' + '+off,'Position '+pos+' selects logical page '+block+'. Only the block number changes through the table. The offset stays '+off+'.'];
  }
  const notes={
    serve:['Concurrency',[1,4,16],1,i=>['Is a faster first token enough?',line([['80','Requests'],[[1,4,16][i],'In flight','cool'],['≥ 3','Repeats','on']]),
      'Record TTFT, gaps and tokens/s','Hold the model revision and lengths fixed. A higher concurrency limit can improve throughput but lengthen the wait for an individual response. Measure both.']],
    warp:['Threads',[32,48,64],1,i=>{
      const n=32+16*i;return ['Which lanes vote true?',seq(Math.ceil(n/32),w=>lane('Warp '+w,seq(16,j=>[j+16*w<n/2?'●':'·',j+16*w<n/2?'on':'']))).join(''),
        'Even lanes only · '+n/2+' true votes',['All 32 threads fit in one warp. Only lanes 0, 2, …, 30 vote true, so the row shows 16 marks.','With 48 threads, the first warp is full and the second has 16 active lanes. Only even lanes vote true: 16 in the first warp and 8 in the second.','All 64 threads fit in two full warps. Each contributes 16 true votes. The masks tell us which lanes voted, not whether the warps ran at the same time.'][i]];
    }],
    hbm:['Stride',[1,2,4,8],0,i=>{
      const s=2**i,n=4*s;
      return ['One warp reads 32 floats',cells(seq(32,j=>['',j<n?'on':'']),'sectors'),
        n+' sectors · '+n*32+' B requested · '+100/s+'% useful','Each thread needs one 4-byte float. At stride '+s+', '+(s===8?'each thread touches a different sector':8/s+' threads share each 32-byte sector')+'. The warp uses 128 bytes out of '+n*32+' requested. A cache hit can satisfy the load before it reaches HBM.'];
    }],
    tensor:['Square side',[512,1024,2048],2,i=>{
      const n=512*2**i;return ['One reduction for every output',line([['A',n+' rows'],['B',n+' cols'],['C',n+'² sums','on']]),
        fixed(2*n**3/1e9,3)+' GFLOP · '+fixed(n*n/1e6)+' million outputs','A matrix product reduces '+n+' pairs per output. Count two operations per multiply-add. Elementwise multiplication would use just one operation per output.'];
    }],
    flash:['Sequence',[1024,2048,4096],1,i=>{
      const n=1024*2**i,m=n*n*8*2/2**20;
      return ['What would the scores alone cost?',bars([['Full',m,m+' MiB','warm'],['128 rows',m*128/n,m*128/n+' MiB','on']],m),
        '8 heads · FP16 · one example','A block of rows bounds live score storage. Online softmax carries normalization across key tiles. The lower bar is an illustrative slab, not an allocator reading.'];
    }],
    profile:['Rows M',[1,16,128],0,i=>{
      const n=8192,m=[1,16,128][i],bytes=2*(n*n+2*m*n);
      return ['How often is a weight reused?',bars([['Weights',128,'128 MiB'],['X + Y',4*m*n/2**20,fixed(4*m*n/2**20,3)+' MiB','cool']],128),
        fixed(2*m*n*n/bytes)+' FLOP/B · ideal traffic','Reading each weight once lets more rows share it. This ratio predicts a roofline ceiling. Only DRAM counters reveal how many bytes reached memory.'];
    }],
    kv:['KV heads',[8,16,32],0,i=>['Cache for one request',line([['32','Layers'],[128*2**i,'KiB/token','cool'],[2**i,'GiB','on']]),
      '8,192 tokens · BF16 · width 128','Each layer retains a key and a value for every position. Count KV heads, not query heads. Page rounding and replicated storage are separate costs.']],
    paged:['Token index',[15,16,32],1,i=>page([15,16,32][i],16)],
    radix:['Second prompt',['Warm','Branch','Cold'],1,i=>{
      const k=[7,4,0][i];return ['Two paths through a radix tree',lane('Stored',seq(8,j=>['ABCDEFGH'[j],j<k?'on':'']))+
        lane('New',seq(8,j=>[['ABCDEFGX','ABCDWXYZ','ZBCDWXYZ'][i][j],j<k?'on':'warm'])),
        k+' shared IDs · '+(8-k)+' suffix positions',['Only the last token differs. A through G have the same history, so up to seven positions can be reused.','Both prompts start with ABCD. The next token changes from E to W. The model now sees a different history, so it must process WXYZ.','Z replaces A at the first position. Even B now follows a different token. Matching the later letters does not restore their cached keys and values.'][i]+' Page boundaries, eviction or a different cache key can reduce reuse further.'];
    }],
    batch:['Admission',['Fixed','Continuous'],1,i=>['Two slots, three waiting requests',
      lane('Slot 1',(i?'ACC...':'A...CC').split('').map(ch=>[ch,ch==='.'?'':ch==='A'?'cool':'on']))+
      lane('Slot 2','BBBB..'.split('').map(ch=>[ch,ch==='.'?'':'warm'])),
      (i?4:6)+' decode steps · no prefill cost','A needs one step, B four, C two. '+(i?'C takes the slot after A leaves.':'C has to wait until B finishes.')+' A real engine also budgets prefill and cache space.']],
    pd:['Link rate',[25,50,100],1,i=>['Move 1 GiB between workers',line([['P','Prefill'],[25*2**i,'GiB/s','cool'],['D','Decode']]),
      40/2**i+' ms · transfer alone','This is bytes divided by sustained link rate. Startup adds time. Independent work can hide some of that delay. A shorter visible stall does not prove a faster link.']],
    tier:['Cold prefill',['20 ms','60 ms'],1,i=>['Restore 512 MiB or recompute?',bars([['Restore',35.25,'35.25 ms'],['Prefill',20+40*i,20+40*i+' ms','cool']],60),
      i?'Restore saves 24.75 ms':'Recompute saves 15.25 ms','At 16 GiB/s the payload takes 31.25 ms. Adding a fixed 4 ms changes the break-even point. This assumes no overlap.']],
    speculate:['Acceptance',['20%','50%','80%'],2,i=>{
      const a=[.2,.5,.8][i],n=1+a+a*a+a**3;
      return ['Three proposals and one verifier',bars([['Draft path',25/n,fixed(25/n)+' ms'],['Direct',12,'12 ms','cool']],25),
        fixed(n,3)+' expected tokens per round','Each proposal needs all preceding proposals to pass. With constant conditional acceptance, expected output is 1 + a + a² + a³. A 25 ms round can lose to direct decoding.'];
    }]
  };
  const key=({'cp-1':'serve','cp-3':'batch','cp-5':'profile'})[id]||id;
  const [label,choices,start,draw]=cases[key]||notes[key];
  root.innerHTML='<div class="example-key">'+(key==='advanced-02'?'Reported measurement':'Worked example')+'</div><strong class="ex-title"></strong><div class="ex-chart"></div><output></output><div class="ex-knob" role="group" aria-label="'+label+'"><b>'+label+'</b>'+choices.map(c=>'<button type="button">'+c+'</button>').join('')+'</div>';
  function paint(i){
    exampleChoices.set(id,i);
    const [title,chart,result,note]=draw(i);
    root.querySelector('.ex-title').textContent=title;
    root.querySelector('.ex-chart').innerHTML=chart;
    root.querySelector('output').textContent=result;
    reading.textContent=note;
    root.querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  }
  const buttons=[...root.querySelectorAll('button')];
  buttons.forEach((b,j)=>{
    b.onclick=()=>paint(j);
    b.onkeydown=e=>walkButtons(e,buttons,j);
  });
  paint(exampleChoices.get(id)??start);
}
