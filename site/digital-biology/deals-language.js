/* Reviewed local reading text. Source URLs, payloads and financial data remain intact. */
(() => {
  const control = document.querySelector('[data-deals-language-control]');
  const source = document.querySelector('[data-deals-translations]');
  if (!control || !source) return;
  let translations;
  try { translations = JSON.parse(source.textContent); } catch (_) { return; }
  const storageKey = 'digital-biology-deals-language';
  const originals = new WeakMap();
  const attributeOriginals = new WeakMap();
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  const allowed = new Set(['zh', 'en']);
  let selected = 'en';
  let updating = false;
  const translate = value => {
    const key = normalize(value);
    if (Object.prototype.hasOwnProperty.call(translations, key)) {
      return value === key ? translations[key] : value.replace(/\S(?:[\s\S]*\S)?/, () => translations[key]);
    }
    let match = key.match(/^Showing (\d+) of (\d+) cases$/);
    if (match) return `显示 ${match[2]} 条中的 ${match[1]} 条`;
    match = key.match(/^Download CSV of (\d+) filtered cases$/);
    if (match) return `下载筛选出的 ${match[1]} 条交易 CSV`;
    match = key.match(/^(\d+) cases?$/);
    if (match) return `${match[1]} 条`;
    match = key.match(/^Read all (\d+) cases?$/);
    if (match) return `阅读全部 ${match[1]} 条交易`;
    match = key.match(/^All published dates \((\d+)\)$/);
    if (match) return `全部发布日期（${match[1]}）`;
    return value;
  };
  const excluded = element => !element || element.closest('script,style,code,pre,[translate="no"],[data-deals-language-control]');
  const apply = () => {
    if (updating) return;
    updating = true;
    observer.disconnect();
    let missing = false;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (excluded(parent)) continue;
      const current = node.nodeValue;
      const stored = originals.get(node);
      // Renderers can replace a node's value between language switches.
      const original = stored && (current === stored.en || current === stored.zh) ? stored.en : current;
      const translated = translate(original);
      originals.set(node, {en: original, zh: translated});
      if (selected === 'zh' && translated === original && /[A-Za-z]/.test(original) && normalize(original).split(' ').length > 16 && parent.closest('p,li,td,dd')) missing = true;
      const next = selected === 'zh' ? translated : original;
      if (next !== current) node.nodeValue = next;
    }
    document.querySelectorAll('[aria-label],[title],[placeholder],[alt]').forEach(element => {
      if (excluded(element)) return;
      let values = attributeOriginals.get(element);
      if (!values) { values = {}; attributeOriginals.set(element, values); }
      ['aria-label', 'title', 'placeholder', 'alt'].forEach(name => {
        if (!element.hasAttribute(name)) return;
        const current = element.getAttribute(name);
        const stored = values[name];
        const original = stored && (current === stored.en || current === stored.zh) ? stored.en : current;
        const translated = translate(original);
        values[name] = {en: original, zh: translated};
        const next = selected === 'zh' ? translated : original;
        if (next !== current) element.setAttribute(name, next);
      });
    });
    document.documentElement.lang = selected === 'zh' ? 'zh-CN' : 'en';
    document.documentElement.dataset.dealsLanguage = selected;
    control.querySelectorAll('[data-deals-lang]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.dealsLang === selected)));
    const note = control.querySelector('[data-deals-language-note]');
    note.textContent = selected === 'zh' && missing ? '部分内容保留英文原文' : '';
    observer.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['aria-label', 'title', 'placeholder', 'alt']});
    updating = false;
  };
  const observer = new MutationObserver(apply);
  const choose = value => {
    if (!allowed.has(value)) return;
    selected = value;
    // Keep shared language links consistent with a manual switch and a reload.
    const url = new URL(location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', value);
      history.replaceState(history.state, '', url);
    }
    try { localStorage.setItem(storageKey, value); } catch (_) { /* The switch still works without storage. */ }
    apply();
    document.dispatchEvent(new CustomEvent('dealslanguagechange', {detail:{language:value}}));
  };
  control.addEventListener('click', event => {
    const button = event.target.closest('[data-deals-lang]');
    if (button) choose(button.dataset.dealsLang);
  });
  let remembered;
  try { remembered = localStorage.getItem(storageKey); } catch (_) { /* Use the explicit URL or browser preference. */ }
  const parameter = new URLSearchParams(location.search).get('lang');
  selected = allowed.has(parameter) ? parameter : allowed.has(remembered) ? remembered : /^zh(?:-|$)/i.test(navigator.language) ? 'zh' : 'en';
  if (allowed.has(parameter)) { try { localStorage.setItem(storageKey, parameter); } catch (_) {} }
  window.DealsLanguage = {translate: value => selected === 'zh' ? translate(value) : value, language: () => selected};
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (allowed.has(saved) && !new URLSearchParams(location.search).has('lang')) selected = saved;
    } catch (_) {}
    apply();
  });
  control.hidden = false;
  apply();
})();
