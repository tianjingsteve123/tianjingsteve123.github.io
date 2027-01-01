#!/usr/bin/env python3
"""Check completeness of the Chinese reading companion and its source mapping.

Usage
  python3 verify_server_coverage.py --fetch
  python3 verify_server_coverage.py server-deep.zh.md server-coverage.json guides-official.md faq-official.md
  python3 verify_server_coverage.py server-deep.zh.md server-coverage.json guides-official.md

No network traffic unless --fetch is specified. Downloaded sources remain in
memory. Files are checked byte-for-byte. A pass verifies coverage and version,
not scientific correctness. Requires only the Python standard library.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
FIXED = {
    'guide':('https://www.gstatic.com/alphafoldserver/app/app/components/learning/content/20250205-59521836-60cb-4b16-9b31-1d8a993487cc.md','2fdd3847949ce3de03a49f6467df9562a45c102340fbd1872eba7d6d6d1d75c3'),
    'faq':('https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md','d2d1cb134cff08b342c305baaeab5386633c7ba6d5e151ae44d5ba5d9605fe85')
}
EXPECTED_COUNTS = {"chapter":5, "subtitle":25, "media":12, "paragraph":202}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def digest(line):
    return sha256(line.encode('utf-8')).hexdigest()

def checked_lines(raw, info, name):
    lines = raw.decode('utf-8').splitlines()
    require(sha256(raw).hexdigest() == info['sha256'], name+' SHA-256 mismatch')
    require(len(raw)==info['bytes'] and len(lines)==info['lines'], name+' length mismatch')
    return lines

def check(args):
    meta = json.loads(args.coverage.read_text(encoding='utf-8'))
    require(meta['schema_version']==1, 'Unexpected schema version')
    doc = checked_lines(args.markdown.read_bytes(), meta['output'], 'Markdown')
    source = {}
    for key in ('guide','faq'):
        info = meta['sources'][key]
        url, expected = FIXED[key]
        require(info['asset_url']==url and info['sha256']==expected, key+' snapshot not recognized')
        path = getattr(args,key)
        if path:
            raw = path.read_bytes()
        elif args.fetch:
            with urlopen(url, timeout=30) as response:
                raw = response.read(1024*1024)
        elif key=='faq':
            continue
        else:
            raise ValueError('Supply the original Guide file or use --fetch')
        source[key] = checked_lines(raw,info,key)
    guide = source['guide']
    excluded = [row['line'] for row in meta['excluded_nonblank_lines']]
    require(excluded==[1,387,389], 'Unexpected exclusions')
    require(guide[0]=='<!-- linter off -->' and all('data:image/png;base64' in guide[n-1] for n in excluded[1:]), 'Invalid excluded line')
    expected = [i for i,s in enumerate(guide,1) if s.strip() and i not in excluded]
    rows = meta['records']
    require([r['line'] for r in rows]==expected, 'Missing, duplicate or unordered source lines')
    require(len(rows)==meta['count']==244, 'Incorrect number of records')
    require(Counter(r['kind'] for r in rows)==meta['counts']==EXPECTED_COUNTS,'Unexpected type counts')
    actual = [(i,m[1],m[2]) for i,s in enumerate(doc,1) if (m:=re.fullmatch(r'#{2,3} (G\d{3}) · (.+)',s))]
    require(actual==[(r['heading_line'],r['id'],r['topic']) for r in rows], 'Missing or incorrect Markdown headings')
    paragraphs = set()
    for row in rows:
        n = row['line']
        ident = f"G{n:03d}"
        s = guide[n-1]
        require(row['id']==ident and digest(s)==row['source_line_sha256'],ident+' source mismatch')
        if s.startswith('#'):
            section = n
            kind='chapter'
            m=re.search(r'\{(#[^}]+)\}',s)
            page='https://alphafoldserver.com/guides'+(m[1] if m else '')
        elif s.strip().startswith('**'):
            kind='subtitle'
        elif s.startswith('\\!'):
            kind='media'
        else:
            kind='paragraph'
        require(row['kind']==kind and row['guide_chapter_line']==section and row['guide_url']==page, ident+' type or chapter mismatch')
        require(row['paragraph_line']==row['heading_line']+2,ident+' offset mismatch')
        text = doc[row['paragraph_line']-1]
        require(digest(text)==row['paragraph_sha256'],ident+' paragraph mismatch')
        refs = [f"[原段 {ident}]({page})"]
        ranges=[]
        for start,end in row['faq_line_ranges']:
            require(1<=start<=end<=meta['sources']['faq']['lines'],ident+' invalid FAQ line')
            if 'faq' in source:
                require(any(s.strip() for s in source['faq'][start-1:end]),ident+' empty FAQ reference')
            ranges.append(str(start) if start==end else f"{start}–{end}")
        if ranges:
            refs.append("[FAQ 第 "+"、".join(ranges)+" 行](https://alphafoldserver.com/faq)")
        tail=" "+" · ".join(refs)
        require(text.endswith(tail), ident+' bad reference')
        body=text[:-len(tail)]
        require(len(body)>20 and body not in paragraphs and body.count('`')%2==0,ident+' duplicate or malformed annotation')
        require(re.findall(r'\]\((https?://[^)]+)\)',body)==row['evidence_urls'],ident+' link mismatch')
        paragraphs.add(body)
    print('OK | 244/244 | 202 paragraphs, list items or captions | 12 media | 25 subtitles | 5 chapters')
    print('Guide and Markdown SHA-256 verified. FAQ '+('SHA-256 verified.' if 'faq' in source else 'reference bounds only; supply FAQ or use --fetch to check bytes.'))

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter)
    cli.add_argument('markdown',type=Path,nargs='?',default=HERE/'server-deep.zh.md')
    cli.add_argument('coverage',type=Path,nargs='?',default=HERE/'server-coverage.json')
    cli.add_argument('guide',type=Path,nargs='?')
    cli.add_argument('faq',type=Path,nargs='?')
    cli.add_argument('--fetch',action='store_true',help='Fetch fixed official sources when files are not supplied.')
    try:
        check(cli.parse_args())
    except (ValueError,IndexError,KeyError,TypeError,OSError) as error:
        cli.exit(1,'FAILED | '+str(error)+'\n')

