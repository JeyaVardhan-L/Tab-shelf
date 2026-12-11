// Ctrl+K: find any kept page or run any action from the keyboard.
import { h, glyph, tile, wordsOf, pref } from './ui.js';

export function palette({ pages = () => [], open, actions = [] }) {
  const go = (name) => () => { location.href = name; };
  const always = [
    { icon: 'shelf', label: 'Go to Shelf', run: go('shelf.html') },
    { icon: 'archive', label: 'Show archived pages', run: go('shelf.html#archived') },
    { icon: 'gear', label: 'Go to Settings', run: go('settings.html') }
  ];
  const launch = () => {
    if (document.querySelector('dialog[open]')) return;
    let at = 0;
    let rows = [];
    const list = h('div', { class: 'hits', role: 'listbox' });
    const input = h('input', { class: 'field', type: 'text', placeholder: 'Find a page or an action', 'aria-label': 'Find a page or an action', spellcheck: false });
    const d = h('dialog', { class: 'palette' }, h('div', { class: 'seek' }, glyph('search'), input, h('kbd', {}, 'Esc')), list);
    const run = (r, how) => { d.close(); r.page ? open(r.page, how) : r.run(); };
    const mark = () => {
      at = Math.max(0, Math.min(at, rows.length - 1));
      rows.forEach((r, i) => r.el.setAttribute('aria-selected', String(i === at)));
      rows[at]?.el.scrollIntoView({ block: 'nearest' });
    };
    const draw = () => {
      const words = wordsOf(input.value);
      const acts = [...actions, ...always].filter((a) => words.every((w) => a.label.toLowerCase().includes(w)));
      const hits = open ? pages().filter((p) => words.every((w) => p.find.includes(w))).sort((a, b) => !!a.buried - !!b.buried || b.lastSaved - a.lastSaved).slice(0, words.length ? 30 : 6) : [];
      rows = [];
      const add = (r, kids) => { r.el = h('div', { class: 'hit', role: 'option', onclick: (e) => run(r, e.ctrlKey ? { behind: true } : {}) }, kids); rows.push(r); return r.el; };
      const pageRows = hits.map((p) => add({ page: p }, [tile(p.url), h('div', {}, h('b', { class: 'cut' }, p.title), h('small', { class: 'cut' }, p.host + (p.buried ? ' · archived' : '')))]));
      const actRows = acts.map((a) => add({ run: a.run }, [h('span', { class: 'tile' }, glyph(a.icon)), h('div', {}, h('b', { class: 'cut' }, a.label))]));
      list.replaceChildren(...(pageRows.length ? [h('div', { class: 'caption' }, words.length ? 'Pages' : 'Recent'), ...pageRows] : []), ...(actRows.length ? [h('div', { class: 'caption' }, 'Actions'), ...actRows] : []),
        ...(rows.length ? [] : [h('div', { class: 'empty', style: 'padding:40px' }, 'Nothing matches.')]));
      mark();
    };
    input.addEventListener('input', () => { at = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at += e.key === 'ArrowDown' ? 1 : -1; mark(); }
      if (e.key === 'Enter' && rows[at]) { e.preventDefault(); run(rows[at], e.ctrlKey ? { behind: true } : {}); }
    });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    draw();
    d.showModal();
    input.focus();
  };
  document.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); launch(); } });
  window.addEventListener('palette', launch);
}
