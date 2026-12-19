import {box, line, txt, dot, arrow} from './ink.js?v=09be6f72c224';

// The figures use the same illustrative inputs as the corresponding Python labs.
const repeat = (n, render) => Array.from({length:n}, (_, k) => render(k)).join('');
const key = (x, y, color, label) => dot(x, y, 4, color) + txt(x+10, y, label, 'muted', 13, 'start');
function cell(x, y, w, h, value, color) {
  return box(x, y, w, h, color || 'panel', color || 'edge', 4)
    + txt(x+w/2, y+h/2, value, color ? 'ink' : 'muted', 14);
}

export default {
  'engine-01': {
    title: 'Two streams on one clock',
    states: [
      {label:'18 ms', caption:'A’s first event arrives at 8 ms with no text. At 18 ms, “Hi” appears on B. How much longer does A wait?'},
      {label:'64 ms', caption:'A finally sees “Good” at 64 ms. The clock starts when A sends the request, so that first empty event still counts toward the wait.'},
      {label:'104 ms', caption:'“morning” arrives 16 ms later, then “!” after another 24 ms. The average gap is 20 ms. One update may carry several tokens.'}
    ],
    draw(i) {
      const now = [18,64,104][i], at = t => 39 + t*2.48;
      let s = txt(9,16,'Stream A', 'muted',13,'start')
        + txt(311,16,['Waiting…','Good','Good morning!'][i],'mint',17,'end')
        + line(9,33,311,33,'edge',1)
        + line(at(now),i ? 78 : 43,at(now),i ? 135 : 90,'muted',1,true);
      for (const [id,y,times] of [['A',72,[8,64,80,104]],['B',118,[18]]]) {
        const tint = id==='A' ? 'mint' : 'blue';
        s += txt(14,y,id,tint,15) + line(at(0),y,at(104),y,'edge')
          + line(at(0),y,at(now),y,tint,2);
        for (const t of times.filter(t=>t<=now)) {
          s += dot(at(t),y,5,t===8?'gold':tint) + txt(at(t),y-17,String(t),'white',13);
        }
      }
      return s + txt(40,149,'0 ms','muted',13)
        + txt(at(18),136,'Hi','blue',13)
        + txt(304,149,'Elapsed time (ms)','muted',13,'end');
    }
  },
  'engine-02': {
    title: 'An eight-token budget',
    states: [
      {label:'A and B active', caption:'A and B each use one of eight slots to generate a token. That leaves room for six of the new prompt’s 13 tokens.'},
      {label:'B finishes', caption:'Once B finishes, A takes one slot. The seven remaining prompt tokens fit in the other seven slots, so prefill finishes on the second pass.'}
    ],
    draw(i) {
      return key(11,16,'blue','Decode') + key(99,16,'mint','Prefill')
        + txt(312,16,(i ? 13 : 6)+' / 13 tokens','white',14,'end')
        + repeat(2, row => {
          const y = 52 + 60*row;
          return txt(10,y-11,'Step '+(row+1),row===i?'white':'muted',13,'start')
            + repeat(8, j => {
              const decode = j<2-row;
              const label = decode ? 'AB'[j] : String(row ? j+6 : j-1);
              return cell(8+j*38.5,y,34,30,row>i?'':label,row>i?null:decode?'blue':'mint');
            });
        });
    }
  },
  'engine-03': {
    title: 'From position to physical slot',
    states: [
      {label:'Position 3', caption:'Each block holds four tokens. Counting from zero, position 3 is the last slot in the first block. The table points to block 7, so 7 × 4 + 3 = 31.'},
      {label:'Position 4', caption:'The next token crosses a block boundary. Table entry 1 points back to block 2, so the physical slot jumps to 8.'},
      {label:'Position 9', caption:'The tenth token lands in slot 9 × 4 + 1 = 37. The three allocated blocks have two slots left.'}
    ],
    draw(i) {
      const blocks = [7,2,9], slots = [31,8,37];
      let s = txt(46,14,'Table','muted') + txt(235,14,'Physical slots','muted');
      for (const k of [0,1,2].filter(k=>k!==i).concat(i)) {
        const y=48+k*45, dest=48+[1,0,2][k]*45;
        s += line(83,y,152,dest,k===i?'mint':'edge',k===i?2.5:1.25)
          + dot(152,dest,3,k===i?'mint':'edge')
          + cell(8,y-15,75,30,k+' → '+blocks[k],k===i?'mint':null)
          + repeat(4, n=>{
            const slot=blocks[k]*4+n;
            return cell(159+n*39,dest-15,36,30,slot>37?'–':String(slot),slot===slots[i]?'mint':null);
          });
      }
      return s;
    }
  },
  'engine-04': {
    title: 'Which blocks can be reused?',
    states: [
      {label:'Append', caption:'Group A adds a ninth token. The cache covers both four-token blocks, so the engine only needs to process the new token at position 8.'},
      {label:'Repeat', caption:'For the same eight tokens, the engine needs fresh scores at the last position. It can reuse only whole blocks, so it recomputes the last four tokens.'},
      {label:'Switch group', caption:'Group B uses a different cache salt. The token IDs match A’s prefix, but none of its cached blocks can be reused.'}
    ],
    draw(i) {
      const hits=[8,4,0][i], input=i===1?8:9;
      const row=(y,n,cached)=>repeat(n, j=>cell(8+j*33+(j>>2)*6,y,29,29,String(j),
        cached?'blue':j<hits?'mint':'gold'));
      return txt(9,15,'Cached for A','blue',14,'start') + row(30,8,true)
        + txt(9,81,'Request from '+(i===2?'B':'A'),'white',14,'start')
        + txt(311,81,hits+' reused','mint',14,'end') + row(96,input,false)
        + key(13,149,'mint','Reuse') + key(116,149,'gold','Compute');
    }
  },
  'engine-05': {
    title: 'How does each prompt get its next token?',
    states: [
      {label:'Greedy', caption:'A ends at row 2 and B at row 4. Greedy decoding picks the highest score in each row, giving token 1 to A and token 0 to B.'},
      {label:'Mask ID 1 in A', caption:'A’s grammar excludes token 1. Token 2 now wins with a score of 3. B’s scores and choice stay the same.'}
    ],
    draw(i) {
      return repeat(5, j=>cell(8+j*61,9,56,25,(j<3?'A':'B')+' · '+j,j===2?'mint':j===4?'blue':null))
        + line(160,48,160,158,'edge',1)
        + repeat(2,k=>{
          const x=82+k*156, scores=k?[4,0,2]:[1,5,3];
          const winner=k?0:i?2:1, tint=k?'blue':'mint';
          return txt(x,53,k?'B · row 4':'A · row 2',tint,14)
            + repeat(3,j=>{
              const cx=x+(j-1)*42, skip=!k && i && j===1;
              const h=skip?0:scores[j]*8.5;
              return box(cx-14,129-h,28,h+1,j===winner?tint:'edge','none',2)
                + txt(cx,117-h,skip?'×':String(scores[j]),skip?'gold':'white',14)
                + txt(cx,149,'ID '+j,j===winner?tint:'muted',13);
            });
        });
    }
  },
  'engine-06': {
    title: 'Padding for graph replay',
    states: [
      {label:'4, 8, 16', caption:'Nine tokens need the 16-slot graph, leaving seven slots empty. Across four replays, 11 slots go unused. The 17-token batch runs eagerly.'},
      {label:'Add 12', caption:'The 12-slot graph cuts padding for nine tokens to three. Total padding drops from 11 to 7. Seventeen tokens still exceed the largest capture.'}
    ],
    draw(i) {
      const sizes=i?[4,8,12,16]:[4,8,16];
      return key(12,13,'blue','Tokens') + key(112,13,'gold','Padding') + key(216,13,'mint','Eager')
        + repeat(5, k=>{
          const n=[3,5,8,9,17][k], y=33+26*k, cap=sizes.find(s=>s>=n);
          return txt(23,y+8,String(n),'white',14,'end')
            + repeat(cap||n, j=>box(34+j*12.6,y,10.4,16,!cap?'mint':j<n?'blue':'gold','none',2))
            + txt(311,y+8,cap?'+'+(cap-n):'Eager',cap?'gold':'mint',14,'end');
        });
    }
  },
  'engine-07': {
    title: 'Fit 96 GiB on eight GPUs',
    states: [
      {label:'TP2', caption:'Two GPUs per copy would each hold 48 GiB of weights. That exceeds the 32 GiB budget, so no replica fits.'},
      {label:'TP4', caption:'Four GPUs split every layer. Each holds 24 GiB, leaving enough GPUs for a second independent copy.'},
      {label:'TP2 × PP2', caption:'With two GPUs per pipeline stage and two stages per copy, each GPU holds 24 GiB. Two replicas still fit, but activations now travel between stages.'},
      {label:'TP4 × PP2', caption:'Two stages of four GPUs use all eight devices. Each holds 12 GiB of weights and the cluster serves one replica.'}
    ],
    draw(i) {
      const tp=i%2?4:2, pp=i<2?1:2, group=tp*pp, gib=96/group;
      return txt(8,14,'GiB per GPU','white',14,'start')
        + txt(312,14,'Limit 32 GiB','muted',14,'end')
        + repeat(8/group,k=>{
          const x=8+k*38*group, w=38*group-4, tint=!i?'gold':k?'blue':'mint';
          return box(x,36,w,122,'panel',tint,5)
            + txt(x+w/2,51,i?'Replica '+(k+1):'No fit',tint,13)
            + repeat(group,j=>{
              const h=gib*.86, cx=x+j*38+17;
              return box(cx-13,122-h,26,h,tint,'none',2)
                + txt(cx,110-h,String(gib),'white',13);
            })
            + repeat(pp,stage=>txt(x+(stage+.5)*38*tp-2,141,'TP '+tp,'muted',13))
            + (pp===2?arrow(x+w/2-11,141,x+w/2+11,141):'');
        });
    }
  },
  'engine-08': {
    title: 'Verify a three-token draft',
    states: [
      {label:'Late miss', caption:'The target model accepts A and B, then replaces C with X. Its prediction for D depended on C, so this step ends with ABX.'},
      {label:'Full match', caption:'All three tokens match. The target adds its bonus token D, emitting ABCD in a single verification step.'},
      {label:'Early miss', caption:'The first prediction differs. Emit only X. The later matches depend on a prefix the target has rejected.'}
    ],
    draw(i) {
      const match=[2,3,0][i], target=['ABXD','ABCD','XBCD'][i];
      const strings=['ABC',target,target.slice(0,match+1)];
      return repeat(3,row=>{
        const y=7+44*row;
        return txt(8,y+16,['Draft','Target','Output'][row],'white',14,'start')
          + repeat(strings[row].length,j=>cell(88+57*j,y,50,32,strings[row][j],
            j<match?'mint':j===match&&row?'gold':null));
      }) + key(12,150,'mint','Accepted') + key(157,150,'gold','Target choice');
    }
  },
  'engine-09': {
    title: 'Which requests meet both limits?',
    states: [
      {label:'First token', caption:'A and C deliver the first token within 100 ms. B takes 110 ms, missing the deadline by 10 ms.'},
      {label:'Mean gap', caption:'A’s gaps of 5 and 35 ms average out to the 20 ms limit. B averages 10 ms and C averages 30 ms. Only A and B qualify.'},
      {label:'Both limits', caption:'Only A meets both deadlines. One qualifying request in two seconds gives a goodput of 0.5 requests per second.'}
    ],
    draw(i) {
      const times=[[80,85,120],[110,120,130],[90,120,150]];
      return txt(35,16,'Arrivals (ms)','muted',13,'start')
        + txt(214,16,'First',i===1?'muted':'blue',13)
        + txt(280,16,'Avg gap',i===0?'muted':'blue',13)
        + repeat(3,j=>{
          const y=44+34*j, row=times[j], first=row[0], gap=(row[2]-first)/2;
          const pass=(i===1||first<=100)&&(i===0||gap<=20);
          return txt(14,y,'ABC'[j],pass?'mint':'gold',14)
            + line(34,y,175,y,'edge',1.5)
            + repeat(3,n=>dot(34+row[n]*.93,y,2.1,pass?'mint':'gold'))
            + cell(186,y-13,56,26,String(first),i===1?null:first<=100?'mint':'gold')
            + cell(252,y-13,56,26,String(gap),i===0?null:gap<=20?'mint':'gold');
        }) + txt(34,145,'0','muted',13) + txt(174,145,'150','muted',13)
        + txt(214,145,'≤ 100','white',13) + txt(280,145,'≤ 20','white',13);
    }
  },
  'engine-10': {
    title: 'Why does p99 rise while the median holds?',
    states: [
      {label:'Baseline', caption:'All 100 requests wait 10 ms and spend 40 ms in prefill. Both median and p99 are 50 ms. The p99 limit is 60 ms.'},
      {label:'Regression', caption:'Two requests now wait 90 ms in the queue. With 40 ms of prefill, each takes 130 ms to its first token. That pushes p99 to 130 ms while the median stays at 50 ms.'},
      {label:'Fix', caption:'The two slow requests now queue for 15 ms. With prefill unchanged, p99 drops to 55 ms, inside the 60 ms limit.'}
    ],
    draw(i) {
      const x=t=>82+t*1.42;
      return key(11,14,'gold','Queue') + key(109,14,'blue','Prefill') + txt(310,14,'p99 (ms)','muted',13,'end')
        + repeat(3,j=>{
          const wait=[10,90,15][j], y=38+33*j;
          return txt(7,y+10,['Base','Slow','Fix'][j],j===i?'white':'muted',14,'start')
            + box(x(0),y,x(wait)-x(0),20,j===i?'gold':'panel','edge',2)
            + box(x(wait),y,1.42*40,20,j===i?'blue':'panel','edge',2)
            + txt(310,y+10,String(wait+40),j===i?'white':'muted',14,'end');
        }) + line(x(60),29,x(60),132,'ink',3,true) + line(x(60),29,x(60),132,'white',1.3,true)
        + txt(x(60),149,'60 ms limit','white',13);
    }
  }
};
