// The sheet page: Up next, the dot map (which is also how you pick a section) and the problems of one section.
import {
  $, esc, icon, plural, state, store, on, emit, doneSet, mine, theirs, partnerId, friends, nameOf, atKey, solvedAt, currentSheet, startOfDay,
  siteOf, openAttrs, NEW_TAB, SHORT, reduced, phoneMQ, SPRING, OUT, EXIT, enter, setNum, toast,
} from './core.js';
import { tick, nextProblem, compareWith, isDue, dueList, remembered, revisitIn, markOf } from './data.js';
import { openDetails } from './details.js';

const hidden = () => $('app').classList.contains('hidden') || $('v-sheet').hidden;
const filters = () => ({ diff: $('f-diff').value, status: $('f-status').value, free: $('f-free').checked });
const filtering = () => { const f = filters(); return !!(f.diff || f.status || f.free); };
const groups = () => currentSheet().groups;
const group = () => groups().find((g) => g.idx === state.section[state.sheet]) || groups().find((g) => g.idx === nextProblem()?.sec) || groups()[0];
const todayCount = (uid) => { const t = startOfDay(); return currentSheet().items.filter((p) => solvedAt(uid, p.id) >= t && doneSet(uid).has(p.id)).length; };

// ---------- which sheet ----------
function renderSwitch() {
  $('switch').innerHTML = state.data.sheets.map((s) => `<button type="button" data-sheet="${s.key}" aria-pressed="${s.key === currentSheet().key}">${esc(s.name)}</button>`).join('') + '<span class="thumb" aria-hidden="true"></span>';
  placeThumb(false);
}
function placeThumb(animate = true) {
  const b = $('switch').querySelector('[aria-pressed="true"]');
  const thumb = $('switch').querySelector('.thumb');
  if (!b?.offsetWidth) return;
  thumb.style.transition = animate && !reduced() ? '' : 'none';
  thumb.style.width = `${b.offsetWidth}px`;
  thumb.style.transform = `translateX(${b.offsetLeft}px)`;
}
new ResizeObserver(() => placeThumb(false)).observe($('switch'));
export function selectSheet(key) {
  if (key === currentSheet().key) return;
  state.sheet = key;
  store.setText('sheet', key);
  for (const b of $('switch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.sheet === key);
  placeThumb();
  renderSheet();
  enter($('map'), { y: 6 }); enter($('list'), { y: 6 });
}
$('switch').addEventListener('click', (e) => { const b = e.target.closest('[data-sheet]'); if (b) selectSheet(b.dataset.sheet); });

// ---------- the two of you ----------
function renderDuo() {
  const all = friends();
  const pid = partnerId();
  const total = currentSheet().items.length;
  const label = (p) => esc(p.display_name) + (all.some((q) => q !== p && q.display_name === p.display_name) ? ` (@${esc(p.username)})` : '');
  const who = (uid, cls, name) => `<div class="who-row ${cls}" data-uid="${uid}"><i class="d ${cls === 'me' ? 'm' : 'p'}" aria-hidden="true"></i>${name}
    <span class="who-today" data-today></span><span class="who-n"><b data-n></b><span class="of">/ ${total}</span></span></div>`;
  $('duo').innerHTML = who(state.me.id, 'me', `<span class="nm">${esc(nameOf(state.me.id))}</span>`) + (pid
    ? who(pid, 'pt', all.length > 1
      ? `<span class="pick"><select id="compare" aria-label="Friend on your sheet">${all.map((p) => `<option value="${p.id}"${p.id === pid ? ' selected' : ''}>${label(p)}</option>`).join('')}</select>${icon('down')}</span>`
      : `<span class="nm">${esc(nameOf(pid))}</span>`)
    : '<a class="who-row add-friend" href="#friends"><i class="d" aria-hidden="true"></i>Add a friend to see their dots next to yours</a>');
}
$('duo').addEventListener('change', async (e) => {
  if (e.target.id !== 'compare') return;
  await compareWith(e.target.value);
  $('compare')?.focus();
});

// ---------- the map ----------
function renderMap() {
  placed = false;
  $('map').innerHTML = groups().map((g) => `<button class="cl" type="button" data-sec="${g.idx}">
    <span class="cl-head"><span class="cl-n">${esc(SHORT[g.name] && phoneMQ.matches ? SHORT[g.name] : g.name)}</span><span class="cl-c"><b class="c-me" data-me></b><b class="c-pt" data-pt></b></span></span>
    <span class="cl-dots">${g.items.map((p) => `<i class="d" data-id="${esc(p.id)}"></i>`).join('')}</span></button>`).join('');
}
phoneMQ.addEventListener('change', () => { if (state.data && state.me) renderSheet(); });
let placed = false; // the first time, jump there; after that, glide
function markSection() {
  const idx = filtering() ? -1 : group().idx;
  for (const cl of $('map').children) {
    const here = +cl.dataset.sec === idx;
    here ? cl.setAttribute('aria-current', 'true') : cl.removeAttribute('aria-current');
    if (here) {
      const box = $('map').getBoundingClientRect(), r = cl.getBoundingClientRect(), calm = { behavior: reduced() || !placed ? 'instant' : 'smooth' };
      if (phoneMQ.matches) $('map').scrollTo({ left: $('map').scrollLeft + r.left - box.left - 20, ...calm });
      else { const rail = $('rail'), v = rail.getBoundingClientRect(); if (r.top < v.top || r.bottom > v.bottom) rail.scrollTo({ top: rail.scrollTop + r.top - v.top - v.height / 3, ...calm }); }
      placed = true;
    }
  }
}
$('map').addEventListener('click', (e) => {
  const cl = e.target.closest('.cl');
  if (!cl) return;
  if (e.target.dataset.id && !phoneMQ.matches) return goTo(e.target.dataset.id);
  showSection(+cl.dataset.sec);
});
// Name the dot under the pointer.
const tip = $('tip');
$('map').addEventListener('pointerover', (e) => {
  const p = e.pointerType === 'mouse' && state.byId.get(e.target.dataset?.id);
  if (!p) { tip.hidden = true; return; }
  const m = mine().has(p.id), t = theirs().has(p.id);
  const who = m && t ? `You and ${nameOf(partnerId())}` : m ? 'You' : t ? nameOf(partnerId()) : '';
  tip.innerHTML = `${esc(p.title)}${who ? `<span>${esc(who)}</span>` : ''}`;
  tip.hidden = false;
  const r = e.target.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
});
$('map').addEventListener('pointerleave', () => { tip.hidden = true; });
$('rail').addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

export function showSection(idx, { focus = false } = {}) {
  const from = group().idx;
  const was = filtering();
  if (was) clearFilters(false);
  state.section[state.sheet] = idx;
  store.set('section', state.section);
  renderList();
  const top = $('list').getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  if (scrollY > top || (phoneMQ.matches && top - scrollY > innerHeight * .5)) scrollTo({ top, behavior: 'instant' });
  if (idx !== from || was) enter($('rows'), { x: idx > from ? 16 : -16 });
  if (focus) $('sec-name').focus({ preventScroll: true });
}
const step = (by) => { const g = groups(); const to = g[g.indexOf(group()) + by]; if (to) showSection(to.idx, { focus: true }); };

// Open the right sheet and section, and put the person on that row.
export function goTo(id) {
  const p = currentSheet().items.find((x) => x.id === id) || state.byId.get(id);
  if (!p) return;
  if (p.sheet !== currentSheet().key) selectSheet(p.sheet);
  if (location.hash) location.hash = '';
  requestAnimationFrame(() => {
    if (filtering()) clearFilters(false);
    state.section[state.sheet] = p.sec;
    store.set('section', state.section);
    unfolded.add(foldKey(p));
    renderList();
    const line = $('rows').querySelector(`.line[data-id="${CSS.escape(id)}"]`);
    line.scrollIntoView({ block: 'center', behavior: 'instant' });
    line.querySelector('.tick').focus({ preventScroll: true });
    line.classList.add('found');
    setTimeout(() => line.classList.remove('found'), 1400);
  });
}

// ---------- up next ----------
let shownNext = null;
function renderNow({ animate = false } = {}) {
  const p = nextProblem();
  const changed = shownNext !== p?.id;
  shownNext = p?.id;
  if (changed || !$('next').childElementCount) {
    const bits = p && [p.section, p.diff || p.tier, siteOf(p)].filter(Boolean).map(esc).join(' · ');
    $('next').innerHTML = p
      ? `<h1><i class="next-dot" aria-hidden="true"></i><a class="next-title" ${openAttrs(p)}>${esc(p.title)}${NEW_TAB}</a></h1>
        <p class="next-meta"><span class="k">Up next</span> · ${bits}</p>
        <div class="next-actions"><a class="btn next" ${openAttrs(p)}>Open problem${icon('out')}${NEW_TAB}</a>
          <button class="btn" type="button" data-next-done="${esc(p.id)}">Mark solved</button>
          <button class="btn quiet" type="button" data-skip="${esc(p.id)}" aria-label="Skip ${esc(p.title)} for now">Skip</button></div>`
      : `<h1>You finished ${esc(currentSheet().name)}</h1><p class="next-meta">Every problem on this sheet is solved.</p>`;
    if (animate) enter($('next').firstElementChild, { y: 14, duration: 420 });
    $('nextbar').innerHTML = p ? `<i class="next-dot" aria-hidden="true"></i><a ${openAttrs(p)}><span class="sr">Up next: </span>${esc(p.title)}${NEW_TAB}</a><button class="btn next" type="button" data-next-done="${esc(p.id)}" aria-label="Mark ${esc(p.title)} solved">Solved</button>` : '';
    placeNextbar();
  }
  renderNotes();
}
// Under Up next: what is due again, and what the friend did today. Nothing to say = nothing shown.
function renderNotes() {
  const out = [];
  const due = state.marksOn ? dueList() : [];
  if (due.length) out.push(`<p class="now-line due">${icon('again')}<span>Revisit today: <a ${openAttrs(due[0])}>${esc(due[0].title)}${NEW_TAB}</a>${due.length > 1 ? ` and <a href="#progress">${due.length - 1} more</a>` : ''}</span></p>`);
  const pid = partnerId();
  if (pid) {
    const since = startOfDay();
    const list = [...doneSet(pid)].filter((id) => solvedAt(pid, id) >= since && state.byId.has(id)).sort((a, b) => solvedAt(pid, b) - solvedAt(pid, a));
    if (list.length) out.push(`<p class="now-line"><i class="d p" aria-hidden="true"></i><span>${esc(nameOf(pid))} solved <a href="#" data-go="${esc(list[0])}">${esc(state.byId.get(list[0]).title)}</a>${list.length > 1 ? ` and <a href="#progress">${list.length - 1} more</a>` : ''} today</span></p>`);
  }
  if (!Object.values(state.links).some((m) => m.has(state.me.id)) && !store.get('no-link-hint')) {
    out.push(`<p class="now-line">${icon('sync')}<span><a href="#settings">Connect LeetCode or GeeksforGeeks</a> and solved problems tick themselves</span><button class="icon-btn small" type="button" data-hide-hint aria-label="Hide this tip">${icon('x')}</button></p>`);
  }
  const html = out.join('');
  if ($('now-lines')._html !== html) { $('now-lines').innerHTML = html; $('now-lines')._html = html; }
}
$('now-lines').addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { e.preventDefault(); goTo(go.dataset.go); }
  if (e.target.closest('[data-hide-hint]')) { store.set('no-link-hint', true); renderNotes(); }
});

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-next-done]');
  if (b) {
    const id = b.dataset.nextDone;
    tick(id, true);
    undoToast(id);
    if (!b.isConnected) (b.closest('#nextbar') ? $('nextbar') : $('next')).querySelector('[data-next-done]')?.focus({ preventScroll: true });
    $('next').querySelector('[data-next-done]')?.focus({ preventScroll: true });
    return;
  }
  const s = e.target.closest('[data-skip]');
  if (!s) return;
  state.skipped.add(s.dataset.skip);
  renderNow({ animate: true });
  $('next').querySelector('[data-skip]')?.focus({ preventScroll: true });
});
export const undoToast = (id, text = 'Solved') => toast(`${text} ${state.byId.get(id).title}`, { who: 'me', action: { label: 'Undo', run: () => tick(id, false) } });

// Phone: once Up next scrolls away, a slim bar keeps it by your thumb.
let nextOff = false;
new IntersectionObserver(([e]) => { nextOff = !e.isIntersecting && e.boundingClientRect.top < 0; placeNextbar(); }).observe($('next'));
export function placeNextbar() {
  const bar = $('nextbar');
  const want = nextOff && phoneMQ.matches && !hidden() && !!bar.innerHTML;
  if (want === !bar.hidden) return;
  bar.hidden = !want;
  document.body.classList.toggle('has-nextbar', want);
  if (want) bar.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(100%)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: OUT });
}

// ---------- the list ----------
function matches(p, f, me, pt) {
  if (f.diff && p.diff !== f.diff) return false;
  if (f.free && p.plus) return false;
  const m = me.has(p.id), t = pt.has(p.id);
  return { '': true, todo: !m, mine: m, partner: t && !m, both: t && m, noted: state.marks.has(p.id) }[f.status];
}
const chip = (p) => p.plus ? '<span class="tag" title="Needs a TUF+ subscription: no free copy of this exact problem">TUF+</span>'
  : p.site === 'GfG' ? '<span class="tag" title="Opens a free copy on GeeksforGeeks">GfG</span>'
  : p.site === 'C360' ? '<span class="tag" title="Opens a free copy on Code360 (Coding Ninjas)">C360</span>'
  : p.tuf ? '<span class="tag" title="Opens on takeuforward">TUF</span>' : '';
const markIcon = (id) => (isDue(id) ? icon('again') : state.marks.get(id)?.note ? icon('note') : state.marks.has(id) ? icon('again') : icon('more'));
function lineHTML(p, me, pt, pid) {
  const m = me.has(p.id), t = pt.has(p.id), id = esc(p.id);
  return `<li class="line${m ? ' mine' : ''}${t ? ' theirs' : ''}${t && state.fresh.has(p.id) ? ' fresh' : ''}${state.marks.has(p.id) ? ' marked' : ''}" data-id="${id}">
    <label class="berth me"><input type="checkbox" class="tick" ${m ? 'checked' : ''} aria-label="${esc(p.title)}: solved by you"><span class="box">${icon('check', '')}</span></label>
    ${pid ? `<span class="berth pt" role="img" aria-label="${esc(friendLabel(pid, t))}" title="${esc(friendLabel(pid, t))}"><i></i></span>` : ''}
    <a class="pname" ${openAttrs(p)}><span class="t">${esc(p.title)}</span>${icon('out', 'out')}${NEW_TAB}</a>
    <span class="meta">${chip(p)}<span class="diff ${p.diff || ''}">${p.diff || p.tier || ''}</span></span>
    <button class="icon-btn more" type="button" data-more aria-label="Details for ${esc(p.title)}">${markIcon(p.id)}</button></li>`;
}
const friendLabel = (pid, t) => `${nameOf(pid)} ${t ? 'solved this' : "hasn't solved this yet"}`;
// Groups you've finished fold into one line, so a section opens on what's left. Not while filtering: then you asked to see them.
const unfolded = new Set();
const foldKey = (p) => `${state.sheet}|${p.sec}|${p.sub}`;
function rowsHTML(items, me, pt, pid, fold = false) {
  const parts = [];
  for (const p of items) { const last = parts.at(-1); last && last.sub === p.sub ? last.items.push(p) : parts.push({ sub: p.sub, items: [p] }); }
  return parts.map(({ sub, items: list }) => {
    const folded = fold && sub && list.length > 2 && !unfolded.has(foldKey(list[0])) && list.every((p) => me.has(p.id));
    if (folded) return `<h3 class="subh"><button class="fold" type="button" data-unfold="${esc(foldKey(list[0]))}" aria-expanded="false">${esc(sub)}<span>All ${list.length} solved</span>${icon('down')}</button></h3>`;
    return `${sub ? `<h3 class="subh">${esc(sub)}</h3>` : ''}<ul class="lines">${list.map((p) => lineHTML(p, me, pt, pid)).join('')}</ul>`;
  }).join('');
}

export function renderList() {
  const me = mine(), pt = theirs(), pid = partnerId(), f = filters(), all = groups();
  $('list').classList.toggle('solo', !pid);
  for (const o of $('f-status').options) { if (['partner', 'both'].includes(o.value)) o.hidden = o.disabled = !pid; if (o.value === 'noted') o.hidden = o.disabled = !state.marksOn; }
  $('f-clear').hidden = !filtering();
  if (filtering()) {
    const found = all.map((g) => [g, g.items.filter((p) => matches(p, f, me, pt))]).filter(([, items]) => items.length);
    const n = found.reduce((sum, [, items]) => sum + items.length, 0);
    $('sec-name').textContent = plural(n, 'match', 'matches');
    $('sec-tally').innerHTML = '';
    $('rows').innerHTML = found.map(([g, items]) => `<h2 class="found-in">${esc(g.name)}</h2>${rowsHTML(items, me, pt, pid)}`).join('')
      || '<div class="empty"><p class="empty-t">No problems match</p><p>Clear the filters to see the whole sheet.</p><button type="button" class="btn" data-clear>Clear filters</button></div>';
  } else {
    const g = group();
    const next = all[all.indexOf(g) + 1];
    $('sec-name').textContent = g.name;
    $('sec-tally').innerHTML = `<b class="c-me" data-me></b>${pid ? '<b class="c-pt" data-pt></b>' : ''}<span>of ${g.items.length}</span>`;
    $('rows').innerHTML = rowsHTML(g.items, me, pt, pid, true) + (next ? `<button class="next-sec" type="button" data-step="1"><span>Next section</span><b>${esc(next.name)}</b>${icon('chev')}</button>` : '');
  }
  for (const b of $('list').querySelectorAll('.sec-nav [data-step]')) { b.hidden = filtering(); b.disabled = !all[all.indexOf(group()) + +b.dataset.step]; }
  markSection();
  refreshCounts();
  watchFresh();
}
function clearFilters(draw = true) {
  $('f-diff').value = $('f-status').value = '';
  $('f-free').checked = false;
  if (draw) { renderList(); enter($('rows'), { y: 6 }); }
}
for (const id of ['f-diff', 'f-status', 'f-free']) $(id).addEventListener('change', () => { renderList(); enter($('rows'), { y: 6 }); });

export function renderSheet() {
  renderSwitch(); renderDuo(); renderMap();
  shownNext = null; $('next').innerHTML = '';
  renderNow(); renderList(); refreshDots();
}

$('list').addEventListener('change', (e) => {
  if (e.target.matches('.tick')) tick(e.target.closest('.line').dataset.id, e.target.checked);
});
$('list').addEventListener('click', (e) => {
  const more = e.target.closest('[data-more]');
  if (more) return openDetails(more.closest('.line').dataset.id);
  const f = e.target.closest('[data-unfold]');
  if (f) {
    const n = [...$('rows').querySelectorAll('.subh')].indexOf(f.parentElement);
    unfolded.add(f.dataset.unfold);
    renderList();
    const lines = $('rows').querySelectorAll('.subh')[n].nextElementSibling;
    enter(lines, { y: -8 });
    lines.querySelector('.tick').focus({ preventScroll: true });
    return;
  }
  const s = e.target.closest('[data-step]');
  if (s) return step(+s.dataset.step);
  if (e.target.closest('[data-clear], #f-clear')) { clearFilters(); $('f-status').focus(); }
});

// ---------- in-place updates (no re-render, so focus and scroll stay put) ----------
function paintDot(dot, m, p, fresh) { dot.classList.toggle('m', m); dot.classList.toggle('p', p); dot.classList.toggle('fresh', fresh); }
function refreshDots() {
  const me = mine(), pt = theirs();
  for (const dot of $('map').querySelectorAll('.d')) { const { id } = dot.dataset; paintDot(dot, me.has(id), pt.has(id), pt.has(id) && state.fresh.has(id)); }
}
function refreshProblem(id, landed, who) {
  const m = mine().has(id), t = theirs().has(id), pid = partnerId(), fresh = t && state.fresh.has(id);
  for (const line of $('rows').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) {
    line.classList.toggle('mine', m); line.classList.toggle('theirs', t); line.classList.toggle('fresh', fresh);
    line.querySelector('.tick').checked = m;
    const pt = line.querySelector('.berth.pt');
    if (pt) { pt.setAttribute('aria-label', friendLabel(pid, t)); pt.title = friendLabel(pid, t); }
    if (landed && !reduced()) (who === 'me' ? line.querySelector('.box') : pt?.firstElementChild)?.animate([{ transform: 'scale(.7)' }, { transform: 'none' }], { duration: 420, easing: SPRING });
  }
  for (const dot of $('map').querySelectorAll(`.d[data-id="${CSS.escape(id)}"]`)) {
    paintDot(dot, m, t, fresh);
    if (!landed || reduced()) continue;
    dot.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.5)', offset: .5 }, { transform: 'scale(1)' }], { duration: 620, easing: OUT });
    if (m && t) drawDotLoop(dot);
  }
}
// Both of you have it now: a rice-flour loop draws itself around the dot.
function drawDotLoop(dot) {
  dot.classList.add('drawing');
  dot.innerHTML = '<svg class="d-loop" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" pathLength="1" transform="rotate(-90 10 10)"/></svg>';
  dot.querySelector('circle').animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay: 180, easing: OUT, fill: 'backwards' });
  setTimeout(() => { dot.innerHTML = ''; dot.classList.remove('drawing'); }, 700);
}
function refreshCounts(roll = false) {
  const me = mine(), pt = theirs(), pid = partnerId(), sheet = currentSheet();
  for (const el of $('duo').querySelectorAll('[data-uid]')) {
    const set = doneSet(el.dataset.uid), today = todayCount(el.dataset.uid);
    setNum(el.querySelector('[data-n]'), sheet.items.filter((p) => set.has(p.id)).length, roll);
    el.querySelector('[data-today]').textContent = today ? `${today} today` : '';
  }
  for (const g of groups()) {
    const a = g.items.filter((p) => me.has(p.id)).length, b = g.items.filter((p) => pt.has(p.id)).length, n = g.items.length;
    const cl = $('map').querySelector(`[data-sec="${g.idx}"]`);
    const both = !!pid && a === n && b === n;
    setNum(cl.querySelector('[data-me]'), a || '', roll);
    setNum(cl.querySelector('[data-pt]'), b || '', roll);
    if (both && roll && !cl.classList.contains('both') && !reduced()) cl.querySelector('.cl-dots').animate([{ transform: 'scale(.97)' }, { transform: 'none' }], { duration: 600, easing: SPRING });
    cl.classList.toggle('both', both);
    const text = `${g.name}: you ${a}${pid ? `, ${nameOf(pid)} ${b}` : ''}, of ${n}`;
    cl.setAttribute('aria-label', text);
    if (!filtering() && g.idx === group().idx) { setNum($('sec-tally').querySelector('[data-me]'), a, roll); setNum($('sec-tally').querySelector('[data-pt]'), b, roll); }
  }
}
// Your own finished section: its dots ripple once.
function celebrate(sec) {
  toast(`You finished ${groups().find((g) => g.idx === sec).name}`, { who: 'me', ms: 4200 });
  if (reduced()) return;
  [...$('map').querySelectorAll(`[data-sec="${sec}"] .d`)].forEach((d, i) => d.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 520, delay: Math.min(i * 12, 420), easing: OUT }));
}
on('ticks', ({ ids, landed, who, local }) => {
  if (!state.data) return;
  for (const id of ids) refreshProblem(id, landed.has(id), who);
  refreshCounts(true);
  renderNow({ animate: true });
  refreshAsk();
  watchFresh();
  if (local && landed.size) { const p = currentSheet().items.find((x) => landed.has(x.id)); if (p && groups().find((g) => g.idx === p.sec).items.every((x) => mine().has(x.id))) celebrate(p.sec); }
});
on('marks', (id) => {
  for (const line of $('rows').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) { line.classList.toggle('marked', state.marks.has(id)); line.querySelector('[data-more]').innerHTML = markIcon(id); }
  renderNotes();
});
// After new data from the server: same page, new facts. Rebuild only what changed shape.
let shape = '';
export function syncSheet() {
  const now = [state.compare, state.marksOn, friends().map((p) => p.id + p.display_name).join(), nameOf(state.me.id)].join('|');
  if (now !== shape || !$('map').childElementCount) { shape = now; renderSheet(); return; }
  const me = mine(), pt = theirs();
  for (const line of $('rows').querySelectorAll('.line')) if (line.classList.contains('mine') !== me.has(line.dataset.id) || line.classList.contains('theirs') !== pt.has(line.dataset.id)) refreshProblem(line.dataset.id);
  refreshDots(); refreshCounts(); renderNow();
}

// A friend's ticks that arrived live stay marked until you've looked at them.
const seenIO = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) { clearTimeout(target._seen); if (isIntersecting) target._seen = setTimeout(() => markSeen(target.dataset.id), 2500); }
}, { threshold: .9 });
function watchFresh() { seenIO.disconnect(); for (const line of $('rows').querySelectorAll('.line.fresh')) seenIO.observe(line); }
function markSeen(id) { if (state.fresh.delete(id)) refreshProblem(id); }

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !state.me || hidden() || document.querySelector('dialog[open]') || e.target.closest('input:not(.tick), select, textarea')) return;
  const rows = [...$('rows').querySelectorAll('.line')];
  const at = rows.indexOf(e.target.closest('.line'));
  const to = { j: at + 1, k: at < 0 ? 0 : at - 1 }[e.key];
  if (to !== undefined && rows[to]) {
    e.preventDefault();
    rows[to].querySelector('.tick').focus({ preventScroll: true });
    rows[to].scrollIntoView({ block: 'nearest', behavior: 'instant' });
  } else if (e.key === '[' || e.key === ']') { e.preventDefault(); step(e.key === ']' ? 1 : -1); }
  else if (at >= 0 && e.key === 'x') { e.preventDefault(); rows[at].querySelector('.tick').click(); }
  else if (at >= 0 && e.key === 'o') { e.preventDefault(); rows[at].querySelector('.pname').click(); }
  else if (at >= 0 && e.key === 'e') { e.preventDefault(); openDetails(rows[at].dataset.id); }
});

// ---------- "Did you solve it?" ----------
// Opening a problem remembers it (per person, on this device). On return the app asks about it, newest first,
// unless it got ticked meanwhile. Opening a solved problem that is due again asks whether you still remember it.
const askKey = () => `opened:${state.me.id}`;
const openQuestion = (id) => state.byId.has(id) && (!mine().has(id) || isDue(id));
const opened = () => store.get(askKey(), []).filter((o) => Date.now() - o.at < 24 * 3600e3 && openQuestion(o.id));
const saveOpened = (list) => store.set(askKey(), list.slice(0, 5));
export const forgetOpened = (ids) => saveOpened(opened().filter((o) => !ids.includes(o.id)));
function rememberOpen(e) {
  const a = e.target.closest?.('a[data-open]');
  if (!a || !state.me || (e.type === 'auxclick' && e.button !== 1)) return;
  hideAsk();
  const id = a.dataset.open;
  if (openQuestion(id)) saveOpened([{ id, at: Date.now() }, ...opened().filter((o) => o.id !== id)]);
}
document.addEventListener('click', rememberOpen);
document.addEventListener('auxclick', rememberOpen);

export function showAsk() {
  if (!state.me || document.visibilityState !== 'visible' || $('app').classList.contains('hidden')) return;
  const list = opened();
  if (!list.length) return hideAsk();
  const box = $('ask');
  const p = state.byId.get(list[0].id);
  if (!box.hidden && box.dataset.id === p.id) return;
  const wasHidden = box.hidden;
  const again = mine().has(p.id);
  box.dataset.id = p.id;
  const b = (what, label, cls = '') => `<button class="btn ${cls}" type="button" data-ask="${what}">${label}</button>`;
  box.innerHTML = `<p class="ask-q" id="ask-q">${again ? 'Could you still solve' : 'Did you solve'} <b>${esc(p.title)}</b>?${list.length > 1 ? `<span class="ask-more">${list.length - 1} more to answer</span>` : ''}</p>
    <div class="ask-row">${again ? b('still', 'Yes', 'primary') + b('again', 'Not really')
      : b('yes', 'Solved', 'primary') + (state.marksOn ? b('help', 'Solved with help') : '') + b('no', 'Not yet')}</div>`;
  box.hidden = false;
  document.body.classList.add('has-ask');
  if (wasHidden) box.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate(-50%, 16px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: reduced() ? 200 : 420, easing: SPRING });
}
export function hideAsk() { $('ask').hidden = true; document.body.classList.remove('has-ask'); }
// The question answers itself when its problem gets ticked some other way.
function refreshAsk() { if (!$('ask').hidden && !openQuestion($('ask').dataset.id)) { hideAsk(); showAsk(); } }
$('ask').addEventListener('click', (e) => {
  const what = e.target.closest('[data-ask]')?.dataset.ask;
  if (!what) return;
  const { id } = $('ask').dataset;
  forgetOpened([id]);
  hideAsk();
  if (what === 'yes') { tick(id, true); undoToast(id); }
  if (what === 'help') { tick(id, true); revisitIn(id, 3); toast('Solved. It comes back in 3 days.', { who: 'me' }); }
  if (what === 'still') { const d = remembered(id); toast(d ? `Good. It comes back in ${d} days.` : "Good. You know this one, so it won't come back."); }
  if (what === 'again') { revisitIn(id, 3); toast('It comes back in 3 days.'); }
  showAsk();
  $('ask').querySelector('button')?.focus();
});
