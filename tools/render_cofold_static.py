"""Keep the cofold workbench and source atlases readable before JavaScript runs.

Uses the same versioned JSON snapshots as the interactive readers. Only named
HTML slots and preview metadata are updated; interaction markup is preserved.
Run during publication after refreshing snapshots, or use --check in reviews.
"""
from argparse import ArgumentParser
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'site/digital-biology/workspace/cofold'
ORIGIN = 'https://tianjingsteve123.github.io/digital-biology/workspace/cofold/'
REVIEWED = '2027-01-02'


def read(path):
    return json.loads(path.read_text())


def anchor(text, href, attrs=''):
    return f'<a href="{escape(href, quote=True)}"{attrs}>{escape(str(text))}</a>'


def block(text, name, content, initial):
    start, end = f'<!-- static:{name} -->', f'<!-- /static:{name} -->'
    replacement = f'{start}\n{content}\n{end}'
    if start in text:
        pattern = re.escape(start) + r'.*?' + re.escape(end)
        text, count = re.subn(pattern, lambda _: replacement, text, flags=re.S)
        if count != 1:
            raise ValueError(f'Expected one {name} slot')
        return text
    if text.count(initial) != 1:
        raise ValueError(f'Initial slot missing or ambiguous: {name}')
    return text.replace(initial, replacement)


def metadata(text, title, description, url, stylesheet):
    for name, value, attribute in [
        ('description', description, 'name'),
        ('og:title', title, 'property'),
        ('og:description', description, 'property'),
        ('og:type', 'website', 'property'),
        ('og:url', url, 'property'),
        ('twitter:card', 'summary', 'name'),
    ]:
        tag = f'<meta {attribute}="{name}" content="{escape(value, quote=True)}">'
        pattern = rf'<meta {attribute}="{re.escape(name)}"[^>]*>'
        if re.search(pattern, text):
            text = re.sub(pattern, lambda _: tag, text)
        else:
            text = text.replace('</head>', tag + '\n</head>')
    canonical = f'<link rel="canonical" href="{url}">'
    if re.search(r'<link rel="canonical"[^>]*>', text):
        text = re.sub(r'<link rel="canonical"[^>]*>', lambda _: canonical, text)
    else:
        text = text.replace('</head>', canonical + '\n</head>')
    css = f'<link rel="stylesheet" href="{stylesheet}">'
    if css not in text:
        text = text.replace('</head>', css + '\n</head>')
    return text


def table(headers, rows, label):
    return (f'<div class="table-scroll" tabindex="0" role="region" aria-label="{escape(label)}">'
            '<table><caption>' + escape(label) + '</caption><thead><tr>'
            + ''.join('<th scope="col">' + escape(x) + '</th>' for x in headers)
            + '</tr></thead><tbody>'
            + ''.join('<tr>' + ''.join(('<th scope="row">' if i == 0 else '<td>')
                      + str(cell) + ('</th>' if i == 0 else '</td>')
                      for i, cell in enumerate(row)) + '</tr>' for row in rows)
            + '</tbody></table></div>')


def benchmark_snapshot(arena, fold, cases):
    tracking = arena['tracking']
    a, b = (arena['models'].index(name) for name in ('ofold_high', 'opendde2'))
    pairs = [(r['msa'][a], r['msa'][b]) for r in arena['rows']
             if r['msa'][a] is not None and r['msa'][b] is not None]
    both = sum(x >= .49 and y >= .49 for x, y in pairs)
    only_a = sum(x >= .49 and y < .49 for x, y in pairs)
    only_b = sum(x < .49 and y >= .49 for x, y in pairs)
    neither = sum(x < .49 and y < .49 for x, y in pairs)
    ranking = table(['模型 / 家族代表', '平均 DockQ', '目标数', 'DockQ ≥ 0.49'], [
        [escape(r['name']), f'{r["mean_dockq"]:.4f}', r['n'], f'{r["success_0.49"]:.1%}']
        for r in tracking['rows']], 'CoFold Arena · 共享MSA · 默认前五')
    tasks = table(['任务', '共同可评分界面', '阈值'], [
        [escape(t['label']), t['shared'], escape(t['metric'])] for t in fold['tasks']],
        'FoldBench v1 · 五模型共同可评分子集')
    case_links = ' · '.join(anchor(c['id'] + ' ' + c['label'],
                           'https://www.rcsb.org/structure/' + c['id'])
                           for c in cases['cases'])
    return f'''<section id="static-overview" class="static-snapshot" aria-label="基准结果与阅读入口">
<p class="snapshot-meta">数据核查 <time datetime="{escape(tracking['checked'])}">{escape(tracking['checked'])}</time> · Arena更新 {escape(tracking['updated'])} · 本地结果快照，未重新运行模型</p>
<h2>先看分母，再看第二个模型增加了什么</h2>
<p>在共享MSA、DockQ ≥ 0.49的 {len(pairs)} 个共同目标中，OFold-High与OpenDDE-v2共同达标 {both} 个，仅前者达标 {only_a} 个，仅后者达标 {only_b} 个，均未达标 {neither} 个。加入第二模型的事后并集是 {both + only_a + only_b}/{len(pairs)}；它不等于部署时已能选出正确模型的成功率。</p>
{ranking}
<p>榜单按模型家族取代表，窗口为 {escape(tracking['window'][0])}—{escape(tracking['window'][1])}。各模型训练截止、输入处理与缺测情况仍需分开检查。{anchor('Arena原始方法', arena['methodology_url'])} · {anchor('本页JSON快照', 'data/arena.json')}</p>
<h3>FoldBench的六种任务不能混成一个分数</h3>
{tasks}
<p>{escape(fold['sampling_unit'])} 配对只保留共同可评分界面，可能偏向容易评分的案例；论文版本、输入与指标均不与Arena直接混合。{anchor('原论文与补充材料', fold['paper'])} · {anchor('逐任务结果快照', 'data/foldbench.json')}</p>
<h3>结构与采样预算</h3>
<p>结构库收录 {len(cases['cases'])} 个实验坐标案例，核查日期 {escape(cases['verified'])}；不是模型预测成功案例集。{case_links}</p>
<p>Seeds、每seed的diffusion samples与trunk passes是不同预算。默认5 seeds × 5 samples产生25个候选；按10次主干前向计数，共50次主干调用。官方AF3的10次额外recycles则是每seed 11次前向。这里计算调用次数，不推算未经实测的耗时与准确率。</p>
<nav class="snapshot-reading" aria-label="中英文静态阅读入口">{anchor('中文课程路线', 'learn/')} {anchor('English learning routes', 'learn-en/')} {anchor('评估方法与分母', 'evaluation/')} {anchor('Evaluation in English', 'evaluation-en/')} {anchor('OpenFold3源码与注释', 'source/')} {anchor('官方AF3源码与注释', 'af3-source/')}</nav>
<p class="snapshot-meta">交互面板就绪后显示同一快照的筛选与逐例对比。脚本不可用或数据加载失败时，上述结果与阅读入口仍可使用。</p>
</section>'''


def render_workbench():
    path = PUBLIC / 'index.html'
    text = path.read_text()
    snapshot = benchmark_snapshot(read(PUBLIC / 'data/arena.json'),
                                  read(PUBLIC / 'data/foldbench.json'),
                                  read(PUBLIC / 'data/cases.json'))
    text = block(text, 'benchmark', snapshot + '\n<div id="pair-error" role="alert" hidden></div>',
                 '<div id="pair-error" role="alert" hidden></div>')
    text = text.replace('<noscript>互动图表和三维结构需要启用 JavaScript。</noscript>',
                        '<noscript><p class="static-noscript">当前显示可直接阅读的结果快照；筛选、三维旋转和预算滑块需要JavaScript。课程与原始来源链接不受影响。</p></noscript>')
    return path, metadata(text, '多模型共折叠评估工作台 · Tianjing',
                          'CoFold Arena与FoldBench的静态结果、共同分母和逐例模型对比；附实验结构、采样预算及中英文源码课程。',
                          ORIGIN, 'static.css')


def source_code(fn):
    source = fn['source'].rstrip('\n')
    first = fn['end'] - len(source.splitlines()) + 1
    return ('<details class="panel" open><summary>固定版本函数源码 · 保留行号</summary>'
            '<div class="code-list" tabindex="0" aria-label="带行号的源码">'
            + ''.join(f'<div class="code-line" id="L{n}"><a href="#L{n}">{n}</a><code>{escape(line)}</code></div>'
                      for n, line in enumerate(source.splitlines(), first))
            + '</div></details>')


def source_detail(manifest, row, fn):
    annotation = fn.get('annotation') or {}
    code_url = manifest['repo'] + '/blob/' + manifest['commit'] + '/' + row['path']
    content = (f'<p class="crumb">{escape(row["path"])}</p><h2>{escape(fn["qualname"])}</h2>'
               f'<p class="source-note">静态阅读入口 · L{fn["line"]}–{fn["end"]} · '
               + anchor('在原仓库阅读固定版本', code_url + '#L' + str(fn['line'])) + '</p>'
               '<pre class="signature"><code>' + escape(fn['signature']) + '</code></pre>')
    content += '<section class="explanation"><span class="tag">机制注释 · 与固定源码对应</span>'
    for key in ('explanation', 'scientific_role'):
        if annotation.get(key):
            content += '<p>' + escape(annotation[key]) + '</p>'
    for key, title in [('inputs', '输入约定'), ('outputs', '输出与状态'), ('flow', '执行过程'), ('pitfalls', '解读边界')]:
        items = annotation.get(key, [])
        if isinstance(items, str):
            items = [items]
        if items:
            content += '<h3>' + title + '</h3><ul>' + ''.join('<li>' + escape(item) + '</li>' for item in items) + '</ul>'
    content += '</section><p class="source-note">代码阅读与静态注释不代表运行验证；完整文件包含的版权说明与许可见原仓库。左侧目录可直接打开固定版本文件，启用脚本后可在本站筛选与逐函数阅读。</p>'
    content += source_code(fn)
    return content


def render_source(directory, symbol):
    folder = PUBLIC / directory
    manifest = read(folder / 'manifest.json')
    file = next(f for f in manifest['files'] if f['path'] == manifest['defaultFile'])
    row = read(folder / 'files' / (file['id'] + '.json'))
    fn = next(f for f in row['functions'] if f['qualname'] == symbol)
    text = (folder / 'index.html').read_text()
    revision = (anchor(manifest['commit'][:12], manifest['repo'] + '/tree/' + manifest['commit'])
                + f' · {manifest["stats"]["files"]} 个文件 · {manifest["stats"]["functions"]} 个函数 · '
                f'{manifest["stats"]["annotated"]} 个机制注释 · 静态阅读版更新 <time datetime="{REVIEWED}">{REVIEWED}</time>')
    text = block(text, 'revision', revision, '正在加载版本信息…')
    file_links = '<ul class="static-file-index">' + ''.join(
        '<li>' + anchor(f['path'], manifest['repo'] + '/blob/' + manifest['commit'] + '/' + f['path'],
                        f' data-file="{escape(f["path"], quote=True)}"')
        + f'<small>{f["lines"]} 行 · {f["functions"]} 函数</small></li>' for f in manifest['files']) + '</ul>'
    if '<!-- static:file-index -->' not in text:
        text = text.replace('<div id="results"></div>', '<div id="results"><!-- initial-files --></div>')
    text = block(text, 'file-index', file_links, '<!-- initial-files -->')
    text = block(text, 'source-detail', source_detail(manifest, row, fn), '<p>选择一个入口开始阅读。</p>')
    if 'id="source-status"' not in text:
        text = text.replace('<div class="source-layout">', '<p id="source-status" class="static-source-status" role="status" aria-live="polite"></p>\n<div class="source-layout">')
    text = re.sub(r'(<p id="result-count" role="status">).*?(</p>)',
                  lambda m: m.group(1) + f'固定版本目录 · {manifest["stats"]["files"]} 个文件' + m.group(2), text)
    def route(match):
        kind, value, label = match.groups()
        path, _, name = value.partition(':') if kind == 'key' else (value, '', '')
        sym = next((s for s in manifest['symbols'] if s['key'] == value), None) if kind == 'key' else None
        url = manifest['repo'] + '/blob/' + manifest['commit'] + '/' + path + (f'#L{sym["line"]}' if sym else '')
        return anchor(label, url, f' data-{kind}="{escape(value, quote=True)}"')
    text = re.sub(r'<button data-(key|file)="([^"]+)">([^<]+)</button>', route, text)
    text = re.sub(r'<(input|select)([^>]*\bid="(?:query|group|mode)"[^>]*)>',
                  lambda m: m.group(0) if ' disabled' in m.group(0) else '<' + m.group(1) + m.group(2) + ' disabled>', text)
    text = re.sub(r'<noscript>.*?</noscript>', '<noscript><p class="static-noscript">当前显示固定版本文件目录、机制注释与函数源码。可直接打开原仓库链接；本站搜索与交互导航需要JavaScript。</p></noscript>', text, flags=re.S)
    description = f'{manifest["title"]}固定版本源码：{manifest["stats"]["files"]}个文件、{manifest["stats"]["functions"]}个函数，附调用入口、机制注释与可直接阅读的源码。'
    return folder / 'index.html', metadata(text, manifest['title'] + ' 源码浏览器 · Tianjing', description,
                                         ORIGIN + directory + '/', '../static.css')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Fail if generated slots are stale')
    args = parser.parse_args()
    changed = []
    for path, text in [render_workbench(), render_source('source', 'OpenFold3.run_trunk'),
                       render_source('af3-source', 'Model.__call__')]:
        if path.read_text() != text:
            changed.append(str(path.relative_to(ROOT)))
            if not args.check:
                path.write_text(text)
    if args.check and changed:
        raise SystemExit('Refresh cofold static content: ' + ', '.join(changed))
    print(f'Cofold static reading pages: {len(changed)} updated; snapshots and source revisions retained.')


if __name__ == '__main__':
    main()
