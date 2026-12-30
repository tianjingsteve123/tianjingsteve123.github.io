"""Keep English permalinks and attach reviewed, local Chinese reading text."""
from html.parser import HTMLParser
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'editorial/digital-biology/deal-translations'


# Use the retained, reviewed observation in both languages. An edited sentence
# must be reviewed again before it can match a shorter presentation here.
BINDING_NOTES = {
    "The drug concentrates at sites of bone turnover. There is no antibody recognition site to map.":
        ("The drug concentrates at sites of bone turnover.", "药物在骨转换活跃的部位富集。"),
    "The drug acts directly on an enzyme. No antibody is involved.":
        ("The drug acts directly on an enzyme.", "药物直接作用于酶。"),
    "The drug acts at enzyme sites. No antibody is involved.":
        ("The drug acts at enzyme sites.", "药物作用于酶位点。"),
    "Each component acts on an enzyme. There is no antibody contact surface.":
        ("Each component acts on an enzyme.", "两种组分分别作用于酶。"),
    "This small molecule acts inside the receptor’s enzyme region. Antibody epitopes do not apply.":
        ("This small molecule acts inside the receptor’s enzyme region.", "这款小分子作用于受体的酶活性区域。"),
    "This local anesthetic acts on nerve channels. No antibody is involved.":
        ("This local anesthetic acts on nerve channels.", "这种局麻药作用于神经离子通道。"),
    "The filing gives no map of where PH033 contacts RAS. An antibody epitope is not the relevant measure here.":
        ("The filing gives no map of where PH033 contacts RAS.", "公告没有说明 PH033 在哪里与 RAS 接触。"),
    "An antibody epitope does not apply. The disclosures give no detailed binding-site data.":
        ("The disclosures give no detailed binding-site data.", "披露材料未提供详细结合位点数据。"),
    "An antibody epitope is inapplicable. Acoramidis binds TTR directly.":
        ("Acoramidis binds TTR directly.", "Acoramidis 直接结合 TTR。"),
    "The binding site is a region of RNA. Antibody epitopes do not apply here.":
        ("The binding site is a region of RNA.", "结合位点是一段 RNA。"),
    "Small molecules act at a receptor binding site. An antibody epitope is irrelevant here.":
        ("Small molecules act at a receptor binding site.", "小分子作用于受体结合位点。"),
}


def normalize(text):
    return re.sub(r'\s+', ' ', text).strip()


def catalog():
    result = {"Binding site": "结合位点", **dict(BINDING_NOTES.values())}
    common = {}
    for path in sorted(FOLDER.glob('*.json')):
        values = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(values, dict):
            raise ValueError(f'Expected an English to Chinese object in {path.name}')
        for source, translated in values.items():
            key = normalize(source)
            if not key or not isinstance(translated, str) or not translated.strip():
                raise ValueError(f'Empty translation in {path.name}')
            if key in result and result[key] != translated:
                raise ValueError(f'Conflicting translation for {key[:80]}')
            result[key] = translated
            if path.stem == 'common':
                common[key] = translated
    return result, common


class TextInventory(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.values = set()
        self.script = False
        self.script_text = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            self.script = dict(attrs).get('type') == 'application/json'
            self.script_text = []
        for name, value in attrs:
            if name in ('title', 'aria-label', 'placeholder', 'alt') and value:
                self.values.add(normalize(value))

    def handle_data(self, data):
        if self.script:
            self.script_text.append(data)
        else:
            self.values.add(normalize(data))

    def handle_endtag(self, tag):
        if tag == 'script' and self.script:
            def strings(value):
                if isinstance(value, str):
                    self.values.add(normalize(value))
                elif isinstance(value, dict):
                    for child in value.values():
                        strings(child)
                elif isinstance(value, list):
                    for child in value:
                        strings(child)
            strings(json.loads(''.join(self.script_text)))
            self.script = False


def decorate(page):
    values, common = catalog()
    inventory = TextInventory()
    inventory.feed(page)
    selected = {**common, **{key: value for key, value in values.items() if key in inventory.values}}
    for text in inventory.values:
        matched = re.fullmatch(r"(\d+) biotech investors (we follow|followed)", text)
        if matched:
            verb = "我们关注的" if matched[2] == "we follow" else "关注"
            selected[text] = f"{verb} {matched[1]} 家生物科技投资机构"
    payload = json.dumps(selected, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    control = '''<div class="deals-language" data-deals-language-control hidden translate="no">
<div class="deals-language-buttons" role="group" aria-label="Reading language / 阅读语言"><button type="button" data-deals-lang="zh" aria-pressed="false">中文</button><button type="button" data-deals-lang="en" aria-pressed="true">English</button></div>
<span data-deals-language-note role="status" aria-live="polite"></span></div>'''
    page = page.replace('<main id="main" tabindex="-1">', '<main id="main" tabindex="-1">' + control, 1)
    return page.replace('</body>', '<script type="application/json" data-deals-translations>' + payload + '</script></body>')
