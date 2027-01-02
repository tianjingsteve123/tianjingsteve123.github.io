"""Render the industry research collection from dated evidence records."""
from html import escape as h
import json
from pathlib import Path
import deal_essays

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'editorial/digital-biology/research-notes'
SITE=ROOT/'site'
ORIGIN='https://tianjingsteve123.github.io'
HUB='/digital-biology/workspace/research-2027/'
ARTICLE='/digital-biology/workspace/ai-pharma-infrastructure-2027/'
DEALS='/digital-biology/deals/analysis/ai-pharma-infrastructure-2027/?lang=zh'
JPM='/digital-biology/deals/analysis/jpm27/?lang=zh'

def read(name): return json.loads((DATA/name).read_text())
def link(label,url): return f'<a href="{h(url,quote=True)}">{h(label)}</a>'
def references(refs): return '<div class="refs">'+''.join(link(a,b) for a,b in refs)+'</div>'
def table(headers, rows, caption):
    return '<div class="table-scroll" role="region" aria-label="'+h(caption)+'" tabindex="0"><table><caption>'+h(caption)+'</caption><thead><tr>'+''.join('<th scope="col">'+h(x)+'</th>' for x in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join(('<th scope="row">' if i==0 else '<td>')+x+('</th>' if i==0 else '</td>') for i,x in enumerate(row))+'</tr>' for row in rows)+'</tbody></table></div>'

CSS='''body{margin:0;background:#f7f6f2;color:#1e3435;font:17px/1.8 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:1120px;margin:auto;padding:30px clamp(16px,4vw,50px) 70px}a{color:#166b69;text-underline-offset:3px;overflow-wrap:anywhere}a:focus-visible{outline:3px solid #ae6b32;outline-offset:3px}h1{font-size:clamp(30px,4.4vw,48px);line-height:1.24;letter-spacing:-.04em;margin:18px 0}h2{font-size:26px;margin:0 0 16px}h3{font-size:21px;line-height:1.5}p{margin:12px 0}header{border-bottom:1px solid #cbd5ce;padding-bottom:28px}.eyebrow,.meta{font-size:14px;color:#52716c}.lead{font-size:21px;max-width:52em}.toplinks,.toc{display:flex;flex-wrap:wrap;gap:12px 22px}.toc{margin:24px 0;padding:18px 0;border-bottom:1px solid #ccd7d1}.note{padding:18px 22px;background:#e8efeb;border-left:4px solid #2a7770}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:18px;margin:22px 0}.card{border:1px solid #cbd6cf;background:white;border-radius:12px;padding:23px}.pill{display:inline-block;font-size:13px;line-height:1.5;background:#e8f0e9;border-radius:20px;padding:5px 10px}.action{display:block;margin-top:15px;font-weight:650}section{margin:40px 0;scroll-margin-top:20px}.table-scroll{overflow-x:auto;max-width:100%;border:1px solid #c7d1ca;border-radius:8px}table{border-collapse:collapse;width:100%;min-width:690px;font-size:15px}th,td{text-align:left;vertical-align:top;padding:14px;border-bottom:1px solid #d6ded8}th{background:#edf2ed}caption{text-align:left;padding:12px;font-weight:600}td p{margin:6px 0}.refs{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:14px;margin-top:20px}.refs a{display:inline-block}.audit{background:white;border:1px solid #d0d9d3;border-radius:12px;padding:clamp(18px,3vw,30px)}.number{font-size:14px;color:#39766f;font-weight:700}.limit{font-size:15px;color:#5c655d}.question{border-top:1px solid #e0e6e1;padding-top:12px;font-weight:600}.essay-refs{display:flex;flex-wrap:wrap;gap:14px;font-size:14px}.essay-status{font-size:14px;color:#536f66}footer{font-size:14px;border-top:1px solid #cdd6ce;padding-top:20px;margin-top:40px}@media(max-width:600px){main{padding-top:18px}.lead{font-size:19px}section{margin:30px 0}.card{padding:18px}}'''

HUB_CSS = '''
h1, .card h3 { text-wrap:balance }
h2 { font-size:clamp(22px,3vw,26px); line-height:1.4 }
.toc { margin:0; padding:12px 0; gap:0 22px }
nav a { display:inline-flex; align-items:center; min-height:44px }
.cards { margin:14px 0; grid-template-columns:repeat(2,minmax(0,1fr)) }
.card h3 { margin:12px 0; font-size:clamp(20px,2vw,23px) }
.card .meta { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; margin:0 }
.card p:last-child { margin-bottom:0 }
.card .limit { border-top:1px solid #d6ded8; padding-top:10px; color:#455d58 }
.card > a { display:inline-flex; align-items:center; min-height:44px; font-size:15px }
@media(max-width:700px) {
  .cards { grid-template-columns:minmax(0,1fr); gap:14px }
  .toc { font-size:15px; gap:0 16px }
}
'''

def page(path,title,lead,body,reviewed='2027-01-02',metadata=''):
    target=SITE/path.strip('/')/'index.html';target.parent.mkdir(parents=True,exist_ok=True)
    is_hub = path == HUB
    nav = link('← Workspace','/digital-biology/workspace/')
    if not is_hub:
        nav += link('专题合集',HUB)
    nav += link('Deals','/digital-biology/deals/?lang=zh')
    label = '专题核查' if is_hub else '2027年1—2月 · 生命科学与AI制药 · 核查'
    back = link('返回目录','#catalog') if is_hub else link('返回专题合集',HUB)
    styles = CSS + HUB_CSS if is_hub else CSS
    html=f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{h(title)}</title><meta name="description" content="{h(lead,quote=True)}"><link rel="canonical" href="{ORIGIN}{path}"><link rel="icon" href="/favicon.svg"><style>{styles}</style></head><body><main id="main"><header><nav class="toplinks" aria-label="研究导航">{nav}</nav><p class="eyebrow">{label} {h(reviewed)}</p><h1>{h(title)}</h1><p class="lead">{h(lead)}</p>{metadata}</header>{body}<footer>保留原始发布日期与核查日期。来源事实、作者观点及本专题的分析分别记录。{back}</footer></main></body></html>'''
    target.write_text(html+'\n')


def research_card(entry):
    date = h(entry['date'])
    parts = [
        f'<article class="card" id="{h(entry["id"])}">',
        f'<p class="meta"><span class="pill">{h(entry["kind"])}</span><time datetime="{date}">{date}</time></p>',
        f'<h3>{link(entry["title"], entry["url"])}</h3>',
        f'<p>{h(entry["summary"])}</p>',
    ]
    if entry.get('status'):
        parts.append(f'<p class="limit">{h(entry["status"])}</p>')
    if entry.get('deals_url') and entry['deals_url'] != entry['url']:
        parts.append(link(entry['deals_label'], entry['deals_url']))
    if entry.get('replay_url'):
        parts.append(f'<a href="{h(entry["replay_url"])}" target="_blank" rel="noopener noreferrer">罕见病回放 ↗</a>')
    return ''.join(parts) + '</article>'


def render_hub():
    j = read('research-2027.json')
    groups = j['groups']
    cards = {key: [] for key in groups}
    for entry in j['entries']:
        cards[entry['group']].append(research_card(entry))

    body = '<nav id="catalog" class="toc" aria-label="本页目录">'
    body += ''.join(link(title, '#' + key) for key, title in groups.items())
    body += link('交叉研究框架', '#synthesis') + '</nav>'
    for key, title in groups.items():
        body += f'<section id="{h(key)}"><h2>{h(title)}</h2><div class="cards">'
        body += ''.join(cards[key]) + '</div></section>'
    body += '<section id="synthesis"><h2>交叉研究框架</h2>'
    body += table(['研究层面','交叉线索','判断焦点','下一证据'],
                  [[h(v) for v in row] for row in j['synthesis']], '跨文章研究框架')
    body += '<p class="note">收录在 AI 专题中的管线未必由 AI 设计。模型计算或实验提速，也不足以证明临床成功率或投资回报提高。</p></section>'
    body += '<section id="continuity"><h2>研究范围与更新方式</h2><p>' + h(j['maintenance']) + '</p>'
    body += '<p>JPM27 分别评估交易金额与战略意义。分析逐笔区分现金首付款和或有里程碑，核对地域与适应症权益，并结合买方的产品组合、靶点通路和下一项关键结果判断交易价值。</p></section>'
    page(HUB, j['title'], j['description'], body, j['reviewed'])


def render_article():
    j=read('ai-pharma-infrastructure-2027.json')
    body='<p class="note">'+h(j['access'])+'</p><nav class="toc" aria-label="十条判断">'+''.join(link(f'{s["number"]:02} {s["title"]}','#'+s['id']) for s in j['items'])+'</nav>'
    body+='<p>'+h(j['thesis'])+'</p>'
    for s in j['items']:
        body+=f'<section class="audit" id="{h(s["id"])}"><span class="number">{s["number"]:02} · {h(s["status"])}</span><h2>{h(s["title"])}</h2><h3>{h(s["claim"])}</h3>'+''.join('<p>'+h(p)+'</p>' for p in s['facts'])+'<p class="limit">证据边界：'+h(s['limits'])+'</p><p class="question">继续研究：'+h(s['question'])+'</p>'+references(s['references'])+'</section>'
    body+='<section id="integration"><h2>与E.265和JPM27如何连接</h2><p>用年度发现判断哪些产品能力正在变得可行，再用临床证据判断它们是否有用。JPM27交易进一步检验：买方究竟购买哪种权利、补哪段管线、承担什么风险，又为什么选择现在成交。</p>'+references([['E.265十项发现','/digital-biology/workspace/wanwu-e265/'],['AI制药价值分配分析',DEALS],['JPM27靶点与BD专题',JPM]])+'</section>'
    meta='<p class="meta">原题：《'+h(j['source_title'])+'》 · '+h(j['publisher'])+' · '+h(j['published'])+'</p>'
    page(ARTICLE,j['title'],'十条战略判断的证据核验与研究问题',body,j['reviewed'],meta)

def render_episode():
    j=read('wanwu-e265.json');e=j['episode']
    rows=[]
    for s in j['evidence_map']:
        papers=''.join('<p>'+link(a,b)+'</p>' for a,b in s['papers'])
        trials=''.join('<p>'+link(a,b)+'</p>' for a,b in s['trials']) or '无对应药物干预试验／不适用'
        rows.append([h(str(s['number'])+' · '+s['title']),papers,h(s['organization'])+'<br>'+trials,'<strong>'+h(s['mapping_status'])+'</strong><p>'+h(s['limits'])+'</p>'])
    body='<p class="note">'+h(j['transcript_access_summary'])+'</p>'
    body+='<nav class="toc" aria-label="本页目录">'+link('十项证据表','#evidence-map')+''.join(link(s['nav'],'#'+s['id']) for s in j['sections'])+link('剩余待核','#pending')+'</nav>'
    topic_rows=[[h(t),link(title,url),h(track)] for t,title,track,url in j['topics']]
    body+='<section id="topic-map"><h2>节目章节导航</h2>'+table(['时间','主题','研究方向'],topic_rows,'十项发现及两项备选')+'</section>'
    body+='<section id="evidence-map"><h2>逐项核对论文、公司与临床试验</h2><p>“独立主题匹配”表示论文或试验身份已经核实，但尚未确认是节目引用的对象。基础研究没有对应药企或临床试验时，保留“不适用”，不强行补齐。</p>'+table(['节目主题','论文或原始研究','公司与注册号','对应状态与局限'],rows,'十项发现证据对照表')+'</section>'
    body+='<p class="note">四条临床主线的患者群体、结果、交易权益与下一节点见'+link('E.265 Deals专题','/digital-biology/deals/analysis/wanwu-e265/?lang=zh')+'。本次补充INTerpath-001正式论文及2026-12-22优先审评公告；目标决定日期2027-06-28，尚非批准。</p>'
    body+=''.join(deal_essays._section(s) for s in j['sections'])
    body+='<section id="pending"><h2>剩余待核与下一验证节点</h2><ul>'+''.join('<li>'+h(p)+'</li>' for p in j['pending'])+'</ul><p>文稿补齐前，不把候选匹配升级成节目引文。科研侧继续看独立实验、外部验证和数据修订；临床侧看成熟结局、监管和持久性；商业侧看实际付款、权益和部署证据。</p>'+references([['融合AI制药产业展望',ARTICLE],['JPM27交易观察',JPM]])+'</section>'
    meta='<p class="meta">节目发布2026年12月29日07:00（北京时间） · 约90分钟 · '+link('小宇宙原集',e['url'])+' · '+link('Apple Podcasts简介',e['apple_url'])+'</p>'
    page('/digital-biology/workspace/wanwu-e265/','万物生长 E.265：十项发现的证据地图','从年度发现连接原始研究、临床项目与产业判断。',body,j['reviewed'],meta)

def main():
    render_hub();render_article();render_episode()
    print('Rendered research collection, article audit and episode evidence map.')

if __name__=='__main__':main()
