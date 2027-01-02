"use strict";
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const snapshotDate=$('revision').querySelector('time')?.outerHTML||'';
for(const c of document.querySelectorAll('button,input,select'))c.disabled=true;
let manifest,records=new Map(),symbols,paths,selected='',limit=80,request=0;
const list=v=>Array.isArray(v)?v:[v];
const bullets=v=>'<ul>'+list(v).filter(Boolean).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
const codeLink=(path,line)=>manifest.repo+'/blob/'+manifest.commit+'/'+path+(line?'#L'+line:'');
const button=(key,label)=>'<button data-key="'+esc(key)+'">'+esc(label||key.split(':')[1])+'</button>';
function filter(){
 if(!manifest)return;
 const q=$('query').value.trim().toLowerCase(), group=$('group').value, mode=$('mode').value;
 let items=(mode==='files'?manifest.files:manifest.symbols).filter(x=>(group==='all'||(group==='annotated'?x.annotated:x.group===group))&&(!q||(x.path+' '+(x.qualname||'')+' '+(x.doc||'')).toLowerCase().includes(q)));
 $('result-count').textContent=items.length+' 项匹配 · 显示 '+Math.min(items.length,limit)+' 项';
 $('results').innerHTML=items.slice(0,limit).map(x=>'<button '+(mode==='files'?'data-file="'+esc(x.path)+'"':'data-key="'+esc(x.key)+'"')+' aria-current="'+(selected===(x.key||x.path))+'"><strong>'+esc(x.qualname||x.path.split('/').pop())+'</strong><small>'+esc(x.path)+(x.line?' : '+x.line:'')+'</small>'+(x.annotated?'<small>机制注释</small>':'')+'</button>').join('');
 $('more').hidden=items.length<=limit;
}
function flow(items){return '<ol class="flow">'+items.map(x=>'<li><span class="line-label">L'+x.line+'</span><code>'+esc(x.text)+'</code>'+x.groups.map(g=>'<div class="branch-label">'+esc(g.label)+'</div>'+flow(g.steps)).join('')+'</li>').join('')+'</ol>'}
function code(source,start=1){source=source.replace(/\n$/, '');if(!source)return '<p class="source-note">空文件</p>';return '<div class="code-list" tabindex="0" aria-label="带行号的源码">'+source.split('\n').map((s,i)=>'<div class="code-line" id="L'+(start+i)+'"><a href="#L'+(start+i)+'">'+(start+i)+'</a><code>'+esc(s)+'</code></div>').join('')+'</div>'}
function panel(title,content,open=false){return '<details class="panel"'+(open?' open':'')+'><summary>'+title+'</summary>'+content+'</details>'}
function explanation(a){if(!a)return '<p class="source-note">下方参数、文档、返回值和逐句控制流由本版本源码提取；本函数尚无单独的机制注释。控制流描述不推断数值效果，测试关联不代表测试已通过。</p>';
 return '<section class="explanation"><span class="tag">机制注释 · 与源码核对</span><p>'+esc(a.explanation)+'</p>'+(a.scientific_role?'<p>'+esc(a.scientific_role)+'</p>':'')+(a.inputs?'<h3>输入约定</h3>'+bullets(a.inputs):'')+(a.outputs?'<h3>输出与状态变化</h3>'+bullets(a.outputs):'')+(a.flow?'<h3>执行过程</h3>'+bullets(a.flow):'')+(a.pitfalls?'<h3>容易误读的地方</h3>'+bullets(a.pitfalls):'')+(a.verification?'<h3>验证依据</h3>'+bullets(a.verification):'')+'</section>';
}
async function choose(key,filePath,push=true){
 if(!manifest)return;
 const serial=++request, sym=key?symbols.get(key):null, file=paths.get(sym?.path||filePath);
 if(!file){$('source-status').textContent='这个符号不在固定版本索引中。可继续阅读当前内容，或按路径搜索。';return}
 selected=key||file.path;filter();
 $('source-status').textContent='读取 '+file.path+'…';$('detail').setAttribute('aria-busy','true');
 let row=records.get(file.id);
 try{if(!row){const response=await fetch('files/'+file.id+'.json');if(!response.ok)throw Error('HTTP '+response.status);row=await response.json();records.set(file.id,row)}}catch(e){if(serial!==request)return;$('source-status').textContent='读取失败：'+e.message+'。保留当前阅读内容；也可使用固定版本原仓库链接。';$('detail').removeAttribute('aria-busy');return}
 if(serial!==request)return;
 const fn=key?row.functions.find(x=>x.key===key):null;
 if(key&&!fn){$('source-status').textContent='该函数不在指定文件中。保留当前内容，请按路径重新搜索。';$('detail').removeAttribute('aria-busy');return}
 let html='<p class="crumb">'+esc(row.path)+'</p><h2>'+esc(fn?.qualname||row.path.split('/').pop())+'</h2><div class="source-meta"><a href="'+esc(codeLink(row.path,fn?.line))+'" target="_blank" rel="noreferrer">固定版本源码 ↗</a><span>'+(fn?'L'+fn.line+'–'+fn.end:row.lines+' 行 · '+row.functions.length+' 函数')+'</span><button data-file="'+esc(row.path)+'">查看本文件</button></div>';
 if(fn){
  html+='<pre class="signature"><code>'+esc(fn.signature)+'</code></pre>';
  if(fn.decorators.length)html+='<p class="source-note">装饰器：<code>'+esc(fn.decorators.join(' · '))+'</code>。装饰器可能改变运行时行为。</p>';
  html+=explanation(fn.annotation);
  html+='<h3>函数签名约定</h3><div class="table-scroll"><table class="contract"><thead><tr><th>参数</th><th>类型标注</th><th>默认值</th><th>传入方式</th></tr></thead><tbody>'+fn.parameters.map(x=>'<tr><td><code>'+esc(x.name)+'</code></td><td><code>'+esc(x.type||'未标注')+'</code></td><td><code>'+esc(x.required?'必填':x.default||'可省略')+'</code></td><td>'+x.kind+'</td></tr>').join('')+'</tbody></table></div><p class="source-note">返回类型标注：<code>'+esc(fn.return_type||'未声明；查看实际 return/yield')+'</code>。self/cls 由方法绑定传入；类型标注不等于运行时校验。</p>';
  html+=panel('原作者的接口文档',fn.doc?'<pre class="docstring">'+esc(fn.doc)+'</pre>':'<p class="source-note">此函数没有 docstring。</p>',!!fn.doc);
  html+=panel('返回 / yield 与显式异常','<ul class="call-list">'+fn.returns.map(x=>'<li>L'+x.line+' · '+esc(x.kind)+' <code>'+esc(x.value)+'</code></li>').join('')+fn.raises.map(x=>'<li>L'+x.line+' · raise <code>'+esc(x.value)+'</code></li>').join('')+'</ul><p class="source-note">只列本函数显式语句；依赖内部的异常、隐式 None 和分支可达性需结合控制流判断。</p>');
  html+=panel('逐句控制流 · 自动提取',flow(fn.flow),false);
  html+=panel('调用与调用者','<p class="source-note">同文件函数和 self 方法提供静态定位；Python 动态分派、导入别名与模块调用无法在这里完整解析。同名候选仅供导航。</p><ul class="call-list">'+fn.calls.map(x=>'<li>L'+x.line+' · <code>'+esc(x.name)+'</code>'+(x.target?'<div class="function-links">'+button(x.target,'静态定位 → '+x.target.split(':')[1])+'</div>':x.candidates?.length?'<details><summary>'+x.candidates.length+' 个同名候选</summary><div class="function-links">'+x.candidates.map(k=>button(k,k)).join('')+'</div></details>':'')+'</li>').join('')+'</ul><h3>当前可定位的调用者</h3><div class="function-links">'+fn.called_by.map(x=>button(x.key,x.key+' · L'+x.line)).join('')+'</div>');
  const start=fn.line-fn.source.split('\n').length+(fn.end-fn.line+1);
  html+=panel('完整函数源码',code(fn.source,start),true);
 }else{
  if(row.doc)html+='<pre class="docstring">'+esc(row.doc)+'</pre>';
  if(row.functions.length)html+='<h3>本文件函数</h3><div class="file-fns">'+row.functions.map(f=>button(f.key,f.qualname+' · L'+f.line)).join('')+'</div>';
  if(row.classes.length)html+=panel('类与继承',row.classes.map(c=>'<h3>'+esc(c.name)+'</h3><p class="source-note">L'+c.line+' · bases: '+esc(c.bases.join(', ')||'无显式基类')+'</p><pre class="docstring">'+esc(c.doc||'未提供类文档')+'</pre>').join(''));
  if(row.imports.length)html+=panel('依赖导入','<ul class="call-list">'+row.imports.map(x=>'<li>L'+x.line+' · <code>'+esc(x.text)+'</code></li>').join('')+'</ul>');
  if(row.module_steps.length)html+=panel('模块级配置与执行语句',flow(row.module_steps));
  html+=panel('完整文件源码 · 保留原版权说明',code(row.source),true);
 }
 $('detail').innerHTML=html;
 $('source-status').textContent='';$('detail').removeAttribute('aria-busy');
 if(push){const u=new URL(location);u.search='';if(key)u.searchParams.set('symbol',key);else u.searchParams.set('file',row.path);u.hash='';history.pushState(null,'',u)}
 if(location.hash.startsWith('#L')){const el=document.getElementById(location.hash.slice(1));el?.classList.add('highlight-line');el?.scrollIntoView({block:'center'})}
 else if(push){const r=$('detail').getBoundingClientRect();if(r.top<0||r.top>innerHeight-100)$('detail').scrollIntoView({block:'start'})}
}
document.addEventListener('click',e=>{const b=e.target.closest('button[data-key],button[data-file],a[data-key],a[data-file]');if(!b||!manifest)return;e.preventDefault();choose(b.dataset.key,b.dataset.file)});
for(const id of ['query','group','mode'])$(id).addEventListener(id==='query'?'input':'change',()=>{limit=80;filter()});
$('more').addEventListener('click',()=>{limit+=80;filter()});
function openURL(){if(!manifest)return;const p=new URLSearchParams(location.search);return choose(p.get('symbol'),p.get('file')||(!p.get('symbol')?manifest.defaultFile:null),false)}
window.addEventListener('popstate',openURL);
(async()=>{const r=await fetch('manifest.json');if(!r.ok)throw Error('版本索引 '+r.status);manifest=await r.json();symbols=new Map(manifest.symbols.map(s=>[s.key,s]));paths=new Map(manifest.files.map(f=>[f.path,f]));for(const c of document.querySelectorAll('button,input,select'))c.disabled=false;const s=manifest.stats;$('revision').innerHTML='<a href="'+manifest.repo+'/tree/'+manifest.commit+'" target="_blank" rel="noreferrer">'+manifest.commit.slice(0,12)+'</a> · '+s.python_files+' 个 Python 文件 · '+s.functions+' 个函数 · '+(s.files-s.python_files)+' 个辅助脚本/配置 · '+s.annotated+' 个机制注释'+(snapshotDate?' · 阅读版更新 '+snapshotDate:'');filter();await openURL()})().catch(e=>{$('source-status').textContent='交互索引加载失败：'+e.message+'。固定版本目录、机制注释和源码仍可直接阅读。'});
