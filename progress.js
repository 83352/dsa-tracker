// Progress: when each of you solved things. Days, not scores.
import { $, esc, icon, plural, state, on, doneSet, crew, hue, nameOf, solvedAt, currentSheet, startOfDay, dayName, onDay, addDays, dateKey, openAttrs, NEW_TAB, sameControl, reduced } from './core.js';
import { dueList, answerRevisit, markOf } from './data.js';
import { openDetails } from './details.js';

const WEEKS = 18;
const view = $('v-progress');
let picked = null; // with several friends on the sheet, this page shows one of them at a time
const friendHere = () => (crew().includes(picked) ? picked : crew()[0] || null);
let days = 7; // how many active days the list shows
const read = new Set(); // due problems whose note is shown: first try to remember, then look
const whole = new Set(); // days shown in full, not just their first 8 problems

// day start -> [{ p, m, t }]: what each of us solved that day
function byDay() {
  const map = new Map();
  for (const [uid, who] of [[state.me.id, 'm'], [friendHere(), 't']]) {
    if (!uid) continue;
    for (const id of doneSet(uid)) {
      const at = solvedAt(uid, id);
      const p = state.byId.get(id);
      if (!at || !p) continue;
      const day = startOfDay(at);
      const list = map.get(day) || map.set(day, new Map()).get(day);
      const row = list.get(id) || list.set(id, { p, last: 0 }).get(id);
      row[who] = true;
      row.last = Math.max(row.last, at);
    }
  }
  return map;
}
const countOn = (map, day, who) => [...(map.get(day)?.values() || [])].filter((r) => r[who]).length;

function facts(map, who, name) {
  const today = startOfDay();
  const sum = (n) => { let s = 0; for (let i = 0; i < n; i++) s += countOn(map, startOfDay(addDays(-i)), who); return s; };
  let run = 0;
  for (let i = countOn(map, today, who) ? 0 : 1; countOn(map, startOfDay(addDays(-i)), who); i++) run++; // today not solved yet doesn't break a run
  let active = 0;
  for (let i = 0; i < 28; i++) if (countOn(map, startOfDay(addDays(-i)), who)) active++;
  const none = who === 'm' && ![...map.values()].some((day) => [...day.values()].some((r) => r.m)); // someone new: no row of zeros
  return `<div class="pace ${who === 'm' ? 'me' : 'pt'}"><h3><i class="d ${who === 'm' ? 'm' : 'p'}" aria-hidden="true"></i>${esc(name)}</h3>
    ${none ? '<p>Tick a problem, and today’s dot turns green.</p>' : `<p><b>${sum(7)}</b> in the last 7 days</p><p>Active <b>${active}</b> of 28 days</p>${run > 1 ? `<p><b>${run}</b> days in a row</p>` : ''}`}</div>`;
}
// Only when there's enough to go on, and only for yourself.
function finish(map) {
  const sheet = currentSheet();
  const left = sheet.items.filter((p) => !doneSet(state.me.id).has(p.id)).length;
  if (!left) return `You finished ${sheet.name}.`;
  let n = 0, active = 0;
  for (let i = 0; i < 28; i++) { const c = [...(map.get(startOfDay(addDays(-i)))?.values() || [])].filter((r) => r.m && sheet.has.has(r.p.id)).length; n += c; if (c) active++; }
  if (active < 4) return `${plural(left, 'problem')} left on ${sheet.name}.`;
  const when = new Date(addDays(Math.ceil(left / (n / 28))));
  return `${plural(left, 'problem')} left on ${sheet.name}. At the pace of your last 4 weeks, you'd finish around ${when.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`;
}

const noteHTML = (id) => (read.has(id) && markOf(id).note ? `<p class="own-note">${esc(markOf(id).note)}</p>` : '');
export function renderProgress() {
  const focused = view.contains(document.activeElement) && document.activeElement;
  const map = byDay();
  const pid = friendHere();
  const today = startOfDay();
  const monday = addDays(-((new Date(today).getDay() + 6) % 7), today); // weeks start on Monday
  const start = addDays(-(WEEKS - 1) * 7, monday);
  let cells = '', months = '', last = -1;
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = startOfDay(addDays(i, start));
    if (i % 7 === 0) { const mo = new Date(day).getMonth(); months += `<span>${mo !== last ? new Date(day).toLocaleDateString(undefined, { month: 'short' }) : ''}</span>`; last = mo; }
    if (day > today) { cells += '<i class="day none"></i>'; continue; }
    const m = countOn(map, day, 'm'), t = countOn(map, day, 't');
    const say = [m && `you ${m}`, t && `${nameOf(pid)} ${t}`].filter(Boolean).join(', ') || 'nothing solved';
    cells += `<i class="day" data-day="${day}" title="${esc(`${dayName(day)}: ${say}`)}"><i class="d${m ? ' m' : ''}${t ? ' p' : ''}"></i></i>`;
  }
  const order = [...map.keys()].sort((a, b) => b - a);
  const due = state.marksOn ? dueList() : [];
  const soon = state.marksOn ? [...state.marks].filter(([id, m]) => m.revisit_on > dateKey() && state.byId.has(id)).sort((a, b) => a[1].revisit_on.localeCompare(b[1].revisit_on)) : [];
  view.classList.toggle('two', !!hue(pid)); // the colour this friend has on the sheet
  view.innerHTML = `<div class="sub-head"><h1>Progress</h1>${crew().length > 1 ? `<span class="select"><select id="p-friend" aria-label="Friend on this page">${crew().map((id) => `<option value="${id}"${id === pid ? ' selected' : ''}>${esc(nameOf(id))}</option>`).join('')}</select>${icon('down')}</span>` : ''}</div>
    ${due.length || soon.length ? `<section class="block"><h2>Revisit</h2>${due.length ? `<ul class="plist">${due.map((p) => `<li class="prow" data-id="${esc(p.id)}"><span class="who"><a class="plain" ${openAttrs(p)}><b>${esc(p.title)}</b>${NEW_TAB}</a><span>${esc(p.section)}</span></span>${noteHTML(p.id)}<span class="pacts">${markOf(p.id).note ? `<button class="btn quiet" type="button" data-note aria-expanded="${read.has(p.id)}">${read.has(p.id) ? 'Hide note' : 'Show note'}</button>` : ''}<button class="btn" type="button" data-rev="still">I remember it</button><button class="btn quiet" type="button" data-rev="again">Not really</button></span></li>`).join('')}</ul>` : ''}
      ${soon.length ? `<p class="note">Coming up: ${soon.slice(0, 5).map(([id, m]) => `<button class="link" type="button" data-details="${esc(id)}">${esc(state.byId.get(id).title)}</button> ${onDay(Date.parse(`${m.revisit_on}T00:00`))}`).join(', ')}${soon.length > 5 ? `, and ${soon.length - 5} more` : ''}.</p>` : ''}</section>` : ''}
    <section class="block"><h2>Last ${WEEKS} weeks</h2><div class="cal" style="--weeks:${WEEKS}"><div class="cal-m" aria-hidden="true">${months}</div>
      <div class="cal-d" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
      <div class="cal-g" role="img" aria-label="One dot per day for the last ${WEEKS} weeks. The list below has the same solves in words.">${cells}</div></div>
      <div class="paces">${facts(map, 'm', nameOf(state.me.id))}${pid ? facts(map, 't', nameOf(pid)) : ''}</div>
      <p class="note">${esc(finish(map))}</p></section>
    <section class="block"><h2>Day by day</h2>${order.length ? order.slice(0, days).map((day) => dayHTML(map, day)).join('') : '<p class="note">Problems you solve show up here, grouped by day.</p>'}
      ${order.length > days ? '<button class="btn" type="button" data-more-days>Show earlier days</button>' : ''}</section>`;
  view._map = map;
  if (focused) sameControl(focused)?.focus({ preventScroll: true });
}
function dayHTML(map, day) {
  const rows = [...map.get(day).values()].sort((a, b) => b.last - a.last);
  const shown = whole.has(day) ? rows : rows.slice(0, 8);
  const name = dayName(day);
  return `<div class="dayrow" data-row="${day}"><h3>${name[0].toUpperCase()}${name.slice(1)}</h3><ul>${shown.map((r) => `<li><i class="d${r.m ? ' m' : ''}${r.t ? ' p' : ''}" aria-hidden="true"></i><button class="link" type="button" data-details="${esc(r.p.id)}">${esc(r.p.title)}</button><span class="sr">, ${r.m && r.t ? 'both of you' : r.m ? 'you' : esc(nameOf(friendHere()))}</span></li>`).join('')}
    ${rows.length > shown.length ? `<li><button class="link" type="button" data-all="${day}">${rows.length - shown.length} more</button></li>` : ''}</ul></div>`;
}
view.addEventListener('change', (e) => { if (e.target.id === 'p-friend') { picked = e.target.value; renderProgress(); } });
view.addEventListener('click', (e) => {
  const d = e.target.closest('[data-details]');
  if (d) return openDetails(d.dataset.details);
  if (e.target.closest('[data-more-days]')) { const was = days; days += 14; renderProgress(); view.querySelectorAll('.dayrow')[was]?.querySelector('button').focus(); return; }
  const all = e.target.closest('[data-all]');
  if (all) { whole.add(+all.dataset.all); renderProgress(); view.querySelectorAll(`[data-row="${all.dataset.all}"] button`)[8]?.focus({ preventScroll: true }); return; }
  const cell = e.target.closest('[data-day]');
  if (cell && view._map.has(+cell.dataset.day)) {
    const day = +cell.dataset.day;
    if (!view.querySelector(`[data-row="${day}"]`)) { days = [...view._map.keys()].filter((x) => x >= day).length; renderProgress(); }
    view.querySelector(`[data-row="${day}"]`).scrollIntoView({ block: 'center', behavior: reduced() ? 'instant' : 'smooth' });
    return;
  }
  const n = e.target.closest('[data-note]');
  if (n) { const { id } = n.closest('[data-id]').dataset; read.delete(id) || read.add(id); renderProgress(); return; }
  const rev = e.target.closest('[data-rev]');
  if (rev) {
    const { id } = rev.closest('[data-id]').dataset;
    answerRevisit(id, rev.dataset.rev === 'still');
    (view.querySelector('[data-rev]') || view).focus({ preventScroll: true });
  }
});
// "2 today" on the sheet leads here.
export const pickFriend = (uid) => { picked = uid; if (!view.hidden) renderProgress(); };
export const showToday = () => (view.querySelector(`[data-row="${startOfDay()}"]`) || view).scrollIntoView({ block: 'center', behavior: 'instant' });
const redraw = () => { if (state.me && state.data && !view.hidden) renderProgress(); };
for (const what of ['ticks', 'marks', 'all']) on(what, redraw);
