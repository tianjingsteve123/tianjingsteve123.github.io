"""Check readable publication data and enhancement failures, without network."""
from copy import deepcopy
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest

from render_computer_science_static import ROOT, START, END, render_report, update


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
        self.tags = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.append(attrs['id'])
            self.tags[attrs['id']] = attrs
        if tag == 'a':
            self.links.append(attrs.get('href'))


class ComputerScienceStaticTests(unittest.TestCase):
    def setUp(self):
        self.day = json.loads((ROOT / 'issues.json').read_text())[0]
        self.data = json.loads((ROOT / 'daily' / (self.day + '.json')).read_text())
        self.page = (ROOT / 'index.html').read_text()

    def test_latest_edition_is_visible_with_all_story_text_and_sources(self):
        parser = Page()
        parser.feed(self.page)
        self.assertNotIn('hidden', parser.tags['daily'])
        self.assertEqual(parser.tags['report']['data-static-day'], self.day)
        self.assertEqual(len(parser.ids), len(set(parser.ids)))
        report = self.page.split(START)[1].split(END)[0]
        self.assertIn(self.data['cutoff'], report)
        text = unescape(report)
        for group in self.data['communities']:
            for article in group['articles']:
                self.assertIn(article['title'], text)
                self.assertIn(article['body'], text)
                self.assertIn(article['implication'], text)
                for _, url in article['refs']:
                    self.assertIn(url, parser.links)
                for label, value in article.get('chart', {}).get('rows', []):
                    self.assertIn(str(label), text)
                    self.assertIn(str(value), text)
        self.assertIn('property="og:description"', self.page)

    def test_rerender_is_idempotent_and_advances_with_source_index(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'daily').mkdir()
            for name in ('index.html', 'app.js', 'static-daily.css', 'issues.json'):
                shutil.copyfile(ROOT / name, root / name)
            (root / 'daily' / (self.day + '.json')).write_text(json.dumps(self.data))
            update(root)
            self.assertEqual((root / 'index.html').read_text(), self.page)
            future = deepcopy(self.data)
            future.update(date='2099-01-01', cutoff='2099-01-01 08:25', lead='A new published edition.')
            (root / 'issues.json').write_text(json.dumps(['2099-01-01', self.day]))
            (root / 'daily/2099-01-01.json').write_text(json.dumps(future))
            update(root)
            text = (root / 'index.html').read_text()
            self.assertIn('data-static-day="2099-01-01"', text)
            self.assertIn('2099-01-01 08:25 UTC+8', text)
            self.assertIn('content="Inference Daily · 2099-01-01. A new published edition."', text)

    def test_source_text_is_escaped_and_links_are_validated(self):
        data = deepcopy(self.data)
        data['communities'][0]['articles'][0]['body'] = '<script>alert("x")</script>'
        html = render_report(data)
        self.assertNotIn('<script>', html)
        self.assertIn('&lt;script&gt;', html)
        data['communities'][0]['articles'][0]['refs'] = [['bad', 'javascript:alert(1)']]
        with self.assertRaisesRegex(ValueError, 'Invalid source URL'):
            render_report(data)

    @unittest.skipUnless(shutil.which('node'), 'Node is needed to exercise the actual reader function')
    def test_fetch_failure_keeps_content_and_same_date_feeds_are_distinct(self):
        script = r'''
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[1],'utf8');
const functions=source.slice(source.indexOf('function briefStatus('),source.indexOf('\nconst parts=['));
function node(extra={}){return {textContent:'',innerHTML:'',hidden:false,disabled:true,dataset:{},children:[],
  append(x){this.children.push(x)},querySelector(){return {}},querySelectorAll(){return []},...extra};}
function environment(){
  const nodes={report:node({innerHTML:'published evidence',dataset:{staticDay:'2027-01-02'}}),
    daily:node({dataset:{feed:'daily'}}),issueDate:node(),briefStatus:node(),dailyLabel:node(),issueTitle:node(),'rr-daily-links':node()};
  const ctx={document:{title:'',createElement:()=>node()},$:id=>nodes[id],route(){},routeNumber:1,
    briefs:{daily:{title:'Inference Daily',label:'Model serving'},training:{title:'Training Daily',label:'Training'}},
    dateLabel:d=>d,firstDeveloperIssue:'2026-12-17',indexIssue(){},pairRanks(){},goTo(){},benchmarkId:'aa-lmarena-tracker',
    dailyHTML:(feed,data)=>feed+':'+data.lead,issueDates:async()=>['2027-01-02'],readIssue:async()=>({lead:'enhanced evidence'})};
  vm.createContext(ctx);vm.runInContext(functions,ctx);return {ctx,nodes};
}
(async()=>{
  for(const failed of ['issueDates','readIssue']){
    const {ctx,nodes}=environment();ctx[failed]=async()=>{throw Error('offline')};
    await ctx.renderIssue('daily','','',1);
    assert.equal(nodes.report.innerHTML,'published evidence');
    assert.equal(nodes.report.dataset.staticDay,'2027-01-02');
    assert.match(nodes.briefStatus.textContent,/Showing Inference Daily from 2027-01-02/);
    assert.equal(nodes.briefStatus.children.length,1);
  }
  const {ctx,nodes}=environment();
  await ctx.renderIssue('daily','','',1);
  assert.equal(nodes.report.innerHTML,'daily:enhanced evidence');
  assert.equal(nodes.report.dataset.staticDay,undefined);
  assert.equal(nodes.briefStatus.hidden,true);
  await ctx.renderIssue('training','2027-01-02','',1);
  assert.equal(nodes.report.innerHTML,'training:enhanced evidence');
  assert.equal(nodes.report.dataset.feed,'training');
  ctx.readIssue=async()=>{throw Error('offline')};
  await ctx.renderIssue('daily','2027-01-02','',1);
  assert.equal(nodes.report.innerHTML,'training:enhanced evidence');
  assert.match(nodes.briefStatus.textContent,/Showing Training Daily/);
})().catch(error=>{console.error(error);process.exitCode=1;});
'''
        result = subprocess.run(['node', '-e', script, str(ROOT / 'app.js')], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
