'use strict';

// A five-step teaching problem. Only the first lift and the final hold score.
// p = sigmoid(z). Differentiate (1-p) * A + p * B exactly, with step size 1.
function graspModel(gamma, bonus, updates) {
  const lift = bonus ? 0.4 : 0;
  const a = lift, b = lift * gamma ** 2 + gamma ** 4;
  let logit = 0, p = 0.5;
  for (let i=0; i<updates; i++) {
    logit += p * (1-p) * (b-a);
    p = 1 / (1 + Math.exp(-logit));
  }
  return {a,b,p};
}

const robotRL = (() => {
  const lessons = robotLessons;
  const link = (zh,id='') => '#robot-rl' + (zh ? '/zh' : '') + (id ? '/' + id : '');
  const number = i => pad(i+1);
  const href = (zh,x) => link(zh,x?.id);
  // Keep the reader's controls when switching edition or opening the worked example.
  let gamma = 0.9, bonus = true, updates = 0;
  function index(add) {
    add('Robot RL','Robot RL · SO-101','#robot-rl','robot arm reinforcement learning robotics LeRobot VLA smolvla PPO');
    add('Robot RL · 中文','机器人强化学习 · SO-101','#robot-rl/zh','机器人 RL 机械臂 微调 模仿学习 强化学习');
    const names=robotProjects.map(x=>x.slice(0,3).join(' ')).join(' ');
    add('Robot RL · Optional','Lab automation · 10 projects',link(false,'lab-automation'),names+' workstations simulation mobile robotics');
    add('Robot RL · 选读','实验室自动化 · 10 个项目',link(true,'lab-automation'),names+' 数字孪生 移动机器人 仿真');
    for (const x of lessons) {
      for (const lang of ['en','zh']) {
        const t = x[lang];
        add('Robot RL · '+x.tag,t.title,link(lang==='zh',x.id),
            [t.intro,...t.sections.flat(),t.lab,x.id,'SO-101',lang==='zh'?'机器人 强化学习':'robotics reinforcement learning'].join(' '));
      }
    }
  }
  function arm(held) {
    // A side view at the last step. The dashed outline is the cube's other position.
    const y = held ? 76 : 114;
    return `<svg viewBox="0 0 240 146" aria-hidden="true" class="rr-arm">
      <path d="M8 137H233" stroke="#a2b5cc" stroke-width="1.2"/>
      <g fill="none" stroke="#b0c2d9" stroke-dasharray="3 4">
        <rect x="177" y="${held?114:76}" width="23" height="23" rx="2"/>
        <path d="M188.5 104v6"/>
      </g>
      <g stroke="#183a70" stroke-width="2" stroke-linejoin="round">
        <path fill="#acc7ee" d="M15 137v-6l9-4h45l9 4v6z"/>
        <path fill="#f1f6ff" d="M27 127v-12h40v12z"/>
        <path fill="#2b62ca" d="M33 115V92q12-14 26-1v24"/>
        <path fill="#b5cdf3" d="M35 90 76 19l21 13-40 71z"/>
        <path fill="#f8fbff" d="m45 85 30-50 11 7-30 51z"/>
        <path fill="#4b82dc" d="M87 14l80 20-4 18-81-15z"/>
        <path stroke-width="1.5" fill="#dceaff" d="m97 22 56 14-2 7-56-14z"/>
        <path fill="#b4ccf5" d="m168 36 25 14-9 16-26-15z"/>
        <path fill="#18428b" d="M172 58h33v12h-33z"/>
        <path fill="#c7daf5" d="M178 70h7l-9 10v14h-5V79zm21 0h-7l9 10v14h5V79z"/>
        ${[[46,97,14],[86,26,14],[164,43,11],[188,56,8]].map(([x,y,r])=>
          `<circle cx="${x}" cy="${y}" r="${r}" fill="#f7fbff"/><circle cx="${x}" cy="${y}" r="${r/2}" fill="#3569c1"/>`).join('')}
      </g>
      <rect x="177" y="${y}" width="23" height="23" rx="2" stroke="#934618" stroke-width="1.5" fill="#f69946"/>
      <path d="M181 ${y+5}h15" stroke="#ffce8c" stroke-width="2"/>
    </svg>`;
  }
  function demo(zh,full) {
    const t=(en,cn)=>zh?cn:en;
    const preview=(held,id,label)=>`<div class="rr-case" id="rr-${id}">
        ${arm(held)}
        <div><span>${label}</span><strong></strong></div>
      </div>`;
    return `<div class="rr-demo">
      <div class="rr-caption"><h2>${t('Which grasp earns more?', '哪次抓取的回报更高？')}</h2>
      <button type="button" id="rr-reset">${t('Reset','重置')}</button></div>
      <p>${t('A lifts on step 1, B on step 3. The first lift can earn 0.4. Holding the cube at step 5 earns 1.', 'A 第一步提起，B 第三步提起。首次提起可得 0.4 分，第五步拿稳另得 1 分。')}</p>
      <div class="rr-compare">
        ${preview(false,'a',t('A · Drops','A · 掉落'))}
        ${preview(true,'b',t('B · Holds','B · 拿稳'))}
      </div>
      <div class="rr-inputs">
        <label for="rr-gamma">${t('Discount γ','折扣因子 γ')} <output id="rr-value" for="rr-gamma"></output></label>
        <input id="rr-gamma" type="range" min="0" max="100" step="1" value="${Math.round(100*gamma)}">
        <label class="rr-bonus"><input type="checkbox" id="rr-bonus" ${bonus?'checked':''}>${t('Lift bonus','提起奖励')}</label>
      </div>
      <p class="rr-verdict" role="status"></p>
      ${full?'':`<a class="rr-deep" href="${link(zh,'ppo')}">${t('04 · Run the policy update','04 · 试着更新策略')} →</a>`}
      ${full ? `<div class="rr-fit">
        <div class="rr-formula"></div>
        <h3>${t('Train a two-choice policy','训练一个只做二选一的策略')}</h3>
        <p>${t('Start with a 50% chance of choosing B. Each update adjusts the logit z by p(1 − p)(Gᵦ − Gₐ), then sets p = 1 / (1 + exp(−z)). This simple policy knows both returns. Changing a reward or γ starts a fresh run.', '选择 B 的初始概率 p 为 50%。每次给初值为零的参数 z 加上 p(1 − p)(Gᵦ − Gₐ)，再算出 p = 1 / (1 + exp(−z))。这个简化策略已知两种动作的回报。改变奖励或 γ 会重新开始训练。')}</p>
        <div class="rr-progress" aria-live="polite"></div>
        <div class="rr-track"><progress max="1" value="0.5" aria-label="${t('Probability of B','选择 B 的概率')}"></progress></div>
        <button type="button" class="button" id="rr-run">${t('Run 10 updates','运行 10 次更新')}</button>
        <button type="button" id="rr-again">${t('Restart at 50%', '从 50% 重新开始')}</button>
      </div>` : ''}
    </div>`;
  }
  function bindDemo(el,zh) {
    const t=(en,cn)=>zh?cn:en;
    const slider=$('rr-gamma'), toggle=$('rr-bonus');
    function paint() {
      const {a,b,p}=graspModel(gamma,bonus,updates);
      const f=x=>x>0 && x<0.0001 ? x.toExponential(1) : x.toFixed(4);
      $('rr-value').textContent=gamma.toFixed(2);
      slider.setAttribute('aria-valuetext',gamma.toFixed(2));
      for (const [id,score,other] of [['a',a,b],['b',b,a]]) {
        const card=$('rr-'+id);
        card.querySelector('strong').textContent=f(score);
        card.classList.toggle('rr-best',score>other);
      }
      el.querySelector('.rr-verdict').textContent=a===b ?
        t('A and B tie. Only step one counts, with no lift bonus.', '两者持平。只计算第一步，提起奖励又已关闭。') :
        a>b ? t('A wins. The lift on step 1 outweighs B’s later rewards.', 'A 胜出。第一步的奖励超过了 B 在后面几步的折扣回报。') :
        bonus ? t('B wins. Try γ = 0.50 to see the early lift win instead.', 'B 胜出。把 γ 调到 0.50，看看先提起的 A 会怎样反超。') :
        t('B wins. Only the hold on step 5 pays off.', 'B 胜出。只有第五步拿稳才能得分。');
      if (!$('rr-run')) return;
      const rate=(100*p).toFixed(1)+'%';
      el.querySelector('.rr-formula').textContent=`A = ${f(a)}   ·   B = ${bonus?'0.4 × γ² + ':''}γ⁴ = ${f(b)}`;
      el.querySelector('.rr-progress').textContent=t(`After ${updates} updates · P(B) = ${rate}`,`已更新 ${updates} 次 · 选择 B 的概率为 ${rate}`);
      el.querySelector('progress').value=p;
    }
    const fresh=()=>{gamma=slider.valueAsNumber/100;bonus=toggle.checked;updates=0;paint();};
    slider.oninput=fresh;
    toggle.onchange=fresh;
    $('rr-reset').onclick=()=>{slider.value=90;toggle.checked=true;fresh();};
    if ($('rr-run')) {
      $('rr-run').onclick=()=>{updates+=10;paint();};
      $('rr-again').onclick=fresh;
    }
    paint();
  }

  function renderLab(el,zh,lang,t,language){
    const notes=robotLabNotes.map(x=>{
      const note=x[lang];
      return `<details>
        <summary>${esc(note.title)}</summary>
        <p>${esc(note.intro)}</p>
        ${note.sections.map(([title,body])=>`<h3>${esc(title)}</h3><p>${esc(body)}</p>`).join('')}
        <p class="rr-exercise">${esc(note.lab)}</p>
      </details>`;
    }).join('');
    el.innerHTML=`<div class="rr-topline rr-route">
      <a class="back" href="${link(zh)}">← ${t('Robot RL','机器人强化学习')}</a>${language}</div>
      <article class="rr-lab">
        <div class="kicker">${t('Optional reading','应用选读')}</div>
        <h1>${t('Lab automation','实验室自动化')}</h1>
        <p class="lead">${t('Two arms share a workstation. Project 01 shows the layout, 02 shows when each arm moves and 05 shows how to schedule the work. Project 03 puts the simulated SO-101 alongside the physical arm.', '两只机械臂共用一张工作台，什么时候得停下来等对方？01 里能看到工作站的布局，02 可以对照两只机械臂的动作时间，05 则讲任务怎么排。03 还可以对照 SO-101 的仿真和真机演示。')}</p>
        ${notes}
        <h2>${t('Ten projects to explore','十个开源项目与演示')}</h2>
        <p>${t('I ordered the projects by how closely they fit lab automation, the quality of the code, how clearly the demos show the work and how easy they are to reproduce. The links go to the original projects and demos. These notes include no independent GPU runs. Check the asset licenses before commercial use, especially for RoboClock and ChemLab.', '我把和实验室自动化关系密切、代码质量好、演示清楚又便于复现的项目排在前面。链接指向原项目和演示，文中的 GPU 仿真没有逐项复现。企业展示前请核对素材授权，尤其是 RoboClock 和 ChemLab。')}</p>
        <ol>${robotProjects.map(([title,en,cn,repo,demo],n)=>`<li>
          <span class="rr-num">${number(n)}</span>
          <a href="${esc(repo)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>
          <span>${esc(t(en,cn))}</span>
          <a href="${esc(demo)}" aria-label="${esc(title)} · ${t('Demo','演示')}" target="_blank" rel="noopener noreferrer">${t('Demo','演示')} ↗</a>
        </li>`).join('')}</ol>
        <div class="row"><a class="back" href="${link(zh)}">← ${t('All lessons','全部课程')}</a>
        <a class="back" href="#robotics">Robotics Daily →</a></div>
      </article>`;
    return t('Lab automation · Robot RL','实验室自动化 · 机器人强化学习');
  }


  function render(el,id,story) {
    const zh=id==='zh', lang=zh?'zh':'en', t=(en,cn)=>zh?cn:en;
    const key=zh?story:id;
    const optional=key==='lab-automation';
    const i=lessons.findIndex(x=>x.id===key);
    const lesson=lessons[i], topic=lesson?.[lang];
    el.lang=t('en','zh-CN');
    const language=`<a class="rr-language" href="${link(!zh,optional?key:lesson?.id)}" lang="${t('zh-CN','en')}" hreflang="${t('zh-CN','en')}">${t('中文版','English')}</a>`;
    if(optional) return renderLab(el,zh,lang,t,language);
    const list=lessons.map((x,n)=>`<a href="${href(zh,x)}" ${n===i?'aria-current="page"':''}>
      <span class="rr-num">${number(n)}</span><span>${esc(x[lang].title)}</span>
      <span class="rr-tag">${esc(x.tag)}</span><span class="rr-arrow" aria-hidden="true">↗</span></a>`).join('');
    if (!lesson) {
      el.innerHTML=`<div class="rr-home">
        <header>
          <div class="rr-topline"><span class="kicker">SO-101 · ${t('Field notes','实验笔记')}</span>${language}</div>
          <h1>${t('Robot RL','机器人强化学习')}</h1>
          <p class="lead">${t('The gripper closes, but did the cube leave the table? Start with a human demonstration, change the reward and see whether the SO-101 can pick up the cube on its own.', '夹爪合上了，方块离开桌面了吗？先让 SO-101 跟着人的示范学，再试着调整奖励，看看它能不能自己把方块拿起来。')}</p>
          <p>${t('You can do two exercises without an arm. Fine-tune SmolVLA on public data in lesson 02 or try different rewards in lesson 04.', '手边没有机械臂也能做练习。第 02 课用公开数据微调 SmolVLA，第 04 课可以直接改奖励。')}</p>
          <div class="rr-actions"><a class="button" href="${link(zh,'act')}">${t('Start lesson 01','开始第 01 课')} &nbsp; →</a>
          <a class="back" href="#robotics">Robotics Daily ↗</a></div>
        </header>
        ${demo(zh,false)}
      </div>
      <div class="rr-sub"><h2>${t('Lessons & experiments','课程与实验')}</h2><span>${t('6 lessons · English / 中文','6 课 · 中英双语')}</span></div>
      <nav class="rr-list" aria-label="${t('Robot RL lessons','机器人强化学习课程')}">${list}</nav>
      <div class="rr-side"><span>${t('Optional','应用选读')}</span>
        <a class="back" href="${link(zh,'lab-automation')}">${t('Lab automation · 10 projects and demos','实验室自动化 · 10 个项目与演示')} →</a></div>`;
      bindDemo(el,zh);
      return t('Robot RL · SO-101','机器人强化学习 · SO-101');
    }
    const prose = s => esc(s).replace(/(--[a-z_]+(?:\.[a-z_]+)*(?:=[a-z0-9_]+)?|observation\.images\.\w+|lerobot\/\w+|lerobot-train|lerobot==0\.5\.1|SO101PickCube(?:Vision)?)/gi,'<code>$1</code>');
    const blocks=topic.sections.map(([h,p])=>`<h2>${esc(h)}</h2><p>${prose(p)}</p>`);
    const code=lesson.code?`<div class="code"><div class="row"><span>${esc(lesson.codeLabel)}</span><button type="button" id="rr-copy">${t('Copy','复制')}</button></div><pre tabindex="0"><code>${esc(lesson.code)}</code></pre></div>`:'';
    el.innerHTML=`<div class="rr-topline rr-route">
       <a class="back" href="${link(zh)}">← ${t('Robot RL','机器人强化学习')}</a>${language}
      </div>
      <div class="rr-reader">
        <nav class="rr-list" aria-label="${t('All lessons','全部课程')}">${list}</nav>
        <article>
          <div class="kicker">${t('Lesson','课程')} ${number(i)} / ${lessons.length} &nbsp; · &nbsp; ${esc(lesson.tag)}</div>
          <h1>${esc(topic.title)}</h1>
          <p class="lead">${esc(topic.intro)}</p>
          ${lesson.id==='ppo' ? blocks.slice(0,3).join('')+demo(zh,true)+blocks.slice(3).join('') : blocks.join('')}
          ${code}
          <div class="rr-exercise"><h2>${t('Try it','动手试一试')}</h2><p>${prose(topic.lab)}</p></div>
          <h2 class="rr-source-title">${t('Sources & tools','资料与工具')}</h2>
          <div class="sources" lang="en">${src(lesson.refs)}</div>
          <nav class="turn row" aria-label="${t('Change lesson','翻页')}">
            <a class="back" href="${href(zh,lessons[i-1])}">← ${i===0?t('All lessons','全部课程'):t('Previous','上一课')}</a>
            <a class="button" href="${href(zh,lessons[i+1])}">${i+1===lessons.length?t('All lessons','全部课程'):t('Next','下一课')+' · '+esc(lessons[i+1].tag)} &nbsp; →</a>
          </nav>
        </article>
      </div>`;
    if (lesson.id==='ppo') bindDemo(el,zh);
    if (code) {
      const button=$('rr-copy');
      button.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(lesson.code);
          button.textContent=t('Copied','已复制');
        } catch {
          const selection=window.getSelection();
          selection.selectAllChildren(el.querySelector('pre code'));
          button.textContent=t('Selected · Copy manually','已选中，请手动复制');
        }
      };
    }
    return topic.title+' · Robot RL';
  }
  return {index,render};
})();
