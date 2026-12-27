// Search: every problem on both sheets, your friends and the app's pages, from one box (Ctrl K or /).
import { $, esc, icon, state, mine, solvers, crew, isGroup, friends, problemUrl, closable } from './core.js';
import { nextProblem, dueList, putOnSheet } from './data.js';
import { goTo, paintDot, remember } from './sheet.js';

const dlg = $('palette');
const input = $('pal-in');
const MOST = 100; // problems listed at once
let items = [];
let at = 0;
let found = 0; // problems that match

const PAGES = [['Sheet', '', 'grid'], ['Progress', '#progress', 'progress'], ['Friends', '#friends', 'people'], ['Discover people', '#discover', 'search'], ['Settings', '#settings', 'me'], ['How it works', 'how.html', 'note']];
const problem = (p, tag = '') => ({ kind: 'p', p, tag, run: () => goTo(p.id) });
const page = ([name, hash, ic]) => ({ kind: 'page', name, ic, run: () => { if (hash.endsWith('.html')) location.href = hash; else location.hash = hash; } });

const GAP = /[^\p{L}\p{M}\p{N}+]+/gu; // what separates words, in what is typed and in what is searched
// What students type, and what the titles say.
const ALSO = { 2: ['two'], 3: ['three'], 4: ['four'], bfs: ['breadth first', 'level order'], dfs: ['depth', 'traversal'], ll: ['linked list'], bst: ['binary search tree'], lcs: ['longest common subsequence'], lis: ['longest increasing subsequence'] };
// The start of a word with one letter missing, too many, wrong, or two swapped.
function almost(w, t) {
  let i = 0;
  while (i < w.length && w[i] === t[i]) i++;
  return t.startsWith(w.slice(i), i + 1) || t.startsWith(w.slice(i + 1), i) || t.startsWith(w.slice(i + 1), i + 1) || t.startsWith(w[i + 1] + w[i] + w.slice(i + 2), i);
}
// Every word has to appear in the title, section or difficulty. Titles that start with the words come first.
function search(q) {
  const words = q.toLowerCase().split(GAP).filter(Boolean);
  found = 0;
  if (!words.length && q.trim()) return []; // only signs
  if (!words.length) {
    const next = nextProblem();
    return [...(next ? [problem(next, 'Up next')] : []), ...(state.marksOn ? dueList().slice(0, 3).map((p) => problem(p, 'Revisit today')) : []), ...PAGES.map(page)];
  }
  let out = [];
  const find = (has) => { for (const p of state.byId.values()) {
    const title = p.title.toLowerCase();
    const all = p.words ??= ` ${[p.title, p.section, p.sub, p.diff, p.id, p.also].join(' ').toLowerCase().replace(GAP, ' ')}`; // the same at every key
    if (!words.every((w) => all.includes(` ${w}`) || (w.length > 2 && title.includes(w)) || ALSO[w]?.some((x) => all.includes(` ${x}`)) || has(w, all, p))) continue;
    out.push([title.startsWith(words[0]) ? 0 : title.split(/[\s(-]+/).some((w) => w.startsWith(words[0])) ? 1 : title.includes(words[0]) ? 2 : 3, p]);
  } };
  find(() => false);
  if (!out.length) find((w, all, p) => w.length > 4 && (p.list ??= [...new Set(all.split(' '))]).some((t) => almost(w, t)));
  out.sort((a, b) => a[0] - b[0]);
  found = out.length;
  const named = (name) => words.every((w) => name.toLowerCase().includes(w));
  return [
    ...PAGES.filter(([n]) => named(n)).map(page),
    ...friends().filter((f) => named(`${f.display_name} ${f.username}`) && !crew().includes(f.id)).slice(0, 4).map((f) => ({ kind: 'page', name: isGroup() ? `Add ${f.display_name} to your sheet` : `Compare with ${f.display_name}`, ic: 'people', run: () => { location.hash = ''; putOnSheet(f.id); } })),
    ...out.slice(0, MOST).map(([, p]) => problem(p)),
  ];
}
function paint() {
  items = search(input.value);
  at = 0;
  $('pal-list').innerHTML = items.map((it, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === 0}">${it.kind === 'p'
    ? `<i class="d" data-id="${esc(it.p.id)}" aria-hidden="true"></i><span class="pal-t">${esc(it.p.title)}</span><span class="pal-s">${esc(it.tag || it.p.section)}</span>`
    : `${icon(it.ic)}<span class="pal-t">${esc(it.name)}</span>`}</li>`).join('') || '<li class="pal-none">Nothing matches. Try part of the title, or a topic like “graph”.</li>';
  for (const dot of $('pal-list').querySelectorAll('.d')) paintDot(dot, mine().has(dot.dataset.id), solvers(dot.dataset.id).length, false);
  $('pal-more').textContent = found > MOST ? `Showing ${MOST} of ${found}. Keep typing to narrow it down.` : '';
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
  if (!open || it.kind !== 'p') return it.run();
  remember(it.p.id); // before the new tab takes over
  window.open(problemUrl(it.p), '_blank', 'noopener');
}
function openPalette() {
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
closable(dlg);
document.addEventListener('keydown', (e) => {
  const k = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
  if (!k && (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input:not(.tick), select, textarea'))) return;
  if ($('app').classList.contains('hidden')) return;
  e.preventDefault();
  dlg.open ? dlg.close() : openPalette();
});
for (const b of document.querySelectorAll('[data-search]')) b.addEventListener('click', openPalette);
