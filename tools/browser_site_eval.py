"""Browser acceptance checks for the repaired entrances, using local site files only.

Mobile means Chromium viewport/touch emulation, not a physical iPhone or Safari.
Media tests cover the user's existing local Gallery recordings, never external music.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import threading
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'site'
RESULTS = []
WORKSPACE = '/digital-biology/workspace/'
TOPICS = ['多模型共折叠评估工作台', '行业研究专题｜生命科学与AI制药']
ROUTES = [
    '/', '/computer-science/', '/digital-biology/workspace/',
    '/digital-biology/workspace/research-2027/', '/digital-biology/courses/',
    '/digital-biology/archive/', '/digital-biology/workspace/cofold/',
    '/digital-biology/workspace/cofold/source/',
    '/digital-biology/workspace/cofold/af3-source/',
    '/digital-biology/deals/framework/', '/digital-biology/deals/analysis/unmet-needs/',
    '/research/imaging-notes/',
]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def result(name, passed, **details):
    RESULTS.append(dict(check=name, passed=bool(passed), **details))
    print(json.dumps(RESULTS[-1], ensure_ascii=False), flush=True)


def local_only(route):
    if urlsplit(route.request.url).hostname in ('127.0.0.1', 'localhost'):
        route.continue_()
    else:
        route.abort()


def inspect_page(page, path, width, javascript, origin):
    response = page.goto(origin + path, wait_until='domcontentloaded')
    page.wait_for_timeout(250)
    text = page.locator('main').inner_text()
    overflow = page.evaluate('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth')
    if path == WORKSPACE:
        content_ok = (page.locator('[data-workspace-topic] .project-title').all_inner_texts() == TOPICS
                      and page.locator('[data-workspace-topic]:visible').count() == 2)
    else:
        content_ok = len(text.strip()) > 350
    result(f'page:{path}:{width}:js={javascript}', response.status == 200 and content_ok and overflow <= 3,
           status=response.status, visible_characters=len(text.strip()), overflow_px=overflow)



def check_workspace(page, origin, width):
    snapshots = []
    for path in (WORKSPACE, '/#workspace'):
        page.goto(origin + path, wait_until='commit')
        page.wait_for_url(origin + WORKSPACE, wait_until='load', timeout=10000)
        directory = page.locator('[data-workspace-directory]')
        directory.wait_for(state='visible', timeout=5000)
        snapshots.append(directory.evaluate("""root => ({
          text: root.innerText,
          titles: [...root.querySelectorAll('.project-title')].map(a => a.innerText),
          links: [...root.querySelectorAll('a')].map(a => a.getAttribute('href')),
          layout: [...root.querySelectorAll('article, a')].map(el => {
            const {x, y, width, height} = el.getBoundingClientRect();
            return [x, y, width, height];
          })
        })"""))
    first, second = snapshots
    result(f'workspace-parity:{width}', first == second and first['titles'] == TOPICS
           and page.locator('main article:visible').count() == 5
           and page.locator('[data-project]:visible').evaluate_all(
               '(cards) => cards.map(c => c.dataset.project)') == ['rfd4', 'openmm', 'cardiac-eam']
           and page.locator('[data-project] .source:visible').count() == 3
           and page.locator('[data-project] video:visible').count() == 3
           and page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    for key in ('rfd4', 'openmm', 'cardiac-eam'):
        card = page.locator(f'[data-project="{key}"]')
        viewer = card.locator('.viewer').get_attribute('href')
        source = card.locator('.source').get_attribute('href')
        card.locator('.evidence').click()
        page.wait_for_url(origin + WORKSPACE + '#' + key)
        page.locator('.study-head').wait_for()
        result(f'workspace-study:{key}:{width}', viewer.startswith('/demos/')
               and source.startswith('https://github.com/tianjingsteve123/')
               and page.locator('.study-head .source').get_attribute('href') == source
               and page.locator('.study-head .viewer').get_attribute('href') == viewer)
        page.locator('.study-head .crumb a').click()
        card.wait_for()
    page.locator('.searchbtn').click()
    page.locator('[data-global]').fill('Pairformer')
    result(f'workspace-search:{width}',
           page.locator('#matches a[href="/digital-biology/pairformer-zh/"]').is_visible())
    page.keyboard.press('Escape')
    page.locator('[data-workspace-topic="industry-research"] .workspace-topic-primary').click()
    page.wait_for_url(origin + WORKSPACE + 'research-2027/')
    result(f'workspace-collection:{width}', page.locator('h1').inner_text() == TOPICS[1]
           and page.locator('main article:visible').count() == 8)


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(SITE)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    try:
        with sync_playwright() as pw:
            chrome = os.environ.get('SITE_EVAL_CHROME') or shutil.which('google-chrome')
            browser = pw.chromium.launch(headless=True, **({'executable_path': chrome} if chrome else {}))
            for width in (1440, 390):
                context = browser.new_context(java_script_enabled=False, viewport={'width': width, 'height': 900},
                                              is_mobile=width == 390, has_touch=width == 390)
                context.route('**/*', local_only)
                page = context.new_page()
                for path in ROUTES:
                    try:
                        inspect_page(page, path, width, False, origin)
                    except Exception as error:
                        result(f'page:{path}:{width}:js=False', False, error=str(error)[:600])
                context.close()

            for width in (1440, 390):
                context = browser.new_context(viewport={'width': width, 'height': 900},
                                              is_mobile=width == 390, has_touch=width == 390,
                                              reduced_motion='reduce')
                context.route('**/*', local_only)
                page = context.new_page()
                try:
                    check_workspace(page, origin, width)
                except Exception as error:
                    result(f'workspace:{width}', False, error=str(error)[:600])
                for path in ('/computer-science/', '/digital-biology/courses/', '/digital-biology/workspace/cofold/',
                             '/digital-biology/workspace/cofold/source/', '/digital-biology/workspace/cofold/af3-source/'):
                    try:
                        inspect_page(page, path, width, True, origin)
                        if path == '/computer-science/':
                            page.wait_for_selector('#report[data-day][data-feed]', timeout=20000)
                            result(f'cs-enhancement:{width}', page.locator('#report').get_attribute('data-static-day') is None)
                        elif path.endswith('/cofold/'):
                            page.wait_for_selector('#pair-shell', state='visible', timeout=20000)
                            result(f'cofold-enhancement:{width}', not page.locator('#static-overview').is_visible())
                        elif path.endswith('/courses/'):
                            result(f'course-direct-link:{width}', page.locator('a[href="/digital-biology/course/"]').count() > 0
                                   and len(page.locator('#current-course').inner_text()) > 100)
                        else:
                            page.wait_for_selector('#results button', timeout=20000)
                            page.wait_for_function('document.querySelector("#source-status").textContent === ""', timeout=20000)
                            result(f'source-enhancement:{path}:{width}', page.locator('#detail .code-line').count() > 20
                                   and page.locator('#query').is_enabled())
                    except Exception as error:
                        result(f'enhancement:{path}:{width}', False, error=str(error)[:600])
                context.close()

            context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
            context.route('**/*', local_only)
            page = context.new_page()
            page.route('**/computer-science/daily/*.json', lambda route: route.abort())
            page.goto(origin + '/computer-science/', wait_until='domcontentloaded')
            page.wait_for_timeout(1200)
            result('cs-fetch-failure-keeps-published-edition',
                   page.locator('#report[data-static-day]').count() == 1 and len(page.locator('#report').inner_text()) > 1000)
            page.route('**/digital-biology/course/current.json', lambda route: route.abort())
            page.goto(origin + '/digital-biology/courses/', wait_until='domcontentloaded')
            page.wait_for_timeout(500)
            result('course-fetch-failure-keeps-direct-lesson',
                   page.locator('#current-course a[href*="/course/lessons/"]').count() == 1)
            for name in ('source', 'af3-source'):
                path = f'/digital-biology/workspace/cofold/{name}/'
                page.route('**' + path + 'manifest.json', lambda route: route.abort())
                page.goto(origin + path, wait_until='domcontentloaded')
                page.wait_for_function('document.querySelector("#source-status").textContent.includes("加载失败")', timeout=10000)
                result(f'{name}-index-failure-keeps-static-source', page.locator('#detail .code-line').count() > 20)
                page.unroute('**' + path + 'manifest.json')
                page.route('**' + path + 'files/*.json', lambda route: route.abort())
                page.goto(origin + path, wait_until='domcontentloaded')
                page.wait_for_function('document.querySelector("#source-status").textContent.includes("读取失败")', timeout=10000)
                result(f'{name}-file-failure-keeps-static-source', page.locator('#detail .code-line').count() > 20)
            context.close()

            context = browser.new_context(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce')
            context.route('**/*', local_only)
            page = context.new_page()
            page.goto(origin + '/#guangzhou-drone-show', wait_until='domcontentloaded')
            photo = page.locator('#guangzhou-drone-show a[href$="guitarist.jpg"]')
            photo.click()
            page.wait_for_selector('#photo-viewer[open]', timeout=10000)
            result('gallery-drone-photo-opens', page.locator('#photo-viewer[open]').count() == 1)
            page.keyboard.press('Escape')
            result('gallery-photo-escape-restores-focus', photo.evaluate('(el) => el === document.activeElement'))
            page.goto(origin + '/#a-few-songs-i-sang', wait_until='domcontentloaded')
            recordings = page.locator('video[data-gallery-recording]')
            result('gallery-has-two-user-recordings', recordings.count() == 2)
            for index in range(recordings.count()):
                recording = recordings.nth(index)
                try:
                    recording.scroll_into_view_if_needed()
                    # Invoke native media playback; mute to avoid headless autoplay policy differences.
                    recording.evaluate('(video) => { video.muted = true; return video.play(); }')
                    page.wait_for_function('(i) => document.querySelectorAll("video[data-gallery-recording]")[i].currentTime > 0.15', arg=index, timeout=20000)
                    state = recording.evaluate('(video) => ({seconds: video.currentTime, width: video.videoWidth, error: video.error?.code ?? null, source: new URL(video.currentSrc).pathname})')
                    recording.evaluate('(video) => video.pause()')
                    result(f'gallery-recording-{index+1}-decodes-and-advances', state['width'] > 0 and state['error'] is None, **state)
                except Exception as error:
                    result(f'gallery-recording-{index+1}-decodes-and-advances', False, error=str(error)[:600])
            context.close()
            browser.close()
    finally:
        server.shutdown()
        Path('site-eval-results.json').write_text(json.dumps({'checks': RESULTS,
            'scope': 'Local built artifact; Chromium desktop and mobile emulation. External network blocked. No physical-device, audio-listening, or search-index verification.'}, ensure_ascii=False, indent=2) + '\n')
    failures = sum(not item['passed'] for item in RESULTS)
    print(f'Browser evaluation: {len(RESULTS)-failures}/{len(RESULTS)} checks passed.')
    raise SystemExit(bool(failures))


if __name__ == '__main__':
    main()
