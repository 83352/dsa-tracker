// Everything the app loads and saves. Two rules:
//   1. The screen never waits for the network. The last known state is kept on this device and shown first.
//   2. A tick or note is never lost. It goes into a queue on this device and leaves it only once the server has it.
import { sb, state, store, limit, sheetFirst, emit, toast, report, caught, friends, crew, crewMax, CREW_MAX, isGroup, hue, mine, doneSet, atKey, solvedAt, nameOf, currentSheet, startOfDay, dateKey, addDays } from './core.js';

const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };
const key = (name, uid = state.me.id) => `${name}:${uid}`;
const shownIds = () => [state.me.id, ...state.crew];

// ---------- the problem list ----------
let dataReady = null;
export function loadData() {
  dataReady ||= fetch('data/problems.json', { signal: limit(30e3) })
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
        for (const p of s.items) {
          const other = state.byId.get(p.id);
          if (!other) state.byId.set(p.id, p); else if (other.title !== p.title) { p.also = other.title; other.also = p.title; } // search finds both
        }
      }
      state.data = d;
      sheetFirst();
    })
    .catch((err) => { dataReady = null; throw err; });
  return dataReady;
}

// ---------- changes the server doesn't have yet ----------
// By problem id, on this device; all windows of the same person share them.
//   queue:<me>        { on, at, was }                           a tick or untick, and when it was solved before
//   marks-queue:<me>  { at, note?, was?, revisit_on?, stage? }  the parts of a note or Revisit date that changed, and the
//                                                               texts the person had in front of them
// "at" is the time of the change. It tells a newer change from the one that was just sent.
const memory = new Map(); // used only while this browser won't store anything
const read = (name, uid) => memory.get(key(name, uid)) || store.get(key(name, uid)) || {};
function write(name, q) { const k = key(name); if (store.set(k, q)) memory.delete(k); else memory.set(k, q); }
// On a busy computer a window sees what another one stored up to a tenth of a second late, and may write the list back
// without its newest change. So half a second later: is it gone, and wasn't sent from here? Then it goes back in.
const unsure = new Map(); // which change of a problem is my newest, until it was sent from here
function enqueue(name, id, change) {
  const q = read(name), at = Math.max(Date.now(), (q[id]?.at || 0) + 1), mine = state.me;
  const e = q[id] = { ...q[id], ...change, at, n: at }, k = name + id; // n: what windows still running the version before this one compare
  write(name, q);
  unsure.set(k, at);
  setTimeout(() => {
    if (unsure.get(k) !== at) return;
    unsure.delete(k);
    const now = read(name);
    if (state.me !== mine || now[id]?.at >= at) return;
    write(name, { ...now, [id]: e });
    flush();
  }, 500);
  return at;
}
export const waiting = () => Object.keys(read('queue')).length + Object.keys(read('marks-queue')).length;
// Until 2027 the queue for notes held only ids; the text was in the saved copy. Move it over, for everyone on this device.
for (const k of store.keys()) if (k.startsWith('notes-queue:')) {
  const uid = k.slice(12), text = new Map(store.get(key('copy', uid))?.marks), q = read('marks-queue', uid);
  for (const id of store.get(k) || []) {
    const m = text.get(id); // nothing here: what the server has stays
    if (m) q[id] = { at: Date.now(), ...(m.note && { note: m.note }), ...(m.revisit_on && { revisit_on: m.revisit_on, stage: m.stage }), ...q[id] };
  }
  if (store.set(key('marks-queue', uid), q)) store.drop(k);
}

// ---------- the copy kept on this device ----------
let saving;
export function saveCopy() { clearTimeout(saving); saving = setTimeout(writeCopy, 400); }
function writeCopy() {
  saving = clearTimeout(saving);
  if (!people.known || !ticks.known) return; // an incomplete copy would open as an empty sheet
  store.set(key('copy'), {
    v: 2, profile: state.profile, people: state.people, crew: state.crew, marksOn: state.marksOn, marks: [...state.marks],
    done: shownIds().map((uid) => [uid, [...doneSet(uid)].map((id) => [id, solvedAt(uid, id)])]),
    links: Object.entries(state.links).map(([site, m]) => [site, [...m]]),
  });
}
addEventListener('pagehide', () => { if (saving) writeCopy(); });
export function openCopy() {
  const c = store.get(key('copy'));
  state.crew = store.get(key('crew')) || c?.crew || [c?.compare || store.text(key('compare'))].filter(Boolean); // compare: one friend, until 2027
  if (c?.v !== 2 || !c.profile) return false;
  land(people, [c.profile, c.people || []]);
  for (const [site, rows] of c.links || []) if (state.links[site]) state.links[site] = new Map(rows);
  land(ticks, c.done || []);
  if (c.marksOn) land(marks, c.marks || []);
  return true;
}
// Nobody is signed in: nothing readable stays on this device, except changes the server doesn't have yet (they go out
// at the next sign-in) and which friends were on the sheet (only their ids).
export function forgetCopies() {
  for (const k of store.keys()) {
    const [name, uid] = k.split(':');
    if (name === 'copy' ? !store.get(key('notes-queue', uid)) : name === 'opened' || (name.endsWith('queue') && !Object.keys(store.get(k) || {}).length)) store.drop(k);
  }
}
// The account is gone: so is everything about it here.
export function forgetAll() {
  people.known = false; // or the copy would be written once more on the way out
  memory.clear();
  for (const k of store.keys()) if (k.endsWith(`:${state.me.id}`)) store.drop(k);
}

// ---------- loading ----------
// Answers can arrive in the wrong order, and an answer can be older than what happened while it was on its way. So only
// the last question about a list counts (whoever asked before gets that answer too), and on top of the answer go the
// changes the server confirmed or sent live since the question, then the ones still in the queue.
let turn = 0; // counts questions and confirmed changes in the order they happened; a clock can stand still or jump
const people = { since: [], use: ([profile, all]) => setPeople(profile, all) };
const ticks = {
  since: [], queue: 'queue', put: (id, e) => put(state.me.id, id, e.on, e.at),
  use(lists) { state.done = new Map(); state.at = new Map(); for (const [uid, rows] of lists) for (const [id, at] of rows) put(uid, id, true, at); },
};
const marks = { since: [], queue: 'marks-queue', put: putMark, use(rows) { state.marks = new Map(rows); state.marksOn = true; } };
const links = { since: [], use(rows) { state.links = Object.fromEntries(rows); } };
function land(list, answer, asked = ++turn) {
  list.use(answer);
  list.known = true;
  list.since = list.since.filter((c) => c.turn > asked);
  for (const c of list.since) c.change();
  if (list.queue) for (const [id, e] of Object.entries(read(list.queue))) list.put(id, e);
}
function ask(list, question) {
  const asked = ++turn;
  list.time = Date.now();
  const last = list.last = signedIn().then(question).then(
    (answer) => (list.last === last ? land(list, answer, asked) : list.last),
    (err) => { if (list.last === last) throw err; return list.last; });
  return last;
}
function known(list, change) { list.since.push({ turn: ++turn, change }); change(); } // the server has this change
// Without my session a request would go out as a stranger, and the answer would be an empty list or a refusal.
async function signedIn() {
  const { data } = await sb.auth.getSession();
  if (data.session?.user.id !== state.me.id) throw new Error("your sign-in couldn't be renewed");
}
const dataOf = ({ data, error }) => { if (error) throw error; return data; };

// A name of invisible characters can't be told from no name: the username instead.
export const named = (list) => { for (const p of list) if (!/[^\s\p{DI}\u2800]/u.test(p.display_name)) p.display_name = p.username; return list; };
function setPeople(profile, all) {
  state.profile = profile;
  state.people = named(all);
  const mates = friends(), ids = mates.map((p) => p.id);
  const twice = (p) => mates.some((q) => q !== p && q.display_name === p.display_name);
  state.profiles = new Map([[state.me.id, profile.display_name], ...mates.map((p) => [p.id, twice(p) ? `${p.display_name} (@${p.username})` : p.display_name])]);
  state.crew = state.crew.filter((id) => ids.includes(id)).slice(0, CREW_MAX);
  if (!state.crew.length) state.crew = ids.slice(0, 1);
}
// Me, plus everyone I'm connected to (friends with totals, requests, people I blocked).
const loadPeople = () => ask(people, async () => {
  const [me, all] = (await Promise.all([
    sb.from('profiles').select('id, username, display_name, discoverable').eq('id', state.me.id).maybeSingle(),
    sb.rpc('my_people', { p_since: new Date(startOfDay()).toISOString() }),
  ])).map(dataOf);
  if (!me) throw new Error("this account isn't fully set up");
  return [me, all || []];
});
// One request per person: a full sheet is 569 rows and Supabase returns at most 1,000 at a time.
const solvedBy = async (uid) => dataOf(await sb.from('progress').select('problem_id, done_at').eq('user_id', uid)).map((r) => [r.problem_id, Date.parse(r.done_at) || 0]);
const loadProgress = () => ask(ticks, () => Promise.all(shownIds().map(async (uid) => [uid, await solvedBy(uid)])));
const loadMarks = () => ask(marks, async () => dataOf(await sb.from('problem_marks').select('problem_id, note, revisit_on, stage').eq('user_id', state.me.id))
  .filter((r) => r.note || r.revisit_on).map(({ problem_id, ...m }) => [problem_id, m]));
const loadLinks = () => ask(links, () => Promise.all(Object.keys(state.links).map(async (site) => {
  const { data, error } = await sb.from(`${site}_links`).select('user_id, username, checked_at').in('user_id', shownIds());
  if (error) return [site, state.links[site]]; // optional: the sheet works without it
  return [site, new Map(data.map(({ user_id, ...l }) => {
    const old = state.links[site].get(user_id);
    if (old?.error && old.username === l.username) l.error = old.error; // only known here; stays until a check goes well
    return [user_id, l];
  }))];
})));
const loadSheet = () => Promise.all([loadProgress(), loadLinks()]);
export function setLink(site, link) {
  known(links, () => { if (link) state.links[site].set(state.me.id, link); else state.links[site].delete(state.me.id); });
  saveCopy();
}
// Everything at once: usually the friends on the sheet are the same as last time. If not, their ticks are asked for again.
// Throws without people or ticks. Without notes the app works, and the answer is false: ask again later.
export async function loadAll() {
  const guess = shownIds().join();
  const notes = loadMarks().then(() => true, (err) => { caught('notes', err); return false; });
  const early = loadSheet();
  early.catch(() => {}); // looked at below
  try { await loadPeople(); await (guess === shownIds().join() ? early : loadSheet()); } finally { saveCopy(); }
  return notes;
}
// Who I know now. If that changes who is on the sheet, their ticks are loaded and followed too.
export async function refreshPeople() {
  const before = shownIds().join();
  await loadPeople();
  if (before !== shownIds().join()) { await loadSheet(); subscribe(); }
  saveCopy();
  emit('all');
}
// Tapping one friend's name: swaps the friend on the sheet, or joins the group when you're comparing several.
export async function putOnSheet(uid) {
  try {
    if (isGroup() && crew().length >= crewMax()) throw new Error(`Your sheet shows up to ${crewMax()} friends here. Take someone off with Change friends.`);
    await setCrew(isGroup() ? [...crew(), uid] : [uid]);
    return true;
  } catch (err) { toast(err.message, { ms: 5000 }); return false; }
}
export async function setCrew(ids) {
  const before = state.crew, now = state.crew = ids.slice(0, CREW_MAX);
  try { await loadSheet(); } catch (err) {
    caught('friends on the sheet', err);
    if (state.crew !== now) return; // changed again meanwhile
    state.crew = before;
    emit('all');
    throw new Error("Couldn't load your friends' progress. Check your connection and try again.", { cause: err });
  }
  if (state.crew !== now) return;
  store.set(key('crew'), state.crew);
  state.fresh.clear();
  saveCopy();
  emit('all');
  subscribe();
}

// ---------- live ticks: one private channel for me (my other devices), one for each friend on the sheet ----------
const channels = new Map(); // user id -> channel
let listening = false;
function drop(uid) { sb.removeChannel(channels.get(uid)); channels.delete(uid); }
export function unsubscribe() { listening = false; [...channels.keys()].forEach(drop); }
// Follows whoever is on the sheet now, and leaves the channels that already do that alone.
export async function subscribe() {
  listening = true;
  for (const [uid, c] of [...channels]) if (!shownIds().includes(uid) || c.state === 'closed') drop(uid);
  await sb.realtime.setAuth().catch(() => {}); // no session right now: the library joins again once there is one
  if (!listening) return;
  for (const uid of shownIds()) if (!channels.has(uid)) channels.set(uid, sb
    .channel(`progress:${uid}`, { config: { private: true } })
    .on('broadcast', { event: 'ticks' }, ({ payload }) => onTicks(uid, payload || {}))
    .subscribe((status, err) => {
      if (status === 'SUBSCRIBED') joined();
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { broken = Date.now(); report('live ticks', `${status} ${err?.message || ''}`, 'warn'); }
    }));
}
export const live = () => shownIds().every((uid) => channels.get(uid)?.state === 'joined');
// What is sent while a channel isn't joined is gone. So when one joins, ask for the ticks again, unless that was done just
// now and nothing broke since: once for all channels, and at most every half minute on a bad connection.
let broken = 0, missed, lastMissed = 0;
function joined() {
  if (ticks.time > broken && Date.now() - ticks.time < 5000) return;
  clearTimeout(missed);
  missed = setTimeout(() => { lastMissed = Date.now(); emit('missed'); }, Math.max(300, lastMissed + 30000 - Date.now()));
}
function onTicks(uid, { add = [], del = [] }) {
  if (!shownIds().includes(uid)) return;
  const me = uid === state.me.id, queued = me ? read('queue') : {}, news = [], gone = [];
  const change = (on) => ({ id, at }) => {
    const had = doneSet(uid).has(id), when = at ? +new Date(at) : Date.now(), newer = queued[id];
    known(ticks, () => put(uid, id, on, when));
    if (newer) put(uid, id, newer.on, newer.at); // changed on this device since, perhaps in another window
    if (doneSet(uid).has(id) !== had) (had ? gone : news).push(id); // else it's my own tick coming back
  };
  add.forEach(change(true));
  del.forEach(change(false));
  if (!me) { news.forEach((id) => state.fresh.add(id)); gone.forEach((id) => state.fresh.delete(id)); }
  if (!news.length && !gone.length) return;
  saveCopy();
  emit('ticks', { ids: [...news, ...gone], landed: new Set(news), who: me ? 'me' : 'pt' });
  const titles = news.map((id) => state.byId.get(id)?.title).filter(Boolean);
  if (!me && titles.length) toast(`${nameOf(uid)} solved ${titles.length === 1 ? titles[0] : `${titles.length} problems`}`, { who: `pt${hue(uid)}`, action: { label: 'Show', run: () => emit('show', { ids: news, uid }) } });
}
// Auto-tick ticked these on the server. The live channel has usually brought them by now; if not, look them up.
export async function landed(ids) {
  if (ids.every((id) => mine().has(id))) return;
  try {
    const all = await solvedBy(state.me.id);
    onTicks(state.me.id, { add: all.filter(([id]) => ids.includes(id)).map(([id, at]) => ({ id, at })) });
  } catch (err) { caught('auto-ticked problems', err); }
}

// ---------- ticking ----------
function put(uid, id, on, at) {
  if (on) { doneSet(uid).add(id); state.at.set(atKey(uid, id), at); } else { doneSet(uid).delete(id); state.at.delete(atKey(uid, id)); }
}
// Unticking a problem of an earlier day waits a moment before it is sent: ticked again in time, the old date stays,
// which the server could not give back.
const HOLD = 8000;
const held = (e) => e?.hold > Date.now() && e.hold <= Date.now() + HOLD;
export const canUndo = (id) => { const e = read('queue')[id]; return held(e) ? e.hold - Date.now() : 0; }; // milliseconds left
const holds = new Map(); // problem -> closes its message. Only what was held back in this window.
// Undone in another window: the server never knew, so no live message tells this one.
addEventListener('storage', (e) => {
  if (!state.me || e.key !== `queue:${state.me.id}`) return;
  let old = {};
  try { old = JSON.parse(e.oldValue) || {}; } catch { return; }
  const was = Object.keys(old).filter((id) => held(old[id])), me = state.me;
  if (was.length) setTimeout(() => {
    const q = read('queue'), ids = state.me === me ? was.filter((id) => !q[id] && !mine().has(id)) : [];
    if (!ids.length) return;
    for (const id of ids) put(state.me.id, id, true, old[id].was);
    emit('ticks', { ids, landed: new Set(), who: 'me' });
  }, 700); // two windows writing at once can hide an entry for half a second, see enqueue()
});
export function tick(id, on) {
  if (mine().has(id) === on) return;
  const q = read('queue'), last = q[id];
  if (on && last && held(last)) {
    delete q[id];
    unsure.delete(`queue${id}`);
    holds.get(id)?.();
    holds.delete(id);
    write('queue', q);
    put(state.me.id, id, true, last.was);
    saveCopy();
    emit('ticks', { ids: [id], landed: new Set(), who: 'me' });
    return;
  }
  const was = last?.was ?? solvedAt(state.me.id, id), hold = !on && !last && was && was < startOfDay() ? Date.now() + HOLD : undefined;
  const at = enqueue('queue', id, { on, was, hold });
  put(state.me.id, id, on, at);
  if (hold) holds.set(id, toast(`Unticked ${state.byId.get(id)?.title}`, { until: hold - 500, ms: HOLD, action: { label: 'Undo', run: () => tick(id, true) } }));
  saveCopy();
  emit('ticks', { ids: [id], landed: new Set(on ? [id] : []), who: 'me', local: true });
  flush();
}

// ---------- sending ----------
// Only when the server judged the change itself and said no, it is taken back. Anything else (no answer, no session, a
// busy or read-only database) is trouble on the way, and the change stays in the queue.
const refused = (error) => /^(2[23]...|P0001)$/.test(error?.code);
// Takes what was sent out of the queue. Returns the ones that weren't changed again, or sent by another window, meanwhile.
function sent(name, batch) {
  const q = read(name);
  const same = batch.filter(([id, e]) => q[id]?.at === e.at);
  for (const [id] of same) delete q[id];
  for (const [id, e] of batch) if (unsure.get(name + id) === e.at) unsure.delete(name + id);
  write(name, q);
  return same;
}
// Unticked and ticked again before anything was sent: the server still has the old date.
async function realDates(ids) {
  try {
    const all = await solvedBy(state.me.id);
    for (const [id, at] of all) if (ids.includes(id) && !read('queue')[id] && mine().has(id)) known(ticks, () => put(state.me.id, id, true, at));
    saveCopy();
    emit('ticks', { ids, landed: new Set(), who: 'me' });
  } catch (err) { caught('dates', err); }
}
async function sendTicks() {
  let most = 100; // per request. One bad id refuses them all: halve until it stands alone.
  for (;;) {
    const all = Object.entries(read('queue')).filter(([, e]) => !held(e));
    if (!all.length) return true;
    const { on } = all[0][1], batch = all.filter(([, e]) => e.on === on).slice(0, most), ids = batch.map(([id]) => id);
    const { error } = await (on
      ? sb.from('progress').upsert(ids.map((problem_id) => ({ user_id: state.me.id, problem_id })), { ignoreDuplicates: true })
      : sb.from('progress').delete().eq('user_id', state.me.id).in('problem_id', ids));
    if (error && !refused(error)) return false;
    if (error && ids.length > 1) { most = Math.ceil(ids.length / 2); continue; }
    if (on && !error && batch.some(([, e]) => e.was)) realDates(batch.filter(([, e]) => e.was).map(([id]) => id));
    for (const [id, e] of sent('queue', batch)) {
      known(ticks, () => (error ? put(state.me.id, id, !on, e.was || Date.now()) : put(state.me.id, id, on, e.at)));
      if (!error) continue;
      most = 100;
      emit('ticks', { ids: [id], landed: new Set(), who: 'me' });
      toast(`The server didn't accept "${state.byId.get(id)?.title || 'that problem'}": ${error.message}`, { ms: 6000 });
    }
  }
}
// Two versions of a note, written without knowing of each other. 2,000 characters is the limit.
// Half an emoji at the cut goes too: Postgres would refuse the whole note.
const merged = (theirs, mine) => (theirs.includes(mine) ? theirs : `${theirs.slice(0, Math.max(0, 1998 - mine.length)).replace(/\p{Cs}$/u, '')}\n\n${mine}`.trim());
async function sendMarks() {
  const table = () => sb.from('problem_marks'), me = state.me.id;
  for (;;) {
    const [first] = Object.entries(read('marks-queue'));
    if (!first) return true;
    const [id, { at, n, was, ...change }] = first;
    let other = '';
    if (was) {
      // Changed on another device since the person last saw it here: keep both texts.
      const there = await table().select('note').eq('user_id', me).eq('problem_id', id).maybeSingle();
      if (there.error) return false;
      const text = there.data?.note;
      if (text && !was.includes(text) && !change.note.includes(text)) { other = text; change.note = merged(text, change.note); }
    }
    const { error } = await table().upsert({ user_id: me, problem_id: id, ...change });
    if (error && !refused(error)) return false;
    if (!sent('marks-queue', [first]).length) continue;
    if (error) { toast(`Couldn't save your note: ${error.message}`, { ms: 6000 }); continue; }
    known(marks, () => putMark(id, change));
    if (!other) continue;
    saveCopy();
    emit('marks', id);
    toast(`Your note on "${state.byId.get(id)?.title || id}" was also changed on another device. ${change.note.includes(other.trim()) ? 'Both texts are kept.' : 'There was no room for all of the other text: a note holds 2,000 characters.'}`, { ms: 8000 });
  }
}
let sending = null, retry, pause = 4000, later;
const ready = () => Object.values(read('queue')).some((e) => !held(e)) || Object.keys(read('marks-queue')).length > 0;
// A promise, or null when there is nothing to send. now: which of the held back ones go out too.
export function flush(now = () => false) {
  const q = read('queue'), wait = Object.keys(q).filter((id) => held(q[id])), go = wait.filter(now);
  clearTimeout(later);
  if (go.length) { for (const id of go) { delete q[id].hold; holds.get(id)?.(); } write('queue', q); }
  if (wait.length > go.length) later = setTimeout(() => flush(), HOLD + 100);
  return sending ||= ready() ? send() : null;
}
document.addEventListener('visibilitychange', () => { if (document.hidden && state.me && holds.size) { flush((id) => holds.has(id)); holds.clear(); } });
async function send() {
  clearTimeout(retry);
  let ok = false;
  try {
    await signedIn();
    do { const a = await sendTicks(), b = await sendMarks(); ok = a && b; } while (ok && ready()); // something may have been added meanwhile
  } catch (err) { caught('sending', err); }
  sending = null;
  setNet(ok);
  if (ok) { pause = 4000; return; }
  retry = setTimeout(() => flush(), pause);
  pause = Math.min(pause * 2, 60000);
}
export function setNet(ok) { state.online = ok && navigator.onLine; emit('net'); }
addEventListener('online', () => { pause = 4000; if (state.me) flush(); });
addEventListener('offline', () => setNet(false));

// ---------- notes and Revisit (private to me) ----------
export const STEPS = [3, 7, 21, 60]; // days until a problem comes back, each time you still remember it
export const markOf = (id) => state.marks.get(id) || { note: '', revisit_on: null, stage: 0 };
function putMark(id, { note = markOf(id).note, revisit_on = markOf(id).revisit_on, stage = markOf(id).stage }) {
  if (note || revisit_on) state.marks.set(id, { note, revisit_on, stage }); else state.marks.delete(id);
}
// seen: with a new note, the text the person started from
export function setMark(id, change, seen) {
  if ('note' in change) {
    const { note, was = [] } = read('marks-queue')[id] || {}; // not sent yet, perhaps from another window
    if (note && note !== seen && !change.note.includes(note)) change = { note: merged(note, change.note) };
    enqueue('marks-queue', id, { ...change, was: [...was, seen] });
  } else enqueue('marks-queue', id, change);
  putMark(id, change);
  saveCopy();
  emit('marks', id);
  flush();
}
export const revisitIn = (id, days, stage = 0) => setMark(id, { revisit_on: days ? dateKey(addDays(days)) : null, stage });
export const isDue = (id) => { const d = markOf(id).revisit_on; return !!d && d <= dateKey(); };
export const dueList = () => [...state.marks].filter(([id, m]) => m.revisit_on && m.revisit_on <= dateKey() && state.byId.has(id)).sort((a, b) => a[1].revisit_on.localeCompare(b[1].revisit_on)).map(([id]) => state.byId.get(id));
// "Could you still solve it?" Yes moves it further away each time, and after the last step it stops coming back.
export function answerRevisit(id, yes) {
  const { revisit_on, stage: before } = markOf(id), stage = yes ? before + 1 : 0, days = STEPS[stage];
  if (days) revisitIn(id, days, stage); else setMark(id, { revisit_on: null, stage: 0 });
  toast(days ? `${yes ? 'Good. ' : ''}It comes back in ${days} days.` : "Good. You know this one, so it won't come back.", { action: { label: 'Undo', run: () => setMark(id, { revisit_on, stage: before }) } });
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
