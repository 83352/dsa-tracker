// Everything the app loads and saves. Two rules:
//   1. The screen never waits for the network. The last known state is kept on this device and shown first.
//   2. A tick is never lost. It goes into a queue on this device and leaves the queue only once the server has it.
import { sb, state, store, emit, toast, report, caught, friends, crew, crewMax, CREW_MAX, isGroup, hue, mine, doneSet, atKey, solvedAt, nameOf, currentSheet, startOfDay, dateKey, addDays } from './core.js';

const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };
const key = (name) => `${name}:${state.me.id}`;
const shownIds = () => [state.me.id, ...state.crew];

// ---------- the problem list ----------
let dataReady = null;
export function loadData() {
  dataReady ||= fetch('data/problems.json')
    .then((r) => { if (!r.ok) throw new Error(`the problem list returned ${r.status}`); return r.json(); })
    .then((d) => {
      // compact rows: [id, title, diff, tier, sectionIndex, sub, tufSlug?, [site, url, access]?]
      for (const s of d.sheets) {
        s.items = s.rows.map(([id, title, diff, tier, sec, sub, tuf, link]) => ({
          id, title, diff: DIFF[diff] || null, tier: TIER[tier] || null, section: s.sections[sec], sec, sub: sub || null, tuf: tuf || null,
          site: link ? link[0] : null, url: link ? link[1] : null, plus: !!link && link[2] === 'plus', sheet: s.key,
        }));
        s.groups = s.sections.map((name, idx) => ({ name, idx, items: s.items.filter((p) => p.sec === idx) })).filter((g) => g.items.length);
        s.has = new Set(s.items.map((p) => p.id));
        for (const p of s.items) if (!state.byId.has(p.id)) state.byId.set(p.id, p);
      }
      state.data = d;
    })
    .catch((err) => { dataReady = null; throw err; });
  return dataReady;
}

// ---------- the copy kept on this device ----------
let saving;
export function saveCopy() {
  clearTimeout(saving);
  saving = setTimeout(() => {
    if (!state.me || !state.profile) return;
    store.set(key('copy'), {
      v: 2, profile: state.profile, people: state.people, crew: state.crew, marksOn: state.marksOn, marks: [...state.marks],
      done: shownIds().map((uid) => [uid, [...doneSet(uid)].map((id) => [id, solvedAt(uid, id)])]),
      links: Object.entries(state.links).map(([site, m]) => [site, [...m]]),
    });
  }, 400);
}
export function openCopy() {
  const c = store.get(key('copy'));
  if (c?.v !== 2 || !c.profile) return false;
  setPeople(c.profile, c.people || [], store.get(key('crew')) || c.crew || [c.compare]);
  state.marksOn = !!c.marksOn;
  state.marks = new Map(c.marks || []);
  for (const [site, rows] of c.links || []) if (state.links[site]) state.links[site] = new Map(rows);
  setProgress(c.done || []);
  return true;
}
// Signed out: leave nothing readable behind, except changes the server doesn't have yet (they go out at the next sign-in).
export function forgetCopy(uid) {
  clearTimeout(saving);
  touched.clear();
  if (!store.get(`notes-queue:${uid}`, []).length) store.drop(`copy:${uid}`);
  for (const k of ['queue', 'notes-queue']) if (!Object.keys(store.get(`${k}:${uid}`, {})).length) store.drop(`${k}:${uid}`);
  store.drop(`opened:${uid}`);
}

// ---------- loading ----------
function setPeople(profile, people, wanted) {
  state.profile = profile;
  state.people = people;
  state.profiles = new Map([[state.me.id, profile.display_name], ...friends().map((p) => [p.id, p.display_name])]);
  const ids = friends().map((p) => p.id);
  state.crew = wanted.filter((id) => ids.includes(id)).slice(0, CREW_MAX);
  if (!state.crew.length) state.crew = ids.slice(0, 1);
}
// Me, plus everyone I'm connected to (friends with totals, requests, people I blocked).
export async function loadPeople() {
  const [me, people] = await Promise.all([
    sb.from('profiles').select('id, username, display_name, discoverable').eq('id', state.me.id).maybeSingle(),
    sb.rpc('my_people', { p_since: new Date(startOfDay()).toISOString() }),
  ]);
  if (me.error || people.error) throw me.error || people.error;
  if (!me.data) throw new Error("this account isn't fully set up");
  setPeople(me.data, people.data || [], state.crew.length ? state.crew : store.get(key('crew')) || [store.text(key('compare'))]);
  emit('people');
}
// One request per person: a full sheet is 569 rows and Supabase returns at most 1,000 at a time.
export async function loadProgress() {
  const started = Date.now();
  const lists = await Promise.all(shownIds().map(async (uid) => {
    const { data, error } = await sb.from('progress').select('problem_id, done_at').eq('user_id', uid);
    if (error) throw error;
    return [uid, data.map((r) => [r.problem_id, r.done_at ? Date.parse(r.done_at) : 0])];
  }));
  setProgress(lists, started);
}
const touched = new Map(); // problem id -> { on, at, when }: my changes this visit, so an older answer can't undo a newer tick
function setProgress(lists, started = 0) {
  state.done = new Map();
  state.at = new Map();
  for (const [uid, rows] of lists) for (const [id, at] of rows) { doneSet(uid).add(id); if (at) state.at.set(atKey(uid, id), at); }
  for (const [id, t] of touched) if (t.when >= started) put(state.me.id, id, t.on, t.at);
  for (const [id, q] of Object.entries(readQueue())) put(state.me.id, id, q.on, q.at);
}
function put(uid, id, on, at = Date.now()) {
  if (on) { doneSet(uid).add(id); state.at.set(atKey(uid, id), at); } else { doneSet(uid).delete(id); state.at.delete(atKey(uid, id)); }
}
export async function loadLinks() {
  await Promise.all(Object.keys(state.links).map(async (site) => {
    const { data, error } = await sb.from(`${site}_links`).select('user_id, username, checked_at').in('user_id', shownIds());
    if (!error) state.links[site] = new Map(data.map((r) => [r.user_id, { username: r.username, checked_at: r.checked_at }])); // optional: the sheet works without it
  }));
}
export async function loadAll() {
  const guess = state.crew.join();
  // Usually the friend hasn't changed since last time: ask for everything at once instead of one after the other.
  const early = state.profile ? Promise.allSettled([loadProgress(), loadLinks(), loadMarks()]) : null;
  await loadPeople();
  const first = early && await early;
  if (!first || guess !== state.crew.join()) await Promise.all([loadProgress(), loadLinks(), loadMarks()]);
  else if (first[0].status === 'rejected') throw first[0].reason;
  saveCopy();
}
// Tapping one friend's name: swaps the friend on the sheet, or joins the group when you're comparing several.
export function putOnSheet(uid) {
  if (!isGroup()) return setCrew([uid]);
  if (crew().length >= crewMax()) { toast(`Your sheet shows up to ${crewMax()} friends here. Take someone off with Change friends.`, { ms: 5000 }); return false; }
  return setCrew([...crew(), uid]);
}
export async function setCrew(ids) {
  const before = state.crew;
  state.crew = ids.slice(0, CREW_MAX);
  try { await Promise.all([loadProgress(), loadLinks()]); }
  catch (err) { caught('friends on the sheet', err); state.crew = before; toast("Couldn't load your friends' progress. Check your connection and try again."); emit('all'); return false; }
  store.set(key('crew'), state.crew);
  state.fresh.clear();
  saveCopy();
  emit('all');
  subscribe();
  return true;
}

// ---------- live ticks: one private channel for me (my other devices), one for each friend on the sheet ----------
let channels = [];
export function unsubscribe() { channels.forEach((c) => sb.removeChannel(c)); channels = []; }
export async function subscribe() {
  unsubscribe();
  await sb.realtime.setAuth();
  if (!state.me) return;
  unsubscribe(); // a second call may have run while waiting
  channels = shownIds().map((uid) => sb
    .channel(`progress:${uid}`, { config: { private: true } })
    .on('broadcast', { event: 'ticks' }, ({ payload }) => onTicks(uid, payload || {}))
    .subscribe((status, err) => { if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') report('live ticks', `${status} ${err?.message || ''}`, 'warn'); }));
}
export const listening = () => channels.length > 0;
function onTicks(uid, { add = [], del = [] }) {
  if (!state.me || !shownIds().includes(uid)) return;
  const me = uid === state.me.id;
  const waiting = me ? readQueue() : {};
  const news = [];
  const gone = [];
  for (const { id, at } of add) {
    if (waiting[id] || doneSet(uid).has(id)) continue; // my own tick coming back, or a newer change on its way out
    put(uid, id, true, at ? Date.parse(at) : Date.now());
    if (!me) state.fresh.add(id);
    news.push(id);
  }
  for (const { id } of del) {
    if (waiting[id] || !doneSet(uid).has(id)) continue;
    put(uid, id, false);
    if (!me) state.fresh.delete(id);
    gone.push(id);
  }
  if (!news.length && !gone.length) return;
  saveCopy();
  emit('ticks', { ids: [...news, ...gone], landed: new Set(news), who: me ? 'me' : 'pt' });
  const known = news.map((id) => state.byId.get(id)).filter(Boolean);
  if (!me && known.length) toast(`${nameOf(uid)} solved ${known.length === 1 ? known[0].title : `${known.length} problems`}`, { ms: 3600, who: `pt${hue(uid)}` });
}

// ---------- ticking ----------
// queue: problem id -> { on, at, was, n }, what this device still has to tell the server
const queue = () => store.get(key('queue'), {});
let count = 0;
let memory = null; // used only when this browser won't store anything
function readQueue() { return memory || queue(); }
function writeQueue(q) { if (!store.set(key('queue'), q)) memory = q; }
export const waiting = () => (state.me ? Object.keys(readQueue()).length : 0);

export function tick(id, on) {
  if (mine().has(id) === on) return;
  const q = readQueue();
  const at = Date.now();
  q[id] = { on, at, was: q[id] ? q[id].was : solvedAt(state.me.id, id), n: ++count };
  writeQueue(q);
  touched.set(id, { on, at, when: at });
  put(state.me.id, id, on, at);
  saveCopy();
  emit('ticks', { ids: [id], landed: new Set(on ? [id] : []), who: 'me', local: true });
  flush();
}

// The server said no (as opposed to not answering): only then is a tick taken back.
const refused = (error) => !!error.code && !/^(PGRST00|PGRST30|08|53|57|40)/.test(error.code) && !(error.status >= 500);
async function send(ids, on) {
  // Without a session the request would go out as a stranger and be refused; wait for sign-in to come back instead.
  const { data } = await sb.auth.getSession();
  if (!data.session) return { message: 'not signed in yet' };
  const call = on
    ? sb.from('progress').upsert(ids.map((problem_id) => ({ user_id: state.me.id, problem_id })), { ignoreDuplicates: true })
    : sb.from('progress').delete().eq('user_id', state.me.id).in('problem_id', ids);
  const { error } = await Promise.resolve(call).catch((err) => ({ error: err }));
  return error || null;
}
let sending = false;
let retry;
let pause = 4000;
export async function flush() {
  if (sending || !state.me) return;
  clearTimeout(retry);
  sending = true;
  const uid = state.me.id;
  let stuck = false;
  const had = waiting() > 0 || Object.keys(store.get(key('notes-queue'), [])).length > 0;
  try {
    while (!stuck && state.me?.id === uid) {
      const all = Object.entries(readQueue());
      if (!all.length) break;
      const { on } = all[0][1];
      let batch = all.filter(([, e]) => e.on === on).slice(0, 100);
      let error = await send(batch.map(([id]) => id), on);
      if (error && refused(error) && batch.length > 1) { batch = batch.slice(0, 1); error = await send([batch[0][0]], on); } // find the bad one
      if (state.me?.id !== uid) break;
      if (error && !refused(error)) { stuck = true; break; }
      const q = readQueue();
      for (const [id, e] of batch) {
        if (q[id]?.n !== e.n) continue; // changed again while this was on its way: keep the newer one queued
        delete q[id];
        if (!error) continue;
        touched.delete(id);
        put(uid, id, !on, e.was || Date.now());
        emit('ticks', { ids: [id], landed: new Set(), who: 'me' });
        toast(`The server didn't accept "${state.byId.get(id)?.title || 'that problem'}": ${error.message}`, { ms: 6000 });
      }
      writeQueue(q);
      pause = 4000;
    }
    if (!stuck) stuck = !(await flushMarks());
  } finally { sending = false; }
  if (stuck) { retry = setTimeout(flush, pause); pause = Math.min(pause * 2, 60000); }
  if (had) setNet(!stuck); // with nothing to send, nothing was learned about the connection
}
function setNet(ok) { state.online = ok && navigator.onLine; emit('net'); }
addEventListener('online', () => { pause = 4000; if (state.me) flush(); });
addEventListener('offline', () => setNet(false));

// ---------- notes and Revisit (private to me) ----------
export const STEPS = [3, 7, 21, 60]; // days until a problem comes back, each time you still remember it
const EMPTY = { note: '', revisit_on: null, stage: 0 };
export const markOf = (id) => state.marks.get(id) || EMPTY;
export async function loadMarks() {
  const { data, error } = await sb.from('problem_marks').select('problem_id, note, revisit_on, stage').eq('user_id', state.me.id);
  if (error) { if (['42P01', 'PGRST205', '42501'].includes(error.code)) state.marksOn = false; return; } // this server has no notes yet: leave them out
  const dirty = store.get(key('notes-queue'), []);
  const kept = dirty.map((id) => [id, state.marks.get(id)]);
  state.marksOn = true;
  state.marks = new Map(data.map((r) => [r.problem_id, { note: r.note, revisit_on: r.revisit_on, stage: r.stage }]));
  for (const [id, m] of kept) m ? state.marks.set(id, m) : state.marks.delete(id);
}
export function setMark(id, change) {
  const m = { ...markOf(id), ...change };
  if (!m.note && !m.revisit_on) state.marks.delete(id); else state.marks.set(id, m);
  store.set(key('notes-queue'), [...new Set([...store.get(key('notes-queue'), []), id])]);
  saveCopy();
  emit('marks', id);
  flush();
}
async function flushMarks() {
  for (const id of store.get(key('notes-queue'), [])) {
    const m = state.marks.get(id);
    const { error } = await Promise.resolve(m
      ? sb.from('problem_marks').upsert({ user_id: state.me.id, problem_id: id, ...m })
      : sb.from('problem_marks').delete().eq('user_id', state.me.id).eq('problem_id', id)).catch((err) => ({ error: err }));
    if (error && !refused(error)) return false;
    if (error) toast(`Couldn't save your note: ${error.message}`, { ms: 6000 });
    if (state.marks.get(id) === m) store.set(key('notes-queue'), store.get(key('notes-queue'), []).filter((x) => x !== id));
    else return flushMarks(); // edited while saving
  }
  return true;
}
export const revisitIn = (id, days, stage = 0) => setMark(id, { revisit_on: days ? dateKey(addDays(days)) : null, stage });
export const isDue = (id) => { const d = markOf(id).revisit_on; return !!d && d <= dateKey(); };
export const dueList = () => [...state.marks].filter(([id, m]) => m.revisit_on && m.revisit_on <= dateKey() && state.byId.has(id)).sort((a, b) => a[1].revisit_on.localeCompare(b[1].revisit_on)).map(([id]) => state.byId.get(id));
// "I still remember it" moves it further away each time; after the last step it stops coming back.
export function remembered(id) {
  const stage = markOf(id).stage + 1;
  if (stage >= STEPS.length) { setMark(id, { revisit_on: null, stage: 0 }); return null; }
  revisitIn(id, STEPS[stage], stage);
  return STEPS[stage];
}

// ---------- up next ----------
// The first unsolved problem in the section you last ticked in, then onwards through the sheet.
export function nextProblem() {
  const { items } = currentSheet();
  const done = mine();
  let anchor = -1;
  let latest = 0;
  items.forEach((p, i) => { const t = solvedAt(state.me.id, p.id); if (t > latest && done.has(p.id)) { latest = t; anchor = i; } });
  const left = items.filter((p) => !done.has(p.id));
  const open = left.filter((p) => !state.skipped.has(p.id));
  const from = open.length ? open : left; // skipped everything: start over
  if (anchor < 0) return from[0] || null;
  return from.find((p) => p.sec === items[anchor].sec) || from.find((p) => items.indexOf(p) > anchor) || from[0] || null;
}
