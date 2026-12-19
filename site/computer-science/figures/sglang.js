import {box, line, txt, dot, arrow, path} from './ink.js?v=09be6f72c224';

// Numbers come from the episode checks, linked Systems notes and SGLang 1.0 labs.
const repeat = (n, render) => Array.from({length:n}, (_, k) => render(k)).join('');
const chip = (x, y, w, label, color) =>
  box(x,y,w,28,color || 'panel',color || 'edge') +
  txt(x+w/2,y+14,label,color ? 'ink' : 'white',13);
const key = (x,y,color,label) =>
  dot(x,y,4,color) + txt(x+10,y,label,'muted',13,'start');

export default {
  'episode-0': {
    title: 'Can we compare the two runs?',
    states: [
      {label:'Unknown load', caption:'The baseline ran 16 requests at once. The second log lists the same GPU and software build but omits the load. We need that count to compare the runs.'},
      {label:'Matched runs', caption:'Both runs used the same GPU and software build with 16 concurrent requests. Link the logs and identify the one setting that changed before reporting a gain.'}
    ],
    draw(i) {
      const load = i ? 'mint' : 'gold';
      return txt(10,17,'Run log','muted',13,'start') +
        txt(160,17,'Baseline','blue') + txt(261,17,'Candidate','mint') +
        line(9,32,311,32,'edge',1) +
        ['Hardware','Revision','Load'].map((label,k) => {
          const y=41+k*34;
          return txt(10,y+14,label,'white',13,'start') +
            chip(116,y,88,['GPU A','Build A','16 active'][k],'blue') +
            chip(217,y,88,['GPU A','Build A',i?'16 active':'Unknown'][k],k===2?load:'mint');
        }).join('') + txt(160,155,i?'3 of 3 controls match':'1 control missing',load,14);
    }
  },
  'episode-1': {
    title: 'From localhost to the first benchmark',
    states: [
      {label:'Start',caption:'Start SGLang on port 30000 at 127.0.0.1 and wait for the model to load. Only clients on this machine can reach that loopback address.'},
      {label:'Probe',caption:'Check that /v1/models lists Qwen/Qwen3-0.6B. Then send a single prompt and confirm that the server returns text.'},
      {label:'Benchmark',caption:'After warm-up, send 80 prompts with up to 16 requests in flight. Count successful requests and report throughput and time to first token for the same run.'}
    ],
    draw(i) {
      const head=['127.0.0.1 · port 30000','GET /v1/models','80 prompts · concurrency 16'][i];
      return txt(160,19,head,'muted',14) +
        chip(10,49,85,'Client',i?'blue':null) +
        arrow(97,57,208,57,i?'blue':'edge') +
        arrow(208,70,97,70,i?'mint':'edge') +
        chip(211,49,99,'SGLang','mint') +
        (i===2 ?
          repeat(16,k=>box(18+k*18,103,13,22,'blue','none',2)) +
          txt(160,146,'256 input tokens · 32 output tokens','white',13)
          : box(36,99,248,46,'panel','edge') +
          txt(160,122,i?'Qwen/Qwen3-0.6B':'Load the model weights',i?'mint':'white',16));
    }
  },
  'episode-2': {
    title: 'Two prompts and one decode step',
    states: [
      {label:'Prefill',caption:'Two 128-token prompts give 256 positions, each with 4,096 hidden values. Without padding or chunking, the hidden states have shape [2, 128, 4096].'},
      {label:'Decode',caption:'Each prompt adds one green position in this decode step, giving shape [2, 1, 4096]. Each request can still attend to its 128 cached positions in gray.'},
      {label:'Warp layout',caption:'A 48-thread block fills one 32-lane warp and uses 16 lanes in the next. The number of prompts plays no role in this count.'}
    ],
    draw(i) {
      if (i===2) {
        return txt(160,18,'48 threads per block','white',16) +
          repeat(2,r=>txt(12,58+45*r,'Warp '+r,'muted',13,'start') +
            repeat(32,k=>box(75+7.3*k,45+45*r,5.6,26,!r||k<16?'mint':'edge','none',1))) +
          key(49,146,'mint','Active lane') + key(184,146,'edge','Unused lane');
      }
      return txt(160,17,'Hidden width · 4,096','muted',14) +
        repeat(2,r=>txt(84+152*r,42,'Prompt '+(r?'B':'A'),'white',13) +
          repeat(128,k=>box(21+r*152+k%16*8,59+Math.floor(k/16)*8,6,6,i?'edge':'blue','none',1)) +
          (i?box(151+r*152,59,8,8,'mint','none',1):'')) +
        txt(160,147,i?'[2, 1, 4096]':'[2, 128, 4096]',i?'mint':'blue',17);
    }
  },
  'episode-3': {
    title: 'Follow a shared prefix through the tree',
    states: [
      {label:'First request',caption:'The first prompt repeats a sentence 90 times and ends with “Explain A.” The blue path shows the tokens SGLang computes and caches.'},
      {label:'New ending',caption:'The prompt keeps all 90 repetitions and ends with “Explain B.” The prefix may include “Explain” too. Check how many full pages the cache can reuse.'},
      {label:'New start',caption:'Adding “Different.” at the beginning breaks the shared path. Some initial template tokens may still match.'}
    ],
    draw(i) {
      return key(18,16,'mint','Reuse') + key(125,16,'blue','Compute') +
        dot(19,98,6,'white') +
        path('M19 92 V67 H42',i===2?'edge':i?'mint':'blue',2) +
        chip(42,53,136,'Sentence × 90',i===2?null:i?'mint':'blue') +
        path('M178 67 H194 V44 H213',i?'edge':'blue',2) +
        path('M194 67 V90 H213',i===1?'blue':'edge',2) +
        chip(213,30,98,'Explain A.',i?null:'blue') +
        chip(213,76,98,'Explain B.',i===1?'blue':null) +
        path('M19 104 V136 H42',i===2?'blue':'edge',2) +
        chip(42,122,269,'Different. + sentence × 90 + Explain B.',i===2?'blue':null);
    }
  },
  'episode-4': {
    title: 'How long does a 1 GiB handoff take?',
    states: [
      {label:'50 GB/s',caption:'Moving 1 GiB of KV data means sending 1,073,741,824 bytes. At 50 billion bytes per second, the transfer alone takes about 21.47 ms.'},
      {label:'25 GiB/s',caption:'Sending 1 GiB of KV data at 25 GiB/s takes 40 ms before overhead. The payload and bandwidth both use binary units.'},
      {label:'100 GiB/s',caption:'At 100 GiB/s, moving 1 GiB of KV data takes 10 ms under ideal conditions. Add queueing and setup time before comparing with local recomputation.'}
    ],
    draw(i) {
      const ms=[1000*2**30/50e9,40,10][i];
      return chip(10,12,76,'Prefill','blue') + chip(234,12,76,'Decode','mint') +
        arrow(90,26,230,26) + txt(160,49,'1 GiB of KV data','muted',13) +
        txt(160,78,Number(ms.toFixed(2))+' ms','white',21) +
        box(18,102,284,16,'panel','edge',3) + box(18,102,284*ms/40,16,'mint','none',3) +
        repeat(5,k=>line(18+71*k,121,18+71*k,126) + txt(18+71*k,141,k*10,'muted',13));
    }
  },
  'episode-5': {
    title: 'A regression test at the page boundary',
    states: [
      {label:'Reproduce',caption:'A 4,094-token request fits in 256 pages of 16 tokens each. Six draft tokens bring the total to 4,100, so a row with 256 entries falls one page short.'},
      {label:'Check the fix',caption:'A row with 257 entries covers all 4,100 positions in this example. Check that the neighboring request’s row stays intact to catch stray writes.'},
      {label:'Compare',caption:'Test each commit three times with the same workload and hardware. Publish the hardware details and raw timings so reviewers can check the change.'}
    ],
    draw(i) {
      if(i===2) return txt(160,19,'Matched runs · test plan','white',15) +
        repeat(2,r=>txt(10,58+r*44,r?'Proposed':'Baseline','muted',13,'start') +
          repeat(3,k=>chip(90+k*75,44+r*44,65,'Run '+(k+1),r?'mint':'blue'))) +
        txt(160,148,'Keep inputs and hardware fixed','muted',13);
      const tone=i?'mint':'gold';
      return txt(160,18,'4,094 + 6 = 4,100 positions','white',16) +
        txt(10,56,'Required','muted',13,'start') + chip(92,42,125,'Pages 1–256','blue') +
        chip(226,42,82,'257','blue') +
        txt(10,102,'Capacity','muted',13,'start') + chip(92,88,125,'Pages 1–256','mint') +
        chip(226,88,82,i?'257':'Missing',tone) +
        txt(160,145,i?'Boundary check passes':'Boundary check fails',tone,15);
    }
  },
  'advanced-01': {
    title: 'CUDA graph flags in SGLang 1.0',
    states: [
      {label:'Old flag',caption:'SGLang 1.0 rejects --disable-cuda-graph at startup, before any request reaches the model.'},
      {label:'Both phases',caption:'Disable CUDA graphs separately for prefill and decode to preserve the old setting. Keep the original port, 30000.'}
    ],
    draw(i) {
      return txt(160,16,'SGLang 1.0 · port 30000','muted',14) +
        chip(53,34,214,'--disable-cuda-graph',i?null:'gold') +
        (i ? arrow(160,64,160,78,'mint') +
          chip(29,81,262,'--disable-prefill-cuda-graph','mint') +
          chip(29,120,262,'--disable-decode-cuda-graph','mint')
          : line(160,62,160,92,'gold',2) + line(145,92,175,92,'gold',3) +
            txt(160,117,'Startup blocked','gold',17) + txt(160,144,'Removed launch option','muted',13));
    }
  },
  'advanced-02': {
    title: 'Time to first token on four B300 GPUs',
    states: [
      {label:'8 requests',caption:'At 8 concurrent requests, the tokenizer fix cut mean time to first token by 110.38 ms (48.66%) in the contributor’s test, with one warmed run per setting.'},
      {label:'64 requests',caption:'At 64 concurrent requests, the contributor saw mean time to first token fall by 133.45 ms (36.12%). Each setting had one run after warm-up.'}
    ],
    draw(i) {
      const values=i?[369.51,236.06]:[226.85,116.47];
      return txt(12,16,'Mean TTFT','muted',13,'start') +
        txt(308,16,i?'−36.12%':'−48.66%','mint',16,'end') +
        values.map((ms,r)=>txt(12,48+53*r,r?'After':'Before','white',14,'start') +
          txt(308,48+53*r,ms+' ms','white',14,'end') +
          box(16,61+53*r,288,14,'panel','none',2) +
          box(16,61+53*r,288*ms/400,14,r?'mint':'blue','none',2)).join('') +
        repeat(5,k=>txt(16+72*k,148,k*100,'muted',13));
    }
  },
  'advanced-03': {
    title: 'Two attention pools for one KV head',
    states: [
      {label:'BF16',caption:'At two bytes per BF16 value, ten full layers use 160 MiB and fifty local layers use 25 MiB per head. The 185 MiB counts only raw keys and values.'},
      {label:'FP8',caption:'FP8 uses one byte per value, halving the raw cache per head from 185 MiB to 92.5 MiB. This estimate excludes scales, metadata and page padding.'}
    ],
    draw(i) {
      const factor=i?0.5:1;
      return txt(12,20,'Raw cache · '+(i?1:2)+' B/value','muted',14,'start') + txt(308,20,185*factor+' MiB','white',19,'end') +
        box(12,43,296,21,'panel','none',2) + box(12,43,256*factor,21,'mint','none',2) +
        box(12+256*factor,43,40*factor,21,'gold','none',2) +
        key(16,94,'mint','10 × 8,192 × 512 × 2') + txt(308,94,160*factor+' MiB','mint',15,'end') +
        key(16,134,'gold','50 × 512 × 256 × 2') + txt(308,134,25*factor+' MiB','gold',15,'end');
    }
  },
  'advanced-04': {
    title: 'Where the draft crosses a page boundary',
    states: [
      {label:'Current',caption:'4,094 tokens occupy 256 pages. Only two of the sixteen slots in page 256 are free.'},
      {label:'Verify draft',caption:'Six draft tokens fill two slots on page 256 and four on page 257. Without overlapping steps, verification needs at least 257 entries in the page table row.'}
    ],
    draw(i) {
      return key(18,16,'blue','Current') + key(124,16,'gold','Draft') + key(222,16,'edge','Unused') +
        repeat(2,r=>txt(85+150*r,49,'Page '+(256+r),r&&!i?'muted':'white',14) +
          repeat(16,k=>{
            const pos=16*r+k;
            return box(22+150*r+(k%8)*16,67+24*Math.floor(k/8),13,19,
              pos<14?'blue':i&&pos<20?'gold':'edge','none',2);
          })) +
        txt(160,141,i?'4,100 tokens · 257 pages':'4,094 tokens · 256 pages','white',16);
    }
  }
};
