// Shared by every page of the app: the database client, what's in memory, motion, toasts and dialogs.
import { createClient } from './vendor/supabase-js-2.120.0.js'; // self-hosted: some networks block cdn.jsdelivr.net
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Every request to the server leaves a step in the error log; answers that shouldn't happen are reported (steps.js).
const none = () => {};
export const applog = window.applog || { step: none, report: none, caught: none }; // an ad blocker may stop steps.js
const { step, report, caught } = applog;
export { report, caught };
// A request that never gets an answer is stopped, or everything waiting for it would wait forever.
// (Not AbortSignal.timeout: supabase-js takes that for a network error and asks up to three more times.)
export const limit = (ms) => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; };
async function logged(url, opts) {
  const { pathname } = new URL(url, location.href), method = opts?.method || 'GET';
  const what = `${method} ${pathname.replace(/^\/(rest|functions)\/v1/, '')}`;
  const t = performance.now();
  let res;
  try { res = await fetch(url, { ...opts, signal: limit(pathname.startsWith('/functions/') ? 45e3 : method === 'GET' ? 30e3 : 15e3) }); } catch (err) { step(`${what} no answer: ${err.message}`); throw err; }
  step(`${what} ${res.status} ${Math.round(performance.now() - t)}ms`);
  if (res.status < 400) return res;
  const why = await res.clone().json().catch(() => ({}));
  const text = `${res.status} ${why.code || why.error_code || ''} ${why.message || why.msg || why.error || ''}`;
  // Wrong password, taken name, "sign in first": normal. Sign-up refusals are kept, to see where new people get stuck.
  if (res.status >= 500) report(what, text);
  else if (what.endsWith('/signup')) report(what, text, 'warn');
  else if (what.includes('/auth/') || /\/(account|recover|leetcode)$/.test(what) || ['P0001', '23514'].includes(why.code)) step(`${what} said ${text}`);
  else report(what, text, 'warn');
  return res;
}
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: logged } });
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// What to tell the person about an error. Without an answer the browser's own words are "Failed to fetch" and the like.
export const plain = (err, status = err.status) => (status >= 500 || /fetch|network|load failed|abort|timed out/i.test(`${err.name} ${err.message}`)
  ? "Couldn't reach the server. Check your connection and try again." : err.message);

// localStorage can be full, blocked or hold something unreadable. None of that may break the app.
export const store = {
  get(key, fallback = null) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
  text(key) { try { return localStorage.getItem(key); } catch { return null; } },
  setText(key, value) { try { localStorage.setItem(key, value); } catch { /* kept for this visit only */ } },
  drop(key) { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } },
  keys() { try { return Object.keys(localStorage); } catch { return []; } },
};

export const state = {
  data: null,            // { sheets: [{ key, name, items, groups }] }
  byId: new Map(),       // problem id -> problem, as the sheet on screen has it (see sheetFirst)
  me: null,              // auth user
  profile: null,         // my row: { id, username, display_name, discoverable }
  people: [],            // everyone I'm connected to: { id, username, display_name, kind, solved, today } (kind: friend | received | sent | blocked)
  crew: [],              // ids of the friends on the sheet, in the order they were picked
  profiles: new Map(),   // id -> display_name (me and my friends)
  done: new Map(),       // user_id -> Set(problem_id)
  at: new Map(),         // `${user_id}|${problem_id}` -> time solved (ms)
  marks: new Map(),      // problem id -> { note, revisit_on, stage } (mine only)
  marksOn: false,        // my notes are known on this device, so they can be shown and changed
  links: { leetcode: new Map(), gfg: new Map() }, // site -> user_id -> { username, checked_at } (auto-tick)
  sheet: store.text('sheet') || 'a2z',
  open: new Set(), // sections unfolded on the sheet, as `sheet::section`; every visit starts folded
  skipped: new Set(),    // Up next suggestions turned down this visit
  fresh: new Set(),      // friend's ticks that arrived live and haven't been seen yet
  online: navigator.onLine,
};

// ---------- events: the data layer says what changed, pages redraw what they show ----------
const listeners = new Map();
export const on = (name, fn) => { listeners.set(name, [...(listeners.get(name) || []), fn]); };
export const emit = (name, detail) => { for (const fn of listeners.get(name) || []) fn(detail); };

// ---------- facts about people and problems ----------
export const doneSet = (uid) => state.done.get(uid) || state.done.set(uid, new Set()).get(uid);
export const mine = () => doneSet(state.me.id);
export const CREW_MAX = 6;
export const crewMax = () => (phoneMQ.matches ? 4 : CREW_MAX); // as many initials as fit in a row
export const crew = () => state.crew.slice(0, crewMax());
export const partnerId = () => state.crew[0] || null; // the friend, when there is just one
export const isGroup = () => crew().length > 1;
// Two friends each have a colour: pink, then blue. With more, pink says how many of them solved it.
export const isTrio = () => crew().length === 2;
export const hue = (uid) => (isTrio() && uid === crew()[1] ? ' two' : '');
export const solvers = (id) => crew().filter((uid) => doneSet(uid).has(id));
// The friends' part of a dot, or with `me` the whole dot: one colour each, in equal slices. For two friends only.
export function slices(id, me = false) {
  const c = [me && 'var(--me)', ...crew().map((uid, i) => doneSet(uid).has(id) && ['var(--pt)', 'var(--p2)'][i])].filter(Boolean);
  return c.length === 3 ? `conic-gradient(${c[1]} 33.4%, ${c[2]} 0 66.7%, ${c[0]} 0)` : c.length === 2 ? `linear-gradient(90deg, ${c[0]} 50%, ${c[1]} 0)` : c[0] || '';
}
export const theirs = () => { const sets = crew().map(doneSet); return { has: (id) => sets.some((s) => s.has(id)) }; }; // solved by any friend on the sheet
export const friends = () => state.people.filter((p) => p.kind === 'friend');
// Whoever solved something today comes first, then whoever has solved the most.
export const byActivity = (list) => list.slice().sort((a, b) => b.today - a.today || b.solved - a.solved || a.display_name.localeCompare(b.display_name));
export const nameOf = (id) => state.profiles.get(id) || 'Friend';
export const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');
// One letter each; two when a letter is taken twice, a number when even that is the same.
export function initials(ids) {
  const of = (id, n) => { const [a, b] = nameOf(id).replace(/ \(@.*/, '').trim().split(/\s+/).map((w) => [...w]); return (n === 1 ? a[0] : a[0] + ((b ? b[0] : a[1]) || '')).toUpperCase(); };
  const one = ids.map((id) => of(id, 1));
  const two = ids.map((id, i) => (one.filter((x) => x === one[i]).length > 1 ? of(id, 2) : one[i]));
  return new Map(ids.map((id, i) => [id, two.filter((x) => x === two[i]).length > 1 ? one[i] + (two.slice(0, i).filter((x) => x === two[i]).length + 1) : two[i]]));
}
// Finds people: does a name contain every word that was typed?
export const finder = (text) => { const words = text.toLowerCase().replace(/@/g, '').split(/\s+/).filter(Boolean); return (name) => words.every((w) => name.toLowerCase().includes(w)); };
export const atKey = (uid, pid) => `${uid}|${pid}`;
export const solvedAt = (uid, pid) => state.at.get(atKey(uid, pid)) || 0;
export const currentSheet = () => state.data.sheets.find((s) => s.key === state.sheet) || state.data.sheets[0];
// The two sheets name some problems differently and put them in other sections: byId follows the sheet on screen.
export const sheetFirst = () => { for (const p of currentSheet().items) state.byId.set(p.id, p); };
export const DAY = 86400e3;
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// A calendar date in the person's own time zone, as the database stores it: 2026-12-22
export const dateKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const addDays = (n, t = Date.now()) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const DATE_Y = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export function dayName(t) {
  const days = Math.round((startOfDay() - startOfDay(t)) / DAY);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days === -1) return 'tomorrow';
  return (new Date(t).getFullYear() === new Date().getFullYear() ? DATE : DATE_Y).format(t);
}
export const onDay = (t) => { const d = dayName(t); return /\d/.test(d) ? `on ${d}` : d; };

// The sites that tick by themselves (links.js), and whether I have connected one.
export const SITES = {
  leetcode: { name: 'LeetCode', max: 40, help: 'Your username, as on your LeetCode profile. Ticks your last 20 solves, then every new one.' },
  gfg: { name: 'GeeksforGeeks', max: 60, help: 'The last part of your GfG profile link. Ticks everything you solved there.' },
};
export const isLinked = () => Object.values(state.links).some((m) => m.has(state.me.id));
const SITE = { GfG: 'GeeksforGeeks', C360: 'Code360', TUF: 'takeuforward' };
export const siteOf = (p) => (p.site ? SITE[p.site] || p.site : p.tuf ? 'takeuforward' : 'LeetCode');
// LeetCode problems use their slug as id; problems only on takeuforward carry their TUF slug.
export const problemUrl = (p) => p.url || (p.tuf
  ? `https://takeuforward.org/practice/dsa/${encodeURIComponent(p.tuf)}`
  : `https://leetcode.com/problems/${p.id}/`);
// data-open lets the app ask "Did you solve it?" when the person comes back.
export const openAttrs = (p) => `href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener"`;
export const NEW_TAB = '<span class="sr"> (opens in a new tab)</span>';

// Short labels for the map only; headings and aria-labels keep the full name.
const SHORT = {
  'Beginner Problems': 'Beginner', 'Strings (Basic and Medium)': 'Strings I', 'Strings (Advanced Algo)': 'Strings II',
  'Linked-List': 'Linked List', 'Bit Manipulation': 'Bits', 'Greedy Algorithms': 'Greedy',
  'Sliding Window / 2 Pointer': 'Window', 'Stack / Queues': 'Stacks', 'Binary Search Trees': 'BST',
  'Dynamic Programming': 'DP', 'Arrays & Hashing': 'Arrays', 'Two Pointers': 'Pointers', 'Sliding Window': 'Window',
  'Heap / Priority Queue': 'Heaps', 'Advanced Graphs': 'Adv. Graphs', '1-D Dynamic Programming': '1-D DP',
  '2-D Dynamic Programming': '2-D DP', 'Backtracking': 'Backtrack', 'Math & Geometry': 'Maths', 'Binary Trees': 'Trees',
};
export const shortName = (section) => SHORT[section] || section;
// Read out: first the name on the screen, because that is what someone who controls the page by voice says, then the full one.
export const spokenName = (section) => (section.replaceAll('-', ' ').includes(shortName(section)) ? section : `${shortName(section)}, ${section}`);

// ---------- motion ----------
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => reduceMQ.matches;
export const phoneMQ = matchMedia('(max-width: 760px)');
export const SPRING = CSS.supports('transition-timing-function', 'linear(0, 1)')
  ? 'linear(0, 0.034 1.3%, 0.14 2.9%, 0.31 4.9%, 0.53 7.6%, 0.74 10.7%, 0.88 14%, 0.97 17.6%, 1.02 21.6%, 1.04 26%, 1.035 31%, 1.015 38%, 1 46%, 0.996 56%, 1)'
  : 'cubic-bezier(0.16, 1, 0.3, 1)';
export const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EXIT = 'cubic-bezier(0.4, 0, 1, 1)';

// New content settles in from where it came from. Starts part-visible, so a slow frame never shows an empty page.
export function enter(el, { x = 0, y = 0, duration = 260 } = {}) {
  if (!el || document.hidden) return;
  el.animate(reduced() ? [{ opacity: .4 }, { opacity: 1 }] : [{ opacity: .25, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: 'none' }],
    { duration: reduced() ? 120 : duration, easing: OUT });
}

// A number that changed rolls in from below (or above, when it went down).
export function setNum(el, n, roll = false) {
  if (!el || el.textContent === String(n)) return;
  const old = +el.textContent;
  const known = el.textContent !== '' && !Number.isNaN(old);
  el.textContent = n;
  if (!roll || reduced() || !known) return;
  el.animate([{ transform: `translateY(${n > old ? .35 : -.35}em)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: SPRING });
}

// ---------- toast: one line, sometimes with one thing to press ----------
// Time to reach a button: the clock stops while the pointer or the focus is on it, but never beyond `until`.
let toastTimer, toastBack = null; // toastBack: where the focus was before it went to the toast
$('toast')?.addEventListener('focusin', (e) => { const t = $('toast'); if (!t.contains(e.relatedTarget)) toastBack = e.relatedTarget; t.onpointerenter?.(); });
$('toast')?.addEventListener('focusout', () => $('toast').onpointerleave?.());
// action: { label, run }, or two of them. Returns what closes this message early.
export function toast(msg, { ms = 3200, who = null, action = null, until = Infinity } = {}) {
  const t = $('toast'), actions = [action || []].flat();
  t.getAnimations().forEach((a) => a.cancel());
  t.innerHTML = `${who ? `<span class="td ${who}" aria-hidden="true"></span>` : ''}<span>${esc(msg)}</span>${actions.map((a) => `<button type="button">${esc(a.label)}</button>`).join('')}`;
  t.hidden = false;
  t.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: SPRING });
  const close = () => {
    clearTimeout(toastTimer);
    t.onpointerenter = t.onpointerleave = null;
    if (t.contains(document.activeElement)) sameControl(toastBack)?.focus({ preventScroll: true });
    const out = t.animate([{ opacity: 1 }, { opacity: 0, transform: reduced() ? 'none' : 'translateY(8px) scale(.98)' }], { duration: 180, easing: EXIT, fill: 'forwards' });
    out.onfinish = () => { t.hidden = true; out.cancel(); };
  };
  const wait = (time) => { clearTimeout(toastTimer); if (Math.min(time, until) < Infinity) toastTimer = setTimeout(close, Math.min(time, until - Date.now())); };
  const arm = () => wait(actions.length ? Math.max(ms, 6000) : ms);
  t.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { close(); actions[i].run(); }; });
  const mine = t.onpointerenter = () => wait(Infinity);
  t.onpointerleave = arm;
  arm();
  return () => { if (t.onpointerenter === mine) close(); };
}

export function setBusy(btn, busy, label) {
  btn.disabled = busy;
  btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  if (label) btn.textContent = label;
}

// The same control after its page was drawn again. The old one still knows where it was (a problem can be listed on two days).
const which = (el) => [el.closest('[data-row]')?.dataset.row, el.closest('[data-id]')?.dataset.id, el.id, JSON.stringify(el.dataset)].join();
export const sameControl = (el) => (!el || el.isConnected ? el : [...document.querySelectorAll('main:not([hidden]) :is(a, button, select)')].find((x) => which(x) === which(el)));

// ---------- dialog: centred on a laptop, a sheet you can drag down on a phone ----------
const dlg = $('sheet');
export function openDialog(html, { onClose = null } = {}) {
  dlg.innerHTML = html;
  dlg.onclick = dlg.onsubmit = dlg.onchange = null;
  dlg.onclose = () => { dlg.onclose = null; onClose?.(); };
  if (!dlg.open) dlg.showModal();
  return dlg;
}
// A late answer must not touch the dialog that is open by then.
export const onScreen = (el) => dlg.open && el.isConnected;
// Closes on [data-close], or when the press began beside the box. Its own padding, or a text selection that ends outside, must not close it.
export function closable(d) {
  let beside = false;
  d.addEventListener('pointerdown', (e) => { const r = d.getBoundingClientRect(); beside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); });
  d.addEventListener('click', (e) => { if ((beside && e.target === d) || e.target.closest('[data-close]')) d.close(); });
}
closable(dlg);
// What a press brought up (a window, the page behind one, the next question in place of the one just answered) lies under the finger:
// the rest of a double or triple tap, or a held Enter, must not press it.
let tap = null;
addEventListener('click', (e) => {
  const now = { at: e.timeStamp, x: e.clientX, y: e.clientY, in: e.target.closest?.('dialog, [data-next-done], [data-ask], [data-rev]') };
  const second = tap && e.detail && now.in !== tap.in && now.at - tap.at < 400 && Math.hypot(now.x - tap.x, now.y - tap.y) < 30;
  tap = second ? { ...tap, at: now.at } : now;
  if (second) { e.preventDefault(); e.stopPropagation(); }
}, true);
addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter' && !e.target.closest?.('textarea')) e.preventDefault(); }, true);

let drag = null;
dlg.addEventListener('pointerdown', (e) => {
  if (!phoneMQ.matches || !e.target.closest('h2')) return; // the heading is the grip, everything below it scrolls
  drag = { y: e.clientY, t: e.timeStamp, dy: 0, id: e.pointerId };
});
dlg.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.dy = Math.max(0, e.clientY - drag.y);
  if (drag.dy > 6 && !dlg.hasPointerCapture(drag.id)) dlg.setPointerCapture(drag.id);
  dlg.style.transform = `translateY(${drag.dy}px)`;
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { dy, t } = drag;
  drag = null;
  dlg.style.transform = '';
  if (!dy) return;
  if (e.type === 'pointerup' && (dy > 110 || dy / Math.max(1, e.timeStamp - t) > .6)) {
    dlg.close(); // first, so that it fades while it slides out
    dlg.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(100%)' }], { duration: 200, easing: OUT });
  } else dlg.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: SPRING });
};
dlg.addEventListener('pointerup', drop);
dlg.addEventListener('pointercancel', drop);

// ---------- server functions ----------
// Calls an Edge Function as the signed-in person (or nobody). Throws with the message to show.
export async function fnCall(name, body) {
  const { data } = await sb.auth.getSession();
  const res = await logged(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) },
    body: JSON.stringify(body),
  }).catch((err) => { throw new Error(plain(err)); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || `Request failed (${res.status}).`), { field: out.field, code: res.status });
  return out;
}
