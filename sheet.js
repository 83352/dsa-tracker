// The sheet page: the two of you, Up next, the dot map, and every section as a list that folds open in place.
import {
  $, esc, icon, plural, state, store, sheetFirst, on, emit, doneSet, mine, theirs, solvers, crew, crewMax, isGroup, isTrio, hue, slices, initials, listNames, partnerId, friends, byActivity, nameOf, solvedAt, currentSheet, startOfDay,
  siteOf, SITES, isLinked, finder, openAttrs, NEW_TAB, shortName, spokenName, reduced, phoneMQ, openDialog, onScreen, SPRING, OUT, enter, setNum, toast,
} from './core.js';
import { tick, nextProblem, setCrew, putOnSheet, isDue, dueList, answerRevisit, revisitIn, markOf } from './data.js';
import { showToday, pickFriend } from './progress.js';
import { openDetails } from './details.js';

const hidden = () => $('app').classList.contains('hidden') || $('v-sheet').hidden;
const filters = () => ({ diff: $('f-diff').value, status: $('f-status').value });
const filtering = () => { const f = filters(); return !!(f.diff || f.status); };
const groups = () => currentSheet().groups;
const openKey = (g) => `${currentSheet().key}::${g.name}`;

// ---------- which sheet ----------
function renderSwitch() {
  if ($('switch').childElementCount) return; // selectSheet() moves the plate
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
function selectSheet(key) {
  if (location.hash) location.hash = '';
  if (key === currentSheet().key) return;
  state.sheet = key;
  store.setText('sheet', key);
  sheetFirst();
  for (const b of $('switch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.sheet === key);
  placeThumb();
  renderSheet();
  enter($('hero'), { y: 6 }); enter($('list'), { y: 6 });
}
$('switch').addEventListener('click', (e) => { const b = e.target.closest('[data-sheet]'); if (b) selectSheet(b.dataset.sheet); });

// ---------- the two of you ----------
const menuOrder = () => byActivity(friends()).map((p) => p.id).join();
let menu = '';
let badge = new Map(); // friend id -> initials
function renderDuo() {
  const all = byActivity(friends());
  menu = menuOrder();
  const pid = partnerId(), group = isGroup();
  badge = initials(crew());
  const total = currentSheet().items.length;
  const linked = (uid) => Object.keys(SITES).filter((site) => state.links[site].has(uid))
    .map((site) => `<p class="p-lc">${SITES[site].name} <b>${esc(state.links[site].get(uid).username)}</b></p>`).join('');
  const who = (uid, cls, name, more = '') => `<div class="person ${cls}" data-uid="${uid}">
    <p class="p-name"><i class="d ${cls === 'me' ? 'm' : 'p'}" aria-hidden="true"></i>${name}</p>
    <p class="p-count"><b data-n></b><span class="of">/ ${total}</span></p>
    <p class="p-sub">${cls === 'pt' ? '<button class="link" type="button" data-day-list><span class="today-n" data-today>0</span> today</button>' : '<span class="today-n" data-today>0</span> today'} · <span data-pct></span>% of the sheet</p>${cls === 'pt' ? '<p class="p-last" data-last hidden></p>' : linked(uid)}${more}</div>`;
  $('duo').innerHTML = who(state.me.id, 'me', `<span class="nm">${esc(nameOf(state.me.id))}</span><span class="you">you</span>`) + (group
    ? `<div class="crew"><ul>${crew().map((uid) => `<li class="${hue(uid)}" data-uid="${uid}"><span class="in on" aria-hidden="true">${esc(badge.get(uid))}</span><span class="nm">${esc(nameOf(uid))}</span><span class="c-today"><span data-today>0</span> today</span><b data-n></b></li>`).join('')}</ul><button class="link" type="button" data-crew>Change friends</button></div>`
    : pid ? who(pid, 'pt', all.length > 1
      ? `<span class="pick"><select id="compare" aria-label="Friend on your sheet">${all.map((p) => `<option value="${p.id}"${p.id === pid ? ' selected' : ''}>${esc(nameOf(p.id))}</option>`).join('')}</select>${icon('down')}</span>`
      : `<span class="nm">${esc(nameOf(pid))}</span>`, all.length > 1 ? '<p><button class="link" type="button" data-crew>Show more friends</button></p>' : '')
    : '<div class="person"><p class="p-name"><i class="d" aria-hidden="true"></i>Your friend</p><p class="p-wait">Add a friend to see their dots next to yours.</p><p><a class="btn" href="#friends">Find friends</a></p></div>');
}
$('duo').addEventListener('change', async (e) => {
  if (e.target.id !== 'compare') return;
  await putOnSheet(e.target.value);
  const select = $('compare');
  if (select) { select.value = partnerId(); select.focus(); } // if they couldn't be loaded: the name goes with the numbers
});
$('duo').addEventListener('click', (e) => {
  if (e.target.closest('[data-crew]')) chooseCrew();
  const last = e.target.closest('[data-goto]');
  if (last) goTo(last.dataset.goto);
  if (e.target.closest('[data-day-list]')) seeToday();
});
function seeToday() {
  addEventListener('hashchange', () => requestAnimationFrame(showToday), { once: true });
  location.hash = '#progress';
}
// "Show" in the message about a friend's solve
on('show', ({ ids, uid }) => { if (ids.length > 1) pickFriend(uid); if (ids.length === 1) goTo(ids[0]); else if (location.hash === '#progress') showToday(); else seeToday(); });
// Pick who is on the sheet.
function chooseCrew() {
  const all = byActivity(friends()), max = crewMax(), on = new Set(crew());
  const dlg = openDialog(`<h2 id="sheet-t" tabindex="-1" autofocus>Friends on your sheet<span>Pick up to ${max}${phoneMQ.matches ? '. A computer fits 6.' : ''}</span></h2>
    <form class="choose" novalidate>${all.length >= 10 ? `<div class="search">${icon('search')}<input type="search" placeholder="Find a friend" aria-label="Find a friend" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40"></div>` : ''}
      <ul>${all.map((p) => `<li data-find="${esc(`${p.display_name} ${p.username}`)}"><label><input type="checkbox" class="tick" value="${p.id}"${on.has(p.id) ? ' checked' : ''}><span class="box">${icon('check', '')}</span><span class="who"><b>${esc(p.display_name)}</b><span>@${esc(p.username)} · ${p.solved} solved${p.today ? `, ${p.today} today` : ''}</span></span></label></li>`).join('')}</ul>
      <p class="note" role="status"></p>
      <div class="sheet-acts row"><button class="btn primary" type="submit">Show on sheet</button><button class="btn quiet" type="button" data-close>Cancel</button></div></form>`,
  { onClose: () => $('duo').querySelector('[data-crew]')?.focus({ preventScroll: true }) });
  const form = dlg.querySelector('form'), note = form.querySelector('.note');
  const count = () => {
    note.textContent = on.size >= max ? `That's ${max}, the most that fit here. Untick someone to swap.` : on.size ? `${on.size} picked` : 'Pick at least one friend.';
    for (const box of form.querySelectorAll('.tick')) box.disabled = !box.checked && on.size >= max;
    form.querySelector('[type="submit"]').disabled = !on.size;
  };
  count();
  form.addEventListener('input', (e) => {
    if (e.target.type === 'search') { const match = finder(e.target.value); for (const li of form.querySelectorAll('li')) li.hidden = !match(li.dataset.find); return; }
    e.target.checked ? on.add(e.target.value) : on.delete(e.target.value);
    count();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!on.size) return;
    const b = form.querySelector('[type="submit"]');
    b.disabled = true; b.textContent = 'Loading…';
    try { await setCrew([...on]); if (onScreen(b)) dlg.close(); } catch (err) { b.disabled = false; b.textContent = 'Show on sheet'; note.textContent = err.message; }
  });
}

// ---------- the map ----------
// With three friends or more, pink says how many of them solved it: the brighter, the more.
const shade = (n) => `color-mix(in srgb, var(--pt) ${n >= crew().length ? 100 : Math.round(40 + (60 * (n - 1)) / (crew().length - 1))}%, var(--ground))`;
function renderMap() {
  const pid = partnerId();
  $('map').innerHTML = groups().map((g) => `<button class="cl" type="button" data-sec="${g.idx}">
    <span class="cl-dots">${g.items.map((p) => `<i class="d" data-id="${esc(p.id)}"></i>`).join('')}</span><span class="cl-n">${esc(shortName(g.name))}</span></button>`).join('');
  $('legend').innerHTML = `<span><i class="d m"></i>${esc(nameOf(state.me.id))}</span>${isTrio() ? `${crew().map((uid) => `<span class="${hue(uid)}"><i class="d p"></i>${esc(nameOf(uid))}</span>`).join('')}<span><i class="d m p tri" style="--pie:conic-gradient(var(--pt) 33.4%, var(--p2) 0 66.7%, var(--me) 0)"></i>All of you</span>` : isGroup() ? `<span><span class="shades">${crew().map((_, i) => `<i class="d p" style="--pc:${shade(i + 1)}"></i>`).join('')}</span>1 to ${crew().length} friends</span><span><i class="d m p"></i>All of you</span>`
    : pid ? `<span><i class="d p"></i>${esc(nameOf(pid))}</span><span><i class="d m p"></i>Both of you</span>` : ''}<span><i class="d"></i>Not yet</span><span><i class="d nx"></i>Up next</span>`;
}
// You are here: the dot of Up next, on the map and in its section's strip.
function markNext(show = false) {
  const id = nextProblem()?.id;
  for (const dot of $('v-sheet').querySelectorAll('.d[data-id].nx')) if (dot.dataset.id !== id) dot.classList.remove('nx');
  if (!id) return;
  for (const dot of $('v-sheet').querySelectorAll(`.d[data-id="${CSS.escape(id)}"]`)) dot.classList.add('nx');
  if (!show || !phoneMQ.matches) return;
  requestAnimationFrame(() => { // the strip starts where you are; measured once everything is drawn
    const map = $('map'), cl = map.querySelector('.nx')?.closest('.cl');
    if (cl) map.scrollLeft = cl.offsetLeft + cl.offsetWidth > map.clientWidth ? cl.offsetLeft - map.firstElementChild.offsetLeft : 0;
  });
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
  const by = solvers(p.id).map(nameOf);
  const who = listNames(mine().has(p.id) ? ['You', ...by] : by);
  tip.innerHTML = `${esc(p.title)}${who ? `<span>${esc(who)}</span>` : ''}`;
  tip.hidden = false;
  const r = e.target.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 8}px`;
});
$('map').addEventListener('pointerleave', () => { tip.hidden = true; });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

// Unfold a section and bring its heading to the top.
const coach = (idx) => $('rows').querySelector(`.coach[data-sec="${idx}"]`);
function showSection(idx, keep = false) {
  if (!keep && filtering()) clearFilters();
  const sec = coach(idx);
  setOpen(sec, true, false);
  sec.scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' });
  sec.querySelector('.coach-toggle').focus({ preventScroll: true });
}
function setOpen(sec, open, animate = true) {
  const btn = sec.querySelector('.coach-toggle'), body = sec.querySelector('.coach-body');
  if ((btn.getAttribute('aria-expanded') === 'true') === open) return;
  const g = groups().find((x) => x.idx === +sec.dataset.sec);
  // What sits below glides to its new place instead of jumping there.
  const below = animate && !reduced() ? [...$('rows').children].filter((el) => el.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_PRECEDING) : [];
  const was = below.map((el) => el.getBoundingClientRect().top);
  btn.setAttribute('aria-expanded', open);
  sec.classList.toggle('is-open', open);
  if (open && !body.childElementCount) { body.innerHTML = rowsHTML(g.items, mine(), theirs(), partnerId(), true); watchFresh(); }
  body.hidden = !open;
  if (!filtering()) { open ? state.open.add(openKey(g)) : state.open.delete(openKey(g)); }
  if (!animate) return;
  if (open) enter(body, { y: -8 });
  const now = below.map((el) => el.getBoundingClientRect().top);
  below.forEach((el, i) => { if (Math.min(was[i], now[i]) < innerHeight) el.animate([{ transform: `translateY(${Math.max(-innerHeight, Math.min(innerHeight, was[i] - now[i]))}px)` }, { transform: 'none' }], { duration: 320, easing: OUT }); });
}
// [ and ]: the section before or after the one you're in
function step(by) {
  const all = [...$('rows').querySelectorAll('.coach')];
  const here = document.activeElement.closest?.('.coach') || all.find((c) => c.getBoundingClientRect().bottom > 100);
  // nothing chosen yet and its heading in sight: that is the first one
  const first = by > 0 && here && !here.contains(document.activeElement) && here.getBoundingClientRect().top > 0;
  const to = first ? here : all[all.indexOf(here) + by];
  if (to) showSection(+to.dataset.sec, true);
}

// Open the right sheet and section, and put the person on that row.
export function goTo(id) {
  const p = currentSheet().items.find((x) => x.id === id) || state.byId.get(id);
  if (!p) return;
  if (p.sheet !== currentSheet().key) selectSheet(p.sheet);
  if (location.hash) location.hash = '';
  requestAnimationFrame(() => {
    if (filtering()) clearFilters(false);
    state.open.add(openKey(groups().find((g) => g.idx === p.sec)));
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
    const at = $('next').contains(document.activeElement) && ['[data-next-done]', '[data-skip]', '[data-open]'].find((x) => document.activeElement.matches(x));
    const bits = p && [p.section, p.diff || p.tier, siteOf(p)].filter(Boolean).map(esc).join(' · ');
    $('next').innerHTML = p
      ? `<i class="next-dot" aria-hidden="true"></i><div class="next-body"><h2><a class="next-title" ${openAttrs(p)}>${esc(p.title)}${NEW_TAB}</a></h2>
        <p class="next-meta"><span class="k">Up next</span> · ${bits}</p></div>
        <div class="next-actions"><a class="btn next" ${openAttrs(p)}>Open problem${icon('out')}${NEW_TAB}</a>
          <button class="btn" type="button" data-next-done="${esc(p.id)}">Mark solved</button>
          <button class="btn quiet" type="button" data-skip="${esc(p.id)}" aria-label="Skip ${esc(p.title)} for now">Skip</button></div>`
      : `<i class="next-dot" aria-hidden="true"></i><div class="next-body"><h2>You finished ${esc(currentSheet().name)}</h2><p class="next-meta">Every problem on this sheet is solved.</p></div>`;
    if (at) $('next').querySelector(at)?.focus({ preventScroll: true });
    if (animate) enter($('next'), { y: 14, duration: 420 });
    $('nextbar').innerHTML = p ? `<i class="next-dot" aria-hidden="true"></i><a ${openAttrs(p)}><span class="sr">Up next: </span>${esc(p.title)}${NEW_TAB}</a><button class="btn" type="button" data-next-done="${esc(p.id)}" aria-label="Mark solved: ${esc(p.title)}">Mark solved</button>` : '';
    placeNextbar();
  }
  markNext(changed);
  renderNotes();
}
// Under Up next: what is due again. Nothing to say = nothing shown.
function renderNotes() {
  const out = [];
  const due = state.marksOn ? dueList() : [];
  if (due.length) out.push(`<p class="now-line due">${icon('again')}<span>Revisit today: <a ${openAttrs(due[0])}>${esc(due[0].title)}${NEW_TAB}</a>${due.length > 1 ? ` and <a href="#progress">${due.length - 1} more</a>` : ''}</span></p>`);
  if (!isLinked() && !store.get('no-link-hint')) {
    out.push(`<p class="now-line">${icon('sync')}<span><a href="#settings">Connect LeetCode or GeeksforGeeks</a> and solved problems tick themselves</span><button class="icon-btn small" type="button" data-hide-hint aria-label="Hide this tip">${icon('x')}</button></p>`);
  }
  const html = out.join('');
  if ($('now-lines')._html !== html) { $('now-lines').innerHTML = html; $('now-lines')._html = html; }
}
$('now-lines').addEventListener('click', (e) => { if (e.target.closest('[data-hide-hint]')) { store.set('no-link-hint', true); renderNotes(); $('next').querySelector('[data-skip]')?.focus({ preventScroll: true }); } });

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-next-done]');
  if (b) {
    const id = b.dataset.nextDone, box = b.closest('#next, #nextbar');
    undoToast(id); // first: finishing a section has something better to say
    tick(id, true);
    if (!b.isConnected) box.querySelector('[data-next-done]')?.focus({ preventScroll: true });
    return;
  }
  const s = e.target.closest('[data-skip]');
  if (!s) return;
  state.skipped.add(s.dataset.skip);
  if (nextProblem()?.id === s.dataset.skip) state.skipped = new Set([s.dataset.skip]); // skipped them all: start over
  renderNow({ animate: true });
  $('next').querySelector('[data-skip]')?.focus({ preventScroll: true });
});
const undo = (id) => ({ label: 'Undo', run: () => tick(id, false) });
// The idea is fresh now: a note is one press away.
const addNote = (id) => (state.marksOn ? [{ label: markOf(id).note ? 'See your note' : 'Add a note', run: () => openDetails(id, true) }] : []);
const undoToast = (id) => toast(`Solved ${state.byId.get(id).title}`, { who: 'me', action: [...addNote(id), undo(id)] });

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
  const m = me.has(p.id), t = pt.has(p.id);
  return { '': true, todo: !m, mine: m, partner: t && !m, both: m && t && solvers(p.id).length === crew().length, noted: state.marks.has(p.id) }[f.status];
}
const ptFill = (id, n) => (isTrio() ? slices(id) : shade(n)); // the friend marker in a row
const chip = (p) => p.plus ? '<span class="tag" title="Needs a TUF+ subscription: no free copy of this exact problem">TUF+</span>'
  : p.site === 'GfG' ? '<span class="tag" title="Opens a free copy on GeeksforGeeks">GfG</span>'
  : p.site === 'C360' ? '<span class="tag" title="Opens a free copy on Code360 (Coding Ninjas)">C360</span>'
  : p.tuf && !p.site ? '<span class="tag" title="Opens on takeuforward">TUF</span>' : '';
const markIcon = (id) => (isDue(id) ? 'again' : state.marks.get(id)?.note ? 'note' : state.marks.has(id) ? 'again' : 'more');
function lineHTML(p, me, pt, pid) {
  const m = me.has(p.id), by = solvers(p.id), t = by.length > 0, id = esc(p.id), group = isGroup();
  return `<li class="line${m ? ' mine' : ''}${t ? ' theirs' : ''}${t && state.fresh.has(p.id) ? ' fresh' : ''}${state.marks.has(p.id) ? ' marked' : ''}" data-id="${id}" data-by="${by.join()}"${group && t ? ` style="--pc:${ptFill(p.id, by.length)}"` : ''}>
    <label class="berth me"><input type="checkbox" class="tick" ${m ? 'checked' : ''} aria-label="${esc(p.title)}: solved by you"><span class="box">${icon('check', '')}</span></label>
    ${pid ? `<span class="berth pt" role="img" aria-label="${esc(friendLabel(p.id))}" title="${esc(friendLabel(p.id))}"><i></i></span>` : ''}
    <a class="pname" ${openAttrs(p)}><span class="t">${esc(p.title)}</span>${icon('out', 'out')}${NEW_TAB}</a>
    <span class="meta">${group ? `<span class="ins" aria-hidden="true">${crew().map((uid) => `<span class="in${by.includes(uid) ? ' on' : ''}${hue(uid)}" data-in="${uid}" title="${esc(nameOf(uid))}">${esc(badge.get(uid) || '')}</span>`).join('')}</span>` : ''}<span class="slot">${chip(p)}</span><span class="diff ${p.diff || ''}">${p.diff || p.tier || ''}</span></span>
    <button class="icon-btn more" type="button" data-more aria-label="Details for ${esc(p.title)}">${icon(markIcon(p.id))}</button></li>`;
}
const friendLabel = (id) => { const by = solvers(id).map(nameOf); return by.length ? `${listNames(by)} solved this` : isGroup() ? 'None of these friends has solved this yet' : `${nameOf(partnerId())} hasn't solved this yet`; };
// Groups you've finished fold into one line, so a section opens on what's left. Not while filtering: then you asked to see them.
const unfolded = new Set();
const foldKey = (p) => `${state.sheet}|${p.sec}|${p.sub}`;
function rowsHTML(items, me, pt, pid, fold = false) {
  const parts = [];
  for (const p of items) { const last = parts.at(-1); last && last.sub === p.sub ? last.items.push(p) : parts.push({ sub: p.sub, items: [p] }); }
  return parts.map(({ sub, items: list }) => {
    const folded = fold && sub && list.length > 2 && !unfolded.has(foldKey(list[0])) && list.every((p) => me.has(p.id));
    if (folded) return `<h3 class="subh"><button class="fold" type="button" data-unfold="${esc(foldKey(list[0]))}" aria-expanded="false">${esc(sub)}<span>All ${list.length} solved</span>${icon('down')}</button></h3>`;
    return `${sub ? `<h3 class="subh">${esc(sub)}</h3>` : ''}<ul class="lines${fold ? '' : ' far'}" style="--n:${list.length}">${list.map((p) => lineHTML(p, me, pt, pid)).join('')}</ul>`;
  }).join('');
}

function renderList() {
  const me = mine(), pt = theirs(), pid = partnerId();
  for (const o of $('f-status').options) { if (['partner', 'both'].includes(o.value)) o.hidden = o.disabled = !pid; if (o.value === 'noted') o.hidden = o.disabled = !state.marksOn; }
  if ($('f-status').selectedOptions[0].disabled) $('f-status').value = ''; // the last friend is gone
  const f = filters(), on = filtering();
  $('list').classList.toggle('solo', !pid);
  $('f-status').querySelector('[value="partner"]').textContent = isGroup() ? "A friend solved, I haven't" : "Friend solved, I haven't";
  $('f-status').querySelector('[value="both"]').textContent = isGroup() ? 'Solved by all of us' : 'Solved by both';
  $('list').classList.toggle('group', isGroup());
  $('v-sheet').classList.toggle('trio', isTrio());
  let shown = 0;
  $('rows').innerHTML = groups().map((g) => {
    const items = on ? g.items.filter((p) => matches(p, f, me, pt)) : g.items;
    if (!items.length) return '';
    shown += items.length;
    const open = on || state.open.has(openKey(g));
    return `<section class="coach${open ? ' is-open' : ''}" data-sec="${g.idx}">
      <h2 class="coach-h"><button type="button" class="coach-toggle" aria-expanded="${open}" aria-controls="cb-${g.idx}">${icon('chev', 'chev')}<span class="cname">${esc(g.name)}</span>
        <span class="tally">${on ? `<span class="t-match">${items.length} shown</span>` : ''}<span class="t-pair"><b class="c-me" data-me></b>${pid && (!isGroup() || isTrio()) ? '<b class="c-pt" data-pt></b>' : ''}${isTrio() ? '<b class="c-pt two" data-p2></b>' : ''}<span class="t-of"><span class="sl">/ </span>${g.items.length}<span class="word"> problems</span></span></span><span class="strip" aria-hidden="true">${g.items.map((p) => `<i class="d" data-id="${esc(p.id)}"></i>`).join('')}</span></span></button></h2>
      <div class="coach-body" id="cb-${g.idx}"${open ? '' : ' hidden'}>${open ? rowsHTML(items, me, pt, pid, !on) : ''}</div></section>`;
  }).join('') || '<div class="empty"><p class="empty-t">No problems match</p><p>Clear the filters to see the whole sheet.</p><button type="button" class="btn" data-clear>Clear filters</button></div>';
  if (shown > 10 && on) $('rows').insertAdjacentHTML('beforeend', `<p class="result-count"><span>${plural(shown, 'problem matches', 'problems match')}</span><button class="link" type="button" data-clear>Clear filters</button></p>`);
  $('result-count').textContent = on && shown ? `${plural(shown, 'problem matches', 'problems match')}` : '';
  $('f-clear').hidden = !on || !shown;
  refreshDots();
  markNext();
  refreshCounts();
  watchFresh();
}
function clearFilters(draw = true) {
  $('f-diff').value = $('f-status').value = '';
  if (draw) { renderList(); enter($('rows'), { y: 6 }); }
}
for (const id of ['f-diff', 'f-status']) $(id).addEventListener('change', () => { renderList(); enter($('rows'), { y: 6 }); });

function renderSheet() {
  renderSwitch(); renderDuo(); renderMap(); $('sheet-name').textContent = currentSheet().name;
  shownNext = null; $('next').innerHTML = '';
  renderNow(); renderList();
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
  const t = e.target.closest('.coach-toggle');
  if (t) {
    const sec = t.closest('.coach'), opening = t.getAttribute('aria-expanded') !== 'true';
    // folding a section whose heading is stuck to the top: go back to its start first
    if (!opening && sec.getBoundingClientRect().top < t.getBoundingClientRect().top - 1) sec.scrollIntoView({ block: 'start', behavior: 'instant' });
    return setOpen(sec, opening);
  }
  if (e.target.closest('[data-clear]')) { clearFilters(); $('f-status').focus(); }
});
$('f-clear').addEventListener('click', () => { clearFilters(); $('f-status').focus(); });

// ---------- in-place updates (no re-render, so focus and scroll stay put) ----------
export function paintDot(dot, m, n, fresh) {
  dot.classList.toggle('m', m); dot.classList.toggle('p', n > 0); dot.classList.toggle('fresh', fresh);
  dot.classList.toggle('not-all', n > 0 && n < crew().length); // not everyone yet: no ring
  if (n && isGroup() && !isTrio()) dot.style.setProperty('--pc', shade(n)); else dot.style.removeProperty('--pc');
  const tri = n > 0 && isTrio();
  dot.classList.toggle('tri', tri);
  if (tri) dot.style.setProperty('--pie', slices(dot.dataset.id, m)); else dot.style.removeProperty('--pie');
}
function refreshDots() {
  const me = mine();
  for (const dot of $('v-sheet').querySelectorAll('.d[data-id]')) { const { id } = dot.dataset, n = solvers(id).length; paintDot(dot, me.has(id), n, n > 0 && state.fresh.has(id)); }
}
function refreshProblem(id, landed, who) {
  const m = mine().has(id), by = solvers(id), t = by.length > 0, fresh = t && state.fresh.has(id);
  for (const line of $('rows').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) {
    line.classList.toggle('mine', m); line.classList.toggle('theirs', t); line.classList.toggle('fresh', fresh);
    line.querySelector('.tick').checked = m;
    const pt = line.querySelector('.berth.pt');
    if (pt) { pt.title = friendLabel(id); pt.setAttribute('aria-label', pt.title); }
    line.dataset.by = by.join();
    if (t && isGroup()) line.style.setProperty('--pc', ptFill(id, by.length)); else line.style.removeProperty('--pc');
    for (const el of line.querySelectorAll('[data-in]')) el.classList.toggle('on', by.includes(el.dataset.in));
    if (landed && !reduced()) (who === 'me' ? line.querySelector('.box') : pt?.firstElementChild)?.animate([{ transform: 'scale(.7)' }, { transform: 'none' }], { duration: 420, easing: SPRING });
  }
  for (const dot of $('v-sheet').querySelectorAll(`.d[data-id="${CSS.escape(id)}"]`)) {
    paintDot(dot, m, by.length, fresh);
    if (!landed || reduced()) continue;
    dot.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.5)', offset: .5 }, { transform: 'scale(1)' }], { duration: 620, easing: OUT });
    if (m && t && by.length === crew().length && !dot.closest('.strip')) drawDotLoop(dot);
  }
}
// All of you have it now: a rice-flour loop draws itself around the dot.
function drawDotLoop(dot) {
  dot.classList.add('drawing');
  dot.innerHTML = '<svg class="d-loop" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" pathLength="1" transform="rotate(-90 10 10)"/></svg>';
  dot.querySelector('circle').animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay: 180, easing: OUT, fill: 'backwards' });
  setTimeout(() => { dot.innerHTML = ''; dot.classList.remove('drawing'); }, 700);
}
function refreshCounts(roll = false) {
  const me = mine(), ids = crew(), sheet = currentSheet(), midnight = startOfDay();
  for (const el of $('duo').querySelectorAll('[data-uid]')) {
    const { uid } = el.dataset, solved = sheet.items.filter((p) => doneSet(uid).has(p.id)), n = solved.length, today = solved.filter((p) => solvedAt(uid, p.id) >= midnight).length;
    setNum(el.querySelector('[data-n]'), n, roll);
    setNum(el.querySelector('[data-today]'), today, roll);
    el.querySelector('[data-today]').classList.toggle('on', today > 0);
    el.classList.toggle('active', today > 0);
    const last = el.querySelector('[data-last]'), p = last && solved.reduce((a, b) => (solvedAt(uid, b.id) > (a ? solvedAt(uid, a.id) : 0) ? b : a), null);
    if (last) { last.hidden = !p; if (p && !last.firstChild) last.innerHTML = 'Last: <button class="link" type="button" data-goto></button>'; const b = last.querySelector('button'); if (p && b.dataset.goto !== p.id) { b.dataset.goto = p.id; b.textContent = p.title; last.title = `${p.title}, ${p.section}`; } }
    if (el.querySelector('[data-pct]')) el.querySelector('[data-pct]').textContent = Math.floor((n / sheet.items.length) * 100); // 100 only when it's all done
  }
  // A group that was folded as all solved, and no longer is.
  for (const f of $('rows').querySelectorAll('.fold')) {
    const items = sheet.items.filter((p) => foldKey(p) === f.dataset.unfold);
    if (!items.every((p) => me.has(p.id))) f.parentElement.outerHTML = rowsHTML(items, me, theirs(), partnerId(), true);
  }
  for (const g of groups()) {
    const a = g.items.filter((p) => me.has(p.id)).length, bs = ids.map((uid) => g.items.filter((p) => doneSet(uid).has(p.id)).length), b = bs[0] || 0, n = g.items.length;
    const counts = `you ${a}${ids.map((uid, i) => `, ${nameOf(uid)} ${bs[i]}`).join('')}, of ${n}`;
    const cl = $('map').querySelector(`[data-sec="${g.idx}"]`), both = !!ids.length && a === n && bs.every((x) => x === n);
    if (both && roll && !cl.classList.contains('both') && !reduced()) cl.querySelector('.cl-dots').animate([{ transform: 'scale(.97)' }, { transform: 'none' }], { duration: 600, easing: SPRING });
    cl.classList.toggle('both', both);
    cl.setAttribute('aria-label', `${spokenName(g.name)}: ${counts}`);
    const sec = coach(g.idx);
    if (!sec) continue;
    setNum(sec.querySelector('[data-me]'), a, roll);
    setNum(sec.querySelector('[data-pt]'), b, roll);
    setNum(sec.querySelector('[data-p2]'), bs[1] || 0, roll);
    sec.querySelector('.t-pair').classList.toggle('zero', !a && (isTrio() ? !b && !bs[1] : !b || isGroup()));
    sec.classList.toggle('done-me', a === n);
    sec.querySelector('.coach-toggle').setAttribute('aria-label', `${g.name}: ${counts}`);
  }
}
// Your own finished section: its dots ripple once.
function celebrate({ sec, id }) {
  toast(`You finished ${groups().find((g) => g.idx === sec).name}`, { who: 'me', ms: 4200, action: undo(id) });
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
  if (local && landed.size) { const p = currentSheet().items.find((x) => landed.has(x.id)); if (p && groups().find((g) => g.idx === p.sec).items.every((x) => mine().has(x.id))) celebrate(p); }
});
function refreshMark(line) {
  const { id } = line.dataset, use = line.querySelector('[data-more] use'), href = `#i-${markIcon(id)}`;
  line.classList.toggle('marked', state.marks.has(id));
  if (use.getAttribute('href') !== href) use.setAttribute('href', href);
}
on('marks', (id) => {
  $('rows').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`).forEach(refreshMark);
  renderNotes();
  refreshAsk();
});
// After new data from the server: same page, new facts. Rebuild only what changed shape.
let shape = '';
export function syncSheet() {
  const now = [crew().join(), state.marksOn, friends().map((p) => p.id + p.display_name).join(), nameOf(state.me.id), [state.me.id, ...crew()].map((id) => Object.values(state.links).map((m) => m.get(id)?.username)).join()].join('|');
  if (now !== shape || !$('map').childElementCount) { shape = now; renderSheet(); return; }
  if (menu !== menuOrder() && document.activeElement !== $('compare')) renderDuo();
  const me = mine();
  for (const line of $('rows').querySelectorAll('.line')) {
    if (line.classList.contains('mine') !== me.has(line.dataset.id) || line.dataset.by !== solvers(line.dataset.id).join()) refreshProblem(line.dataset.id);
    refreshMark(line);
  }
  refreshDots(); refreshCounts(); renderNow();
}

phoneMQ.addEventListener('change', () => { if (state.me && state.data && state.crew.length > 4) emit('all'); }); // a phone fits fewer friends

// A friend's ticks that arrived live stay marked until you've looked at them.
const seenIO = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) { clearTimeout(target._seen); if (isIntersecting) target._seen = setTimeout(() => markSeen(target.dataset.id), 2500); }
}, { threshold: .9 });
function watchFresh() { seenIO.disconnect(); for (const line of $('rows').querySelectorAll('.line.fresh')) seenIO.observe(line); }
function markSeen(id) { if (state.fresh.delete(id)) refreshProblem(id); }

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !state.me || hidden() || document.querySelector('dialog[open]') || e.target.closest('input:not(.tick), select, textarea')) return;
  const rows = [...$('rows').querySelectorAll('.is-open .line')];
  const at = rows.indexOf(e.target.closest('.line'));
  const to = { j: at + 1, k: at < 0 ? 0 : at - 1 }[e.key];
  if (to !== undefined && rows[to]) {
    e.preventDefault();
    rows[to].querySelector('.tick').focus({ preventScroll: true });
    rows[to].scrollIntoView({ block: 'nearest', behavior: 'instant' });
  } else if (e.key === 'j' && !rows.length) { e.preventDefault(); step(1); }
  else if (e.key === '[' || e.key === ']') { e.preventDefault(); step(e.key === ']' ? 1 : -1); }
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
export function remember(id) {
  hideAsk();
  if (openQuestion(id)) saveOpened([{ id, at: Date.now() }, ...opened().filter((o) => o.id !== id)]);
}
function rememberOpen(e) {
  const a = e.target.closest?.('a[data-open]');
  if (a && state.me && (e.type !== 'auxclick' || e.button === 1)) remember(a.dataset.open);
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
    ${again && markOf(p.id).note ? '<div class="ask-note"><button class="link" type="button" data-ask-note aria-expanded="false">Show my note</button></div>' : ''}<div class="ask-row">${again ? b('still', 'Yes', 'primary') + b('again', 'Not really')
      : b('yes', 'Solved', 'primary') + (state.marksOn ? b('help', 'Solved with help') : '') + b('no', 'Not yet')}</div>`;
  box.hidden = false;
  if (document.activeElement.matches('[data-open]:focus-visible')) box.querySelector('[data-ask]').focus(); // came back with the keyboard
  if (wasHidden) box.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: reduced() ? 200 : 420, easing: SPRING });
}
const hideAsk = () => { $('ask').hidden = true; };
// The question answers itself when its problem gets ticked, or its Revisit date moves, some other way.
function refreshAsk() { if (!$('ask').hidden && !openQuestion($('ask').dataset.id)) { hideAsk(); showAsk(); } }
$('ask').addEventListener('click', (e) => {
  const n = e.target.closest('[data-ask-note]');
  if (n) { n.parentElement.innerHTML = `<p class="own-note" tabindex="-1">${esc(markOf($('ask').dataset.id).note)}</p>`; $('ask').querySelector('.own-note').focus(); return; }
  const what = e.target.closest('[data-ask]')?.dataset.ask;
  if (!what) return;
  const { id } = $('ask').dataset;
  forgetOpened([id]);
  hideAsk();
  if (what === 'yes') { undoToast(id); tick(id, true); }
  if (what === 'help') { tick(id, true); revisitIn(id, 3); toast('Solved. It comes back in 3 days.', { who: 'me', action: addNote(id) }); }
  if (what === 'still' || what === 'again') answerRevisit(id, what === 'still');
  showAsk();
  ($('ask').hidden ? $('v-sheet').hidden ? document.querySelector('main.page:not([hidden])') : $('next').querySelector('[data-open]') : $('ask').querySelector('[data-ask]'))?.focus({ preventScroll: true });
});
