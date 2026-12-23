// Search: every problem on both sheets, your friends and the app's pages, from one box (Ctrl K or /).
import { $, esc, icon, state, doneSet, mine, theirs, crew, isGroup, isTrio, slices, friends, problemUrl } from './core.js';
import { nextProblem, dueList, putOnSheet } from './data.js';
import { goTo } from './sheet.js';

const dlg = $('palette');
const input = $('pal-in');
let items = [];
let at = 0;

const PAGES = [['Sheet', '', 'grid'], ['Progress', '#progress', 'progress'], ['Friends', '#friends', 'people'], ['Discover people', '#discover', 'search'], ['Settings', '#settings', 'me'], ['How it works', 'how.html', 'note']];
const problem = (p, tag = '') => ({ kind: 'p', p, tag, run: () => goTo(p.id) });
const page = ([name, hash, ic]) => ({ kind: 'page', name, ic, run: () => { if (hash.endsWith('.html')) location.href = hash; else location.hash = hash; } });

// Does any word in the text begin with w?
const START = (text, w) => ` ${text.replace(/[^a-z0-9+]+/g, ' ')}`.includes(` ${w}`);
// Every word has to appear in the title, section or difficulty. Titles that start with the words come first.
function search(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) {
    const next = nextProblem();
    return [...(next ? [problem(next, 'Up next')] : []), ...(state.marksOn ? dueList().slice(0, 3).map((p) => problem(p, 'Revisit today')) : []), ...PAGES.map(page)];
  }
  const out = [];
  for (const p of state.byId.values()) {
    const title = p.title.toLowerCase();
    const all = `${title} ${p.section} ${p.sub || ''} ${p.diff || ''} ${p.id}`.toLowerCase();
    if (!words.every((w) => START(all, w) || (w.length > 2 && title.includes(w)))) continue;
    out.push([title.startsWith(words[0]) ? 0 : title.split(/[\s(-]+/).some((w) => w.startsWith(words[0])) ? 1 : title.includes(words[0]) ? 2 : 3, p]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const named = (name) => words.every((w) => name.toLowerCase().includes(w));
  return [
    ...PAGES.filter(([n]) => named(n)).map(page),
    ...friends().filter((f) => named(`${f.display_name} ${f.username}`) && !crew().includes(f.id)).slice(0, 4).map((f) => ({ kind: 'page', name: isGroup() ? `Add ${f.display_name} to your sheet` : `Compare with ${f.display_name}`, ic: 'people', run: () => { location.hash = ''; putOnSheet(f.id); } })),
    ...out.slice(0, 40).map(([, p]) => problem(p)),
  ];
}
function paint() {
  items = search(input.value);
  at = 0;
  const me = mine(), pt = theirs();
  $('pal-list').innerHTML = items.map((it, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === 0}">${it.kind === 'p'
    ? `<i class="d${me.has(it.p.id) ? ' m' : ''}${pt.has(it.p.id) ? ' p' : ''}${isTrio() && pt.has(it.p.id) ? `${crew().every((uid) => doneSet(uid).has(it.p.id)) ? '' : ' not-all'} tri" style="--pie:${slices(it.p.id, me.has(it.p.id))}` : ''}" aria-hidden="true"></i><span class="pal-t">${esc(it.p.title)}</span><span class="pal-s">${esc(it.tag || it.p.section)}</span>`
    : `${icon(it.ic)}<span class="pal-t">${esc(it.name)}</span>`}</li>`).join('') || '<li class="pal-none">Nothing matches. Try part of the title, or a topic like “graph”.</li>';
  input.setAttribute('aria-activedescendant', items.length ? 'pal-0' : '');
  $('pal-list').scrollTop = 0;
}
function move(to) {
  if (!items.length) return;
  at = (to + items.length) % items.length;
  for (const li of $('pal-list').children) li.setAttribute('aria-selected', +li.dataset.i === at);
  $(`pal-${at}`).scrollIntoView({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', `pal-${at}`);
}
function choose(i, open) {
  const it = items[i];
  if (!it) return;
  dlg.close();
  if (open && it.kind === 'p') window.open(problemUrl(it.p), '_blank', 'noopener'); else it.run();
}
export function openPalette() {
  if (!state.me || !state.data || $('app').classList.contains('hidden') || document.querySelector('dialog[open]')) return;
  input.value = '';
  paint();
  dlg.showModal();
  input.focus();
}
input.addEventListener('input', paint);
input.addEventListener('keydown', (e) => {
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (by) { e.preventDefault(); move(at + by); }
  if (e.key === 'Enter') { e.preventDefault(); choose(at, e.ctrlKey || e.metaKey); }
});
$('pal-list').addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) choose(+li.dataset.i, e.ctrlKey || e.metaKey); });
$('pal-list').addEventListener('pointermove', (e) => { const li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== at) move(+li.dataset.i); });
dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
document.addEventListener('keydown', (e) => {
  const k = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
  if (!k && (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input:not(.tick), select, textarea'))) return;
  if ($('app').classList.contains('hidden')) return;
  e.preventDefault();
  dlg.open ? dlg.close() : openPalette();
});
for (const b of document.querySelectorAll('[data-search]')) b.addEventListener('click', openPalette);
