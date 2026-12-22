import { createClient } from './vendor/supabase-js-2.120.0.js'; // self-hosted: some networks block cdn.jsdelivr.net
import { SUPABASE_URL, SUPABASE_KEY, TURNSTILE_KEY } from './config.js';
import { initSocial } from './social.js';
window.__appRan = true; // the inline watchdog in index.html checks this

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// LeetCode problems use their slug as id; problems only on takeuforward carry their TUF slug.
const problemUrl = (p) => p.url || (p.tuf
  ? `https://takeuforward.org/practice/dsa/${encodeURIComponent(p.tuf)}`
  : `https://leetcode.com/problems/${p.id}/`);

const state = {
  data: null,            // { sheets: [{ key, name, items, groups }] }
  byId: new Map(),       // problem id -> problem (first sheet that has it)
  me: null,              // auth user
  profile: null,         // my row: { id, username, display_name, discoverable }
  people: [],            // everyone I'm connected to: { id, username, display_name, kind, solved, today } (kind: friend | received | sent | blocked)
  compare: null,         // the friend shown in pink on the sheet
  profiles: new Map(),   // id -> display_name (me and my friends)
  done: new Map(),       // user_id -> Set(problem_id)
  at: new Map(),         // `${user_id}|${problem_id}` -> time solved (ms)
  sheet: localStorage.getItem('sheet') || 'a2z',
  // first visit on this device: open the first section of each sheet so there is something to tick
  open: new Set(JSON.parse(localStorage.getItem('open') || '["a2z::Beginner Problems","nc250::Arrays & Hashing"]')),
  fresh: new Set(),      // friend's ticks that arrived live and haven't been seen yet
  seq: new Map(),        // problem id -> latest local toggle number (so a stale failure can't undo a newer tick)
  channels: [],
  links: { leetcode: new Map(), gfg: new Map() }, // site -> user_id -> { username, checked_at } (auto-tick)
  linkEdit: null,        // site whose username form is open in my column
  nextId: null,          // problem currently shown as Up next
};

// ---------- motion ----------
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reduceMQ.matches;
const SPRING = CSS.supports('transition-timing-function', 'linear(0, 1)')
  ? 'linear(0, 0.034 1.3%, 0.14 2.9%, 0.31 4.9%, 0.53 7.6%, 0.74 10.7%, 0.88 14%, 0.97 17.6%, 1.02 21.6%, 1.04 26%, 1.035 31%, 1.015 38%, 1 46%, 0.996 56%, 1)'
  : 'cubic-bezier(0.16, 1, 0.3, 1)';
const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EXIT = 'cubic-bezier(0.4, 0, 1, 1)';
const phoneMQ = matchMedia('(max-width: 760px)');

// Fade/slide a list of elements in, staggered. Capped so long lists never wait.
function staggerIn(els, { y = 6, step = 22, max = 12, duration = 300 } = {}) {
  const list = [...els].slice(0, max);
  list.forEach((el, i) => {
    el.animate(
      reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }],
      { duration: reduced() ? 160 : duration, delay: reduced() ? 0 : i * step, easing: OUT, fill: 'backwards' },
    );
  });
}

// FLIP: remember where elements are, change the DOM, then glide them from the old spot to the new one.
function flip(els, change) {
  if (reduced()) return change();
  const before = els.map((el) => el.getBoundingClientRect().top);
  const result = change();
  const vh = innerHeight;
  els.forEach((el, i) => {
    const top = el.getBoundingClientRect().top;
    const dy = before[i] - top;
    if (!dy || (top > vh + 40 && before[i] > vh + 40)) return; // off-screen both before and after
    el.getAnimations().forEach((a) => a.id === 'flip' && a.cancel());
    const a = el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: SPRING });
    a.id = 'flip';
  });
  return result;
}

// A number that changed rolls in from below (or above, when it went down).
function setNum(el, n, roll = false) {
  if (!el) return;
  const old = +el.textContent;
  if (old === n && el.textContent !== '') return;
  el.textContent = n;
  if (!roll || reduced() || Number.isNaN(old)) return;
  const dir = n > old ? 1 : -1;
  el.animate([{ transform: `translateY(${0.35 * dir}em)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: SPRING });
}

// ---------- small helpers ----------
const VIEWS = ['boot', 'auth', 'fail', 'app'];
function show(id) {
  VIEWS.forEach((x) => $(x).classList.toggle('hidden', x !== id));
  const view = $(id);
  if (id !== 'boot' && id !== 'app') staggerIn(view.querySelector('.gate-inner').children, { y: 10, step: 45, duration: 520 });
  if (id !== 'app') setNextbar(false);
}

function toast(msg, ms = 3200, who = null) {
  const t = $('toast');
  t.getAnimations().forEach((a) => a.cancel());
  t.innerHTML = `${who ? `<span class="td ${who}" aria-hidden="true"></span>` : ''}<span>${esc(msg)}</span>`;
  t.hidden = false;
  t.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate(-50%, 16px) scale(.96)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)' }], { duration: 420, easing: SPRING });
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    const out = t.animate([{ opacity: 1 }, { opacity: 0, transform: reduced() ? 'translate(-50%, 0)' : 'translate(-50%, 8px) scale(.98)' }], { duration: 180, easing: EXIT, fill: 'forwards' });
    out.onfinish = () => { t.hidden = true; out.cancel(); };
  }, ms);
}

const doneSet = (uid) => state.done.get(uid) || state.done.set(uid, new Set()).get(uid);
const friends = () => state.people.filter((p) => p.kind === 'friend');
const partnerId = () => state.compare; // the one friend the sheet compares you with
const nameOf = (id) => state.profiles.get(id) || 'Friend';
const currentSheet = () => state.data.sheets.find((s) => s.key === state.sheet) || state.data.sheets[0];
const filters = () => ({ q: $('search').value.trim().toLowerCase(), diff: $('f-diff').value, status: $('f-status').value, free: $('f-access').value === 'free' });
const isFiltering = () => { const f = filters(); return !!(f.q || f.diff || f.status || f.free); };
const saveOpen = () => localStorage.setItem('open', JSON.stringify([...state.open]));
const atKey = (uid, pid) => `${uid}|${pid}`;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const SITE = { GfG: 'GeeksforGeeks', C360: 'Code360', TUF: 'takeuforward' };
// Sites that can tick for you (see "auto-tick" below).
const LINK_SITES = {
  leetcode: { name: 'LeetCode', table: 'leetcode_links', max: 40, help: 'Ticks your latest accepted LeetCode solutions.' },
  gfg: { name: 'GeeksforGeeks', table: 'gfg_links', max: 60, help: 'Ticks the GfG problems on this sheet, including ones you already solved. Your username is the last part of your GfG profile link.' },
};
const siteOf = (p) => (p.site ? SITE[p.site] || p.site : p.tuf ? 'takeuforward' : 'LeetCode');

// ---------- auth ----------
// Accounts are <username>@dsa.tejam.tech, created by the "signup" Edge Function.
const DOMAIN = 'dsa.tejam.tech';
const toEmail = (u) => (u.includes('@') ? u : `${u}@${DOMAIN}`);
const fromEmail = (e) => (e || '').split('@')[0];

const MODES = {
  in: { title: 'Sign in', button: 'Sign in', busy: 'Signing in…', text: 'New here?', other: 'Create an account', to: 'up' },
  up: { title: 'Create your account', button: 'Create account', busy: 'Creating account…', text: 'Have an account?', other: 'Sign in instead', to: 'in' },
  forgot: { title: 'Reset your password', button: 'Send reset link', busy: 'Sending…', text: 'Remembered it?', other: 'Sign in instead', to: 'in' },
  reset: { title: 'Choose a new password', button: 'Save password', busy: 'Saving…', text: 'Remembered the old one?', other: 'Sign in instead', to: 'in' },
};
let mode = 'in';
let resetToken = new URLSearchParams(location.hash.slice(1)).get('reset');
if (resetToken) history.replaceState(null, '', location.pathname + location.search); // don't leave the one-time link in the address bar
function setAuthMode(to) {
  mode = to;
  const m = MODES[to];
  const fresh = to === 'up' || to === 'reset';
  $('user-row').classList.toggle('hidden', to === 'reset');
  $('pass-row').classList.toggle('hidden', to === 'forgot');
  $('confirm-row').classList.toggle('hidden', !fresh);
  $('user-hint').classList.toggle('hidden', to !== 'up');
  $('pass-hint').classList.toggle('hidden', !fresh);
  $('forgot-note').classList.toggle('hidden', to !== 'forgot');
  $('auth-forgot').classList.toggle('hidden', to !== 'in');
  $('auth-legal').classList.toggle('hidden', to !== 'up');
  $('auth-pass2').required = fresh;
  $('auth-pass').autocomplete = fresh ? 'new-password' : 'current-password';
  $('auth-title').textContent = m.title;
  $('auth-submit').textContent = m.button;
  $('auth-switch-text').textContent = m.text;
  $('auth-toggle').textContent = m.other;
  $('captcha').classList.toggle('hidden', to !== 'up' || !TURNSTILE_KEY);
  authMsg('');
  if (to === 'up') captcha.load();
  if (fresh && !reduced()) $('confirm-row').animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: OUT });
}
$('auth-forgot').onclick = () => { setAuthMode('forgot'); $('auth-user').focus(); };

// Cloudflare Turnstile: only loaded on the sign-up form, and only when a site key is set in config.js.
const captcha = {
  id: null, token: '', loading: null,
  load() {
    if (!TURNSTILE_KEY || this.loading) return;
    this.loading = new Promise((ok, bad) => {
      const el = document.createElement('script');
      el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      el.onload = ok; el.onerror = bad;
      document.head.append(el);
    }).then(() => {
      this.id = window.turnstile.render('#captcha', {
        sitekey: TURNSTILE_KEY, size: 'flexible',
        callback: (t) => { this.token = t; }, 'expired-callback': () => { this.token = ''; }, 'error-callback': () => { this.token = ''; },
      });
    }).catch(() => { this.loading = null; authMsg("The “are you human” check didn't load. Check your connection or ad blocker, then try again."); });
  },
  reset() { this.token = ''; if (this.id !== null) window.turnstile?.reset(this.id); },
};
$('auth-toggle').onclick = () => {
  const leaving = mode === 'reset';
  resetToken = null;
  setAuthMode(MODES[mode].to);
  $('auth-user').focus();
  if (leaving && state.me) boot(); // opened a reset link while still signed in
};

function authMsg(text, field) {
  $('auth-msg').textContent = text;
  for (const id of ['auth-user', 'auth-pass', 'auth-pass2']) $(id).removeAttribute('aria-invalid');
  if (field) { $(field).setAttribute('aria-invalid', 'true'); $(field).focus(); }
}

function setBusy(btn, busy, label) {
  btn.disabled = busy;
  btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  if (label) btn.textContent = label;
}

// Calls an Edge Function as the signed-in person (or nobody). Throws with the message to show.
async function fnCall(name, body) {
  const { data } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}) },
    body: JSON.stringify(body),
  }).catch(() => { throw new Error("Couldn't reach the server. Check your connection and try again."); });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out.error || `Request failed (${res.status}).`), { field: out.field });
  return out;
}

$('auth-form').onsubmit = async (e) => {
  e.preventDefault();
  const user = $('auth-user').value.trim().toLowerCase();
  const password = $('auth-pass').value;
  const fresh = mode === 'up' || mode === 'reset';
  if (mode !== 'reset' && !user) return authMsg('Enter your username.', 'auth-user');
  if (mode === 'up' && !/^[a-z0-9_]{3,20}$/.test(user)) return authMsg('Usernames are 3–20 characters: lowercase letters, numbers or _.', 'auth-user');
  if (mode !== 'forgot' && !password) return authMsg('Enter your password.', 'auth-pass');
  if (fresh && password.length < 8) return authMsg('Use at least 8 characters.', 'auth-pass');
  if (fresh && password !== $('auth-pass2').value) return authMsg("Passwords don't match.", 'auth-pass2');
  if (mode === 'up' && TURNSTILE_KEY && !captcha.token) return authMsg('Finish the “are you human” check first.');
  const btn = $('auth-submit');
  const m = MODES[mode];
  authMsg('');
  setBusy(btn, true, m.busy);
  const done = () => setBusy(btn, false, m.button);
  try {
    if (mode === 'forgot') {
      await fnCall('recover', { action: 'reset', username: user });
      done();
      return authMsg('If that account has a recovery email, a reset link is on its way. It works for an hour.');
    }
    if (mode === 'reset') {
      const { data, error } = await sb.auth.verifyOtp({ token_hash: resetToken, type: 'recovery' });
      if (error) { done(); return authMsg('That link has expired or was already used. Ask for a new one.'); }
      const saved = await sb.auth.updateUser({ password });
      resetToken = null;
      state.me = data.user;
      booted = data.user.id;
      done();
      toast(saved.error ? `You're signed in, but the password wasn't saved: ${saved.error.message} Try again in Settings.` : 'Password saved.', 5000);
      return boot();
    }
    if (mode === 'up') {
      try { await fnCall('signup', { username: user, password, captcha: captcha.token }); }
      catch (err) { captcha.reset(); done(); return authMsg(err.message, err.field === 'password' ? 'auth-pass' : 'auth-user'); }
    }
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(user), password });
    if (error) {
      done();
      return authMsg(error.message === 'Invalid login credentials' ? 'Wrong username or password.' : error.message, 'auth-pass');
    }
    // success: the auth listener switches views; keep the button busy until then
  } catch (err) {
    done();
    authMsg(err?.message || "Couldn't reach the server. Check your connection and try again.");
  }
};

$('signout').onclick = () => { hideAsk(); history.replaceState(null, '', location.pathname + location.search); sb.auth.signOut(); };
$('fail-signout').onclick = () => sb.auth.signOut();
$('fail-retry').onclick = () => (state.me ? boot() : location.reload());

// ---------- data ----------
// Me, plus everyone I'm connected to (friends with totals, requests, people I blocked).
async function loadPeople() {
  const [mine, people] = await Promise.all([
    sb.from('profiles').select('id, username, display_name, discoverable').eq('id', state.me.id).maybeSingle(),
    sb.rpc('my_people', { p_since: new Date(startOfToday()).toISOString() }),
  ]);
  if (mine.error || people.error) throw mine.error || people.error;
  if (!mine.data) throw new Error("this account isn't fully set up");
  state.profile = mine.data;
  state.people = people.data || [];
  state.profiles = new Map([[state.me.id, mine.data.display_name], ...friends().map((p) => [p.id, p.display_name])]);
  const ids = friends().map((p) => p.id);
  const wanted = state.compare || localStorage.getItem(compareKey());
  state.compare = ids.includes(wanted) ? wanted : ids[0] || null;
  social.badge();
}
const compareKey = () => `compare:${state.me.id}`;
const shownIds = () => [state.me.id, partnerId()].filter(Boolean);

async function loadLinks() {
  await Promise.all(Object.entries(LINK_SITES).map(async ([site, { table }]) => {
    const { data, error } = await sb.from(table).select('user_id, username, checked_at').in('user_id', shownIds());
    if (error) return; // optional feature: the tracker works without it
    state.links[site] = new Map(data.map((r) => [r.user_id, { username: r.username, checked_at: r.checked_at }]));
  }));
}

// One request per person: a full sheet is 569 rows and Supabase returns at most 1,000 at a time.
async function loadProgress() {
  const lists = await Promise.all(shownIds().map(async (uid) => {
    const { data, error } = await sb.from('progress').select('problem_id, done_at').eq('user_id', uid);
    if (error) throw error;
    return [uid, data];
  }));
  state.done = new Map();
  state.at = new Map();
  for (const [uid, rows] of lists) {
    for (const r of rows) {
      doneSet(uid).add(r.problem_id);
      if (r.done_at) state.at.set(atKey(uid, r.problem_id), Date.parse(r.done_at));
    }
  }
}

// Show another friend in pink.
async function compareWith(uid) {
  const before = state.compare;
  state.compare = uid;
  try { await Promise.all([loadProgress(), loadLinks()]); }
  catch { state.compare = before; toast("Couldn't load that friend. Check your connection and try again."); render(); return false; }
  localStorage.setItem(compareKey(), uid);
  state.fresh.clear();
  render();
  subscribe();
  return true;
}

// Live ticks: one private channel for me (my other devices) and one for the friend on the sheet.
function unsubscribe() {
  state.channels.forEach((c) => sb.removeChannel(c));
  state.channels = [];
}
async function subscribe() {
  unsubscribe();
  await sb.realtime.setAuth();
  if (!state.me) return;
  unsubscribe(); // a second call may have run while waiting
  state.channels = shownIds().map((uid) => sb
    .channel(`progress:${uid}`, { config: { private: true } })
    .on('broadcast', { event: 'ticks' }, ({ payload }) => onTicks(uid, payload || {}))
    .subscribe());
}
function onTicks(uid, { add = [], del = [] }) {
  if (!shownIds().includes(uid)) return;
  const mine = uid === state.me.id;
  const set = doneSet(uid);
  const news = [];
  for (const { id, at } of add) {
    const had = set.has(id);
    set.add(id);
    if (!had) { state.at.set(atKey(uid, id), at ? Date.parse(at) : Date.now()); news.push(id); }
    if (!mine && !had) state.fresh.add(id);
    refreshProblem(id, { landed: had ? null : mine ? 'me' : 'pt' });
  }
  for (const { id } of del) {
    set.delete(id);
    state.at.delete(atKey(uid, id));
    if (!mine) state.fresh.delete(id);
    refreshProblem(id);
  }
  const known = news.map((id) => state.byId.get(id)).filter(Boolean);
  if (!mine && known.length) toast(`${nameOf(uid)} solved ${known.length === 1 ? known[0].title : `${known.length} problems`}`, 3600, 'pt');
  refreshCounts({ roll: true });
  if (mine) refreshNext();
  refreshToday();
}

async function toggle(problemId, checked) {
  forgetOpened([problemId]); // answered by ticking or unticking
  const mine = doneSet(state.me.id);
  const n = (state.seq.get(problemId) || 0) + 1;
  state.seq.set(problemId, n);
  const key = atKey(state.me.id, problemId);
  const prevAt = state.at.get(key);
  const sheet = currentSheet();
  const prob = sheet.items.find((p) => p.id === problemId);
  const group = prob ? sheet.groups.find((g) => g.idx === prob.sec) : null;
  const wasComplete = group ? group.items.every((p) => mine.has(p.id)) : false;
  if (checked) { mine.add(problemId); state.at.set(key, Date.now()); } else { mine.delete(problemId); state.at.delete(key); }
  refreshProblem(problemId, { landed: checked ? 'me' : null });
  refreshCounts({ roll: true });
  refreshNext();
  refreshToday();
  if (checked && group && !wasComplete && group.items.every((p) => mine.has(p.id))) celebrateSection(group.idx);
  const { error } = await Promise.resolve(checked
    ? sb.from('progress').upsert({ user_id: state.me.id, problem_id: problemId }, { ignoreDuplicates: true })
    : sb.from('progress').delete().match({ user_id: state.me.id, problem_id: problemId })
  ).catch((err) => ({ error: err }));
  if (error && state.seq.get(problemId) === n) {
    if (checked) { mine.delete(problemId); state.at.delete(key); } else { mine.add(problemId); if (prevAt) state.at.set(key, prevAt); }
    refreshProblem(problemId);
    refreshCounts();
    refreshNext();
    refreshToday();
    const title = state.byId.get(problemId)?.title || 'that problem';
    toast(`Couldn't save "${title}". Check your connection and try again.`, 5000);
  }
}

// ---------- render: tabs ----------
function renderTabs() {
  $('tabs').innerHTML = state.data.sheets
    .map((s) => {
      const on = s.key === currentSheet().key;
      return `<button role="tab" id="tab-${s.key}" data-sheet="${s.key}" aria-selected="${on}" aria-controls="list" tabindex="${on ? 0 : -1}">${esc(s.name)}</button>`;
    })
    .join('') + '<span class="tab-ink" aria-hidden="true"></span>';
  placeInk(false);
}
function placeInk(animate = true) {
  const tab = $('tabs').querySelector('[aria-selected="true"]');
  const ink = $('tabs').querySelector('.tab-ink');
  if (!tab || !ink) return;
  ink.style.transition = animate && !reduced() ? '' : 'none';
  ink.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth / 100})`;
}
let relayout;
addEventListener('resize', () => {
  placeInk(false);
  // the map reflows: redraw finished-section loops around their new boxes
  clearTimeout(relayout);
  relayout = setTimeout(() => { if (!state.me || !$('hero').childElementCount) return; document.querySelectorAll('.cl-loop').forEach((l) => l.remove()); refreshCounts(); }, 150);
});
document.fonts?.ready.then(() => placeInk(false));
new ResizeObserver(() => placeInk(false)).observe($('tabs'));

// ---------- render: hero (you and one friend, up next, the muggulu, today) ----------
function personHTML(uid, cls) {
  const sheet = currentSheet();
  if (!uid) {
    return `<div class="person pt"><p class="p-name"><i aria-hidden="true"></i><span class="nm">Your friend</span></p>
      <p class="p-wait">Add a friend to see their dots next to yours.</p><p><a class="btn" href="#friends">Find friends</a></p></div>`;
  }
  const all = friends();
  const name = uid !== state.me.id && all.length > 1
    ? `<span class="pick"><select id="compare" aria-label="Compare with">${all.map((p) => `<option value="${p.id}"${p.id === uid ? ' selected' : ''}>${esc(p.display_name)}${all.some((q) => q !== p && q.display_name === p.display_name) ? ` (@${esc(p.username)})` : ''}</option>`).join('')}</select><svg class="icon" aria-hidden="true"><use href="#i-down"/></svg></span>`
    : `<span class="nm">${esc(nameOf(uid))}</span>`;
  return `<div class="person ${cls}" data-uid="${uid}">
    <p class="p-name"><i aria-hidden="true"></i>${name}${uid === state.me.id ? '<span class="you">you</span>' : ''}</p>
    <p class="p-count"><b data-n>0</b><span class="of">/ ${sheet.items.length}</span></p>
    <p class="p-sub"><span class="today-n" data-today>0</span> today · <span data-pct>0</span>% of the sheet</p>
    ${linksHTML(uid)}
  </div>`;
}

// Short labels for the map only; headers, title and aria-label keep the full name.
const SHORT = {
  'Beginner Problems': 'Beginner', 'Strings (Basic and Medium)': 'Strings I', 'Strings (Advanced Algo)': 'Strings II',
  'Linked-List': 'Linked List', 'Bit Manipulation': 'Bits', 'Greedy Algorithms': 'Greedy',
  'Sliding Window / 2 Pointer': 'Window', 'Stack / Queues': 'Stacks', 'Binary Search Trees': 'BST',
  'Binary Search': 'Bin. Search', 'Dynamic Programming': 'DP', 'Arrays & Hashing': 'Arrays',
  'Two Pointers': 'Pointers', 'Sliding Window': 'Window', 'Heap / Priority Queue': 'Heaps',
  'Advanced Graphs': 'Adv. Graphs', '1-D Dynamic Programming': '1-D DP', '2-D Dynamic Programming': '2-D DP',
  'Backtracking': 'Backtrack', 'Math & Geometry': 'Maths', 'Binary Trees': 'Trees',
};

function mugHTML() {
  const sheet = currentSheet();
  const pid = partnerId();
  const clusters = sheet.groups
    .map((g) => `<a class="cl" href="#coach-${g.idx}" data-sec="${g.idx}" title="${esc(g.name)}" aria-label="${esc(g.name)}">
      <span class="cl-dots">${g.items.map((p) => `<i class="d" data-id="${esc(p.id)}"></i>`).join('')}</span>
      <span class="cl-n" aria-hidden="true">${esc(SHORT[g.name] || g.name)}</span>
    </a>`)
    .join('');
  return `<div class="mug" role="group" aria-label="Every problem in ${esc(sheet.name)}, one dot each, grouped by section. Pick a section to jump to it.">
    <div class="mug-grid" id="mug">${clusters}</div>
    <p class="mug-legend" aria-hidden="true"><span><i class="d m"></i>${esc(nameOf(state.me.id))}</span>${pid ? `<span><i class="d p"></i>${esc(nameOf(pid))}</span><span><i class="d m p"></i>Both of you</span>` : ''}<span><i class="d"></i>Not yet</span><span>Tap a group to jump to that section</span></p>
  </div>`;
}

function renderHero() {
  const pid = partnerId();
  $('hero').innerHTML = `
    <div class="hero-left">
      <div class="people">${personHTML(state.me.id, 'me')}${personHTML(pid, 'pt')}</div>
      <div class="upnext" id="next"></div>
    </div>
    ${mugHTML()}
    <div class="today" id="today"></div>`;
  state.nextId = null;
  refreshNext(false);
  refreshToday();
  observeNext();
}

// ---------- up next ----------
// Your next problem: the first unsolved one in the section you last ticked in, then onwards through the sheet.
function nextProblem() {
  const sheet = currentSheet();
  const mine = doneSet(state.me.id);
  let anchor = -1;
  let latest = 0;
  sheet.items.forEach((p, i) => {
    const t = state.at.get(atKey(state.me.id, p.id));
    if (t && t > latest && mine.has(p.id)) { latest = t; anchor = i; }
  });
  if (anchor >= 0) {
    const sec = sheet.items[anchor].sec;
    const inSec = sheet.items.find((p) => p.sec === sec && !mine.has(p.id));
    if (inSec) return inSec;
    const after = sheet.items.slice(anchor).find((p) => !mine.has(p.id));
    if (after) return after;
  }
  return sheet.items.find((p) => !mine.has(p.id)) || null;
}

function nextMeta(p) {
  const bits = [currentSheet().sections[p.sec], p.diff || p.tier, siteOf(p)].filter(Boolean);
  return `<span class="k">Up next</span> · ${bits.map(esc).join(' · ')}`;
}

function refreshNext(animate = true) {
  const el = $('next');
  if (!el) return;
  const p = nextProblem();
  const id = p?.id || '__done';
  if (id === state.nextId) return;
  const first = state.nextId === null;
  state.nextId = id;
  const html = p
    ? `<span class="next-dot" aria-hidden="true"></span>
      <div class="next-body">
        <a class="next-title" href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener">${esc(p.title)}<span class="sr"> (opens in a new tab)</span></a>
        <p class="next-meta">${nextMeta(p)}</p>
      </div>
      <div class="next-actions">
        <a class="btn next" href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener">Open problem<svg class="icon" aria-hidden="true"><use href="#i-out"/></svg><span class="sr"> (opens in a new tab)</span></a>
        <button class="btn" type="button" data-next-done="${esc(p.id)}" aria-label="Mark ${esc(p.title)} solved">Mark solved</button>
      </div>`
    : `<span class="next-dot" aria-hidden="true"></span><p class="next-done">You've solved every problem in ${esc(currentSheet().name)}.</p>`;
  // a newer change always wins: drop any half-run swap and write the latest content
  el.getAnimations().forEach((a) => a.cancel());
  clearTimeout(el._swap);
  const swap = () => { clearTimeout(el._swap); el.innerHTML = html; };
  if (!animate || first || reduced()) { swap(); if (!first && reduced()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); }
  else {
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 140, easing: EXIT, fill: 'forwards' });
    el._swap = setTimeout(() => {
      swap();
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: SPRING });
    }, 140);
  }
  renderNextbar(p);
}

// Phone: once the Up next block scrolls away, a small bar keeps it one tap from your thumb.
let nextVisible = true;
const nextIO = new IntersectionObserver(([e]) => { nextVisible = e.isIntersecting || e.boundingClientRect.top > 0; setNextbar(!nextVisible); });
function observeNext() { nextIO.disconnect(); if ($('next')) nextIO.observe($('next')); }
function renderNextbar(p) {
  const bar = $('nextbar');
  bar.innerHTML = p
    ? `<span class="next-dot" aria-hidden="true"></span>
      <a href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener"><span class="sr">Up next: </span>${esc(p.title)}<span class="sr"> (opens in a new tab)</span></a>
      <button class="btn next" type="button" data-next-done="${esc(p.id)}" aria-label="Mark ${esc(p.title)} solved">Solved</button>`
    : '';
  if (!p) setNextbar(false);
}
function setNextbar(on) {
  const bar = $('nextbar');
  const want = on && phoneMQ.matches && !location.hash && !!bar.innerHTML.trim() && !$('app').classList.contains('hidden');
  if (want === !bar.hidden) return;
  document.body.classList.toggle('has-nextbar', want);
  bar.getAnimations().forEach((a) => a.cancel());
  if (want) {
    bar.hidden = false;
    bar.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(24px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: SPRING });
  } else {
    const out = bar.animate([{ opacity: 1 }, { opacity: 0, transform: reduced() ? 'none' : 'translateY(16px)' }], { duration: 160, easing: EXIT, fill: 'forwards' });
    out.onfinish = () => { bar.hidden = true; out.cancel(); };
  }
}
phoneMQ.addEventListener('change', () => setNextbar(!nextVisible));

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-next-done]');
  if (!b) return;
  const id = b.dataset.nextDone;
  if (doneSet(state.me.id).has(id)) return;
  toggle(id, true);
  const p = state.byId.get(id);
  if (p) toast(`Solved ${p.title}`, 2400, 'me');
});

// ---------- today ----------
function todayFor(uid) {
  const since = startOfToday();
  return currentSheet().items
    .map((p) => ({ p, t: state.at.get(atKey(uid, p.id)) || 0 }))
    .filter((x) => x.t >= since && doneSet(uid).has(x.p.id))
    .sort((a, b) => b.t - a.t)
    .map((x) => x.p);
}
function refreshToday() {
  refreshAsk();
  const el = $('today');
  if (!el) return;
  const pid = partnerId();
  const col = (uid, cls) => {
    const list = todayFor(uid);
    const shown = list.slice(0, 4).map((p) => `<a href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener">${esc(p.title)}</a>`).join(', ');
    const items = list.length
      ? shown + (list.length > 4 ? `, and ${list.length - 4} more` : '')
      : (uid === state.me.id ? 'Nothing yet today. Your next one is waiting above.' : 'Nothing yet today.');
    return `<div class="today-col ${cls}"><h3><i aria-hidden="true"></i>${uid === state.me.id ? 'You today' : `${esc(nameOf(uid))} today`}</h3><p class="today-list">${items}</p></div>`;
  };
  el.innerHTML = col(state.me.id, 'me') + (pid ? col(pid, 'pt') : '');
  for (const p of $('hero').querySelectorAll('.person[data-uid]')) {
    const n = todayFor(p.dataset.uid).length;
    const t = p.querySelector('[data-today]');
    setNum(t, n, true);
    t.classList.toggle('on', n > 0);
  }
}

// ---------- render: list ----------
function matches(p, f, mine, theirs) {
  if (f.q && !p.title.toLowerCase().includes(f.q) && !p.id.includes(f.q)) return false;
  if (f.diff && p.diff !== f.diff) return false;
  if (f.free && p.plus) return false;
  const me = mine.has(p.id);
  const pt = theirs.has(p.id);
  if (f.status === 'todo' && me) return false;
  if (f.status === 'mine' && !me) return false;
  if (f.status === 'partner' && !(pt && !me)) return false;
  if (f.status === 'both' && !(pt && me)) return false;
  return true;
}

function lineHTML(p, mine, theirs, pid) {
  const d = mine.has(p.id);
  const t = theirs.has(p.id);
  const fresh = t && state.fresh.has(p.id);
  const pName = pid ? esc(nameOf(pid)) : '';
  const meta = [
    p.plus ? '<span class="tuf" title="Needs a TUF+ subscription: no free copy of this exact problem">TUF+</span>'
      : p.site === 'GfG' ? '<span class="tuf" title="Opens a free copy on GeeksforGeeks">GfG</span>'
      : p.site === 'C360' ? '<span class="tuf" title="Opens a free copy on Code360 (Coding Ninjas)">C360</span>'
      : p.tuf ? '<span class="tuf" title="Opens on takeuforward.org">TUF</span>' : '',
    p.diff ? `<span class="diff ${p.diff}">${p.diff}</span>` : p.tier ? `<span class="tier">${p.tier}</span>` : '',
  ].join('');
  return `<div class="line${d ? ' mine' : ''}${t ? ' theirs' : ''}${fresh ? ' fresh' : ''}" data-id="${esc(p.id)}">
    <label class="berth me"><input type="checkbox" class="tick" data-id="${esc(p.id)}"${d ? ' checked' : ''} aria-label="${esc(p.title)}: solved by me"><span class="box"><svg aria-hidden="true"><use href="#i-check"/></svg></span></label>
    ${pid ? `<span class="berth pt" role="img" aria-label="${pName} ${t ? 'solved this' : "hasn't solved this yet"}" title="${pName} ${t ? 'solved this' : "hasn't solved this yet"}"><i></i></span>` : ''}
    <a class="pname" href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener"><span class="t">${esc(p.title)}</span><svg class="out" aria-hidden="true"><use href="#i-out"/></svg><span class="sr"> (opens in a new tab)</span></a>
    <span class="meta">${meta}</span>
  </div>`;
}

function bodyHTML(g, f, mine, theirs, pid) {
  let html = '';
  let lastSub = null;
  for (const p of g.items) {
    if (!matches(p, f, mine, theirs)) continue;
    if (p.sub && p.sub !== lastSub) {
      html += `<h3 class="subh">${esc(p.sub)}</h3>`;
      lastSub = p.sub;
    }
    html += lineHTML(p, mine, theirs, pid);
  }
  return html;
}

let firstPaint = true;
function renderList({ entrance = false } = {}) {
  const sheet = currentSheet();
  const f = filters();
  const filtering = isFiltering();
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  const list = $('list');
  list.classList.toggle('solo', !pid);

  let html = '';
  let shown = 0;
  for (const g of sheet.groups) {
    const key = `${sheet.key}::${g.name}`;
    const count = filtering ? g.items.filter((p) => matches(p, f, mine, theirs)).length : g.items.length;
    if (filtering && !count) continue;
    shown += count;
    const open = filtering || state.open.has(key);
    html += `<section class="coach${open ? ' is-open' : ''}" id="coach-${g.idx}" data-sec="${g.idx}" data-key="${esc(key)}">
      <h2 class="coach-h"><button type="button" class="coach-toggle" aria-expanded="${open}" aria-controls="cb-${g.idx}">
        <svg class="chev" aria-hidden="true"><use href="#i-chev"/></svg>
        <span class="cname">${esc(g.name)}</span>
        <span class="tally">${filtering ? `<span class="t-match">${count} shown</span>` : ''}<span class="t-pair"><span class="t-me" data-me>0</span>${pid ? '<span class="t-pt" data-pt>0</span>' : ''}<span class="t-of"><span class="sl">/ </span>${g.items.length}<span class="pw"> problems</span></span></span>
          <span class="strip" aria-hidden="true">${g.items.map((p) => `<i class="d" data-id="${esc(p.id)}"></i>`).join('')}</span></span>
      </button></h2>
      <div class="coach-body" id="cb-${g.idx}" role="group" aria-label="${esc(g.name)}"${open ? '' : ' hidden'}>${open ? bodyHTML(g, f, mine, theirs, pid) : ''}</div>
    </section>`;
  }
  list.innerHTML = html || `<div class="empty"><p class="empty-t">No problems match.</p><p>Try a different search, or clear the filters to see the whole sheet.</p><button type="button" class="btn" data-clear>Clear filters</button></div>`;
  $('result-count').textContent = filtering ? `${shown} ${shown === 1 ? 'problem matches' : 'problems match'}` : '';
  syncToggleAll();
  refreshCounts();
  if ($('hero').childElementCount) refreshDots();
  observeFresh();
  if (entrance || firstPaint) staggerIn(list.children, { step: 26, max: 10, duration: 420, y: 10 });
  firstPaint = false;
}

function render({ entrance = false } = {}) {
  if (!state.me || !state.data) return;
  renderTabs();
  for (const o of $('f-status').options) if (['partner', 'both'].includes(o.value)) o.disabled = !partnerId();
  if (!partnerId() && ['partner', 'both'].includes($('f-status').value)) $('f-status').value = '';
  renderHero();
  renderList({ entrance });
  refreshDots();
}

// ---------- in-place updates (no re-render, so focus and scroll stay put) ----------
function refreshProblem(id, { landed = null } = {}) {
  const mine = doneSet(state.me.id).has(id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid).has(id) : false;
  const fresh = theirs && state.fresh.has(id);
  for (const line of $('list').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) {
    line.classList.toggle('mine', mine);
    line.classList.toggle('theirs', theirs);
    line.classList.toggle('fresh', fresh);
    const box = line.querySelector('.tick');
    if (box.checked !== mine) box.checked = mine;
    const pt = line.querySelector('.berth.pt');
    if (pt) {
      const label = `${nameOf(pid)} ${theirs ? 'solved this' : "hasn't solved this yet"}`;
      pt.setAttribute('aria-label', label);
      pt.title = label;
      if (landed === 'pt' && !reduced()) pt.querySelector('i').animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: SPRING });
    }
    if (landed === 'me' && !reduced()) {
      line.querySelector('.box').animate([{ transform: 'scale(.82)' }, { transform: 'scale(1)' }], { duration: 420, easing: SPRING });
    }
  }
  if (fresh) observeFresh();
  for (const dot of document.querySelectorAll(`#app .d[data-id="${CSS.escape(id)}"]`)) {
    const had = dot.className;
    paintDot(dot, mine, theirs, fresh);
    if (landed && had !== dot.className && !reduced()) {
      dot.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.45)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 620, easing: OUT });
      if (mine && theirs && dot.closest('.cl')) drawDotLoop(dot);
    }
  }
}

// Both of you have it now: a rice-flour loop draws itself around the dot.
function drawDotLoop(dot) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'd-loop');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<circle cx="10" cy="10" r="8.5" pathLength="1" transform="rotate(-90 10 10)"/>';
  dot.classList.add('drawing');
  dot.append(svg);
  const a = svg.firstChild.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay: 180, easing: OUT, fill: 'backwards' });
  const done = () => { svg.remove(); dot.classList.remove('drawing'); };
  a.onfinish = done;
  setTimeout(done, 1200);
}

function paintDot(dot, m, p, fresh) {
  dot.classList.toggle('m', m);
  dot.classList.toggle('p', p);
  dot.classList.toggle('fresh', !!fresh);
}

function refreshDots() {
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  for (const dot of document.querySelectorAll('#hero .cl .d, #list .strip .d')) {
    const id = dot.dataset.id;
    paintDot(dot, mine.has(id), theirs.has(id), theirs.has(id) && state.fresh.has(id));
  }
}

function refreshAll() {
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  for (const line of $('list').querySelectorAll('.line')) {
    const id = line.dataset.id;
    line.classList.toggle('mine', mine.has(id));
    line.classList.toggle('theirs', theirs.has(id));
    line.querySelector('.tick').checked = mine.has(id);
  }
  refreshDots();
  refreshCounts();
  refreshNext();
  refreshToday();
}

function refreshCounts({ roll = false } = {}) {
  const sheet = currentSheet();
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  const total = sheet.items.length;

  for (const el of $('hero').querySelectorAll('.person[data-uid]')) {
    const set = el.dataset.uid === state.me.id ? mine : theirs;
    const n = sheet.items.filter((p) => set.has(p.id)).length;
    setNum(el.querySelector('[data-n]'), n, roll);
    el.querySelector('[data-pct]').textContent = total ? Math.round((n / total) * 100) : 0;
  }

  for (const g of sheet.groups) {
    const nMe = g.items.filter((p) => mine.has(p.id)).length;
    const nPt = g.items.filter((p) => theirs.has(p.id)).length;
    const len = g.items.length;
    const sec = $(`coach-${g.idx}`);
    if (sec) {
      setNum(sec.querySelector('[data-me]'), nMe, roll);
      setNum(sec.querySelector('[data-pt]'), nPt, roll);
      sec.querySelector('[data-me]').classList.toggle('z', !nMe);
      sec.querySelector('[data-pt]')?.classList.toggle('z', !nPt);
      sec.querySelector('.t-pair').classList.toggle('zero', !nMe && !nPt);
      sec.classList.toggle('done-me', nMe === len);
      sec.querySelector('.coach-toggle').setAttribute('aria-label',
        `${g.name}: you ${nMe}${pid ? `, ${nameOf(pid)} ${nPt}` : ''}, of ${len}${nMe === len ? '. You finished this section' : ''}`);
    }
    const cl = $('hero').querySelector(`.cl[data-sec="${g.idx}"]`);
    if (cl) {
      cl.setAttribute('aria-label', `${g.name}: you ${nMe}${pid ? `, ${nameOf(pid)} ${nPt}` : ''}, of ${len}`);
      setLoop(cl, !!pid && nMe === len && nPt === len, roll);
    }
  }
}

// When both of you finish a section, a loop closes around its dots, like a finished muggulu.
function setLoop(cl, on, draw) {
  let svg = cl.querySelector('.cl-loop');
  if (!on) { svg?.remove(); return; }
  if (svg) return;
  // a stadium-shaped loop around the cluster's dots (not its label)
  const dots = cl.querySelector('.cl-dots');
  const box = cl.getBoundingClientRect();
  const r = dots.getBoundingClientRect();
  const pad = 5;
  const x = r.left - box.left - pad, y = r.top - box.top - pad, w = r.width + pad * 2, h = r.height + pad * 2;
  cl.insertAdjacentHTML('beforeend', `<svg class="cl-loop" aria-hidden="true"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(h, w) / 2}" pathLength="1"/></svg>`);
  svg = cl.querySelector('.cl-loop');
  const rect = svg.querySelector('rect');
  if (draw && !reduced()) {
    rect.style.strokeDasharray = '1';
    rect.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: OUT, fill: 'backwards' });
  }
}

// Your own finished section: its dots ripple once, and the header's mark lands.
function celebrateSection(idx) {
  if (reduced()) return;
  const dots = [...$('hero').querySelectorAll(`.cl[data-sec="${idx}"] .d`)];
  dots.forEach((d, i) => d.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 520, delay: Math.min(i * 12, 420), easing: OUT }));
  const h = $(`coach-${idx}`)?.querySelector('.cname');
  h?.animate([{ transform: 'none' }, { transform: 'translateY(-2px)' }, { transform: 'none' }], { duration: 520, easing: SPRING });
}

// A friend's ticks that arrived live stay marked until you've looked at them.
const seenIO = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const line = e.target;
    clearTimeout(line._seen);
    if (e.isIntersecting) line._seen = setTimeout(() => markSeen(line.dataset.id), 2500);
  }
}, { threshold: 0.9 });
function observeFresh() {
  seenIO.disconnect();
  for (const line of $('list').querySelectorAll('.line.fresh')) seenIO.observe(line);
}
function markSeen(id) {
  if (!state.fresh.delete(id)) return;
  for (const line of $('list').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) line.classList.remove('fresh');
  for (const d of document.querySelectorAll(`#app .d[data-id="${CSS.escape(id)}"]`)) d.classList.remove('fresh');
}

// ---------- sections ----------
function syncToggleAll() {
  const sheet = currentSheet();
  const keys = sheet.groups.map((g) => `${sheet.key}::${g.name}`);
  const allOpen = keys.every((k) => state.open.has(k));
  const btn = $('toggle-all');
  btn.textContent = allOpen ? 'Collapse all' : 'Expand all';
  btn.disabled = isFiltering();
  btn.title = isFiltering() ? 'Matching sections are already open' : '';
}

function setOpen(sec, open, { animate = true, remember = true } = {}) {
  const btn = sec.querySelector('.coach-toggle');
  const body = sec.querySelector('.coach-body');
  if ((btn.getAttribute('aria-expanded') === 'true') === open) return;
  const later = [...sec.parentElement.children].filter((el) => el.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_PRECEDING);
  btn.setAttribute('aria-expanded', open);
  sec.classList.toggle('is-open', open);
  if (remember && !isFiltering()) {
    open ? state.open.add(sec.dataset.key) : state.open.delete(sec.dataset.key);
    saveOpen();
    syncToggleAll();
  }
  body.getAnimations().forEach((a) => a.cancel());
  if (open) {
    if (!body.childElementCount) {
      const sheet = currentSheet();
      const pid = partnerId();
      body.innerHTML = bodyHTML(sheet.groups[+sec.dataset.sec], filters(), doneSet(state.me.id), pid ? doneSet(pid) : new Set(), pid);
      observeFresh();
    }
    flip(later, () => { body.hidden = false; });
    if (animate) staggerIn(body.children, { y: -6, step: 18, max: 14, duration: 360 });
  } else if (animate && !reduced()) {
    const out = body.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 140, easing: EXIT, fill: 'forwards' });
    out.onfinish = () => {
      if (btn.getAttribute('aria-expanded') === 'true') return out.cancel(); // reopened mid-exit
      flip(later, () => { body.hidden = true; });
      out.cancel();
    };
  } else {
    body.hidden = true;
  }
}

// ---------- events ----------
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sheet]');
  if (!b || b.dataset.sheet === currentSheet().key) return;
  selectSheet(b.dataset.sheet);
});
$('tabs').addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = [...$('tabs').querySelectorAll('[role="tab"]')];
  const i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  selectSheet(tabs[j].dataset.sheet);
  $('tabs').querySelector(`[data-sheet="${tabs[j].dataset.sheet}"]`).focus();
});
function selectSheet(key) {
  if (location.hash) location.hash = '';
  state.sheet = key;
  localStorage.setItem('sheet', key);
  for (const t of $('tabs').querySelectorAll('[role="tab"]')) {
    const on = t.dataset.sheet === key;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
  }
  placeInk();
  renderHero();
  refreshDots();
  renderList({ entrance: true });
  if (!reduced()) {
    $('hero').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: OUT });
    staggerIn($('mug').children, { y: 4, step: 14, max: 24, duration: 360 });
  }
}

$('list').addEventListener('change', (e) => {
  if (e.target.matches('.tick')) toggle(e.target.dataset.id, e.target.checked);
});
$('list').addEventListener('click', (e) => {
  const t = e.target.closest('.coach-toggle');
  if (t) {
    const sec = t.closest('.coach');
    const opening = t.getAttribute('aria-expanded') !== 'true';
    // closing a section whose header is stuck to the top: bring its start back into view first
    if (!opening && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' });
    setOpen(sec, opening);
    return;
  }
  if (e.target.closest('[data-clear]')) clearFilters();
});
$('list').addEventListener('pointerover', (e) => {
  const line = e.target.closest('.line.fresh');
  if (line) markSeen(line.dataset.id);
});
$('list').addEventListener('focusin', (e) => {
  const line = e.target.closest('.line.fresh');
  if (line) markSeen(line.dataset.id);
});

$('hero').addEventListener('change', async (e) => {
  if (e.target.id !== 'compare') return;
  await compareWith(e.target.value);
  $('compare')?.focus();
});
$('hero').addEventListener('click', (e) => {
  const lc = e.target.closest('[data-lc]');
  if (lc) return lcAction(lc.dataset.lc, lc.dataset.site);
  const a = e.target.closest('.cl');
  if (!a) return;
  e.preventDefault();
  let sec = $(`coach-${a.dataset.sec}`);
  if (!sec) { clearFilters(); sec = $(`coach-${a.dataset.sec}`); }
  if (!sec) return;
  setOpen(sec, true, { animate: false });
  sec.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  sec.querySelector('.coach-toggle').focus({ preventScroll: true });
  if (!reduced()) staggerIn(sec.querySelector('.coach-body').children, { y: 8, step: 20, max: 10, duration: 420 });
});

function clearFilters() {
  $('search').value = '';
  $('f-diff').value = '';
  $('f-status').value = '';
  $('f-access').value = '';
  renderList();
}

let typing;
$('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(renderList, 90); });
$('search').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('search').value) { e.preventDefault(); $('search').value = ''; renderList(); }
});
for (const id of ['f-diff', 'f-status', 'f-access']) $(id).addEventListener('change', () => renderList());
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || location.hash || e.ctrlKey || e.metaKey || e.altKey || $('app').classList.contains('hidden')) return;
  if (e.target.closest('input, select, textarea, [contenteditable]')) return;
  e.preventDefault();
  $('search').focus();
  $('search').select();
});

$('toggle-all').onclick = () => {
  const sheet = currentSheet();
  const keys = sheet.groups.map((g) => `${sheet.key}::${g.name}`);
  const allOpen = keys.every((k) => state.open.has(k));
  keys.forEach((k) => (allOpen ? state.open.delete(k) : state.open.add(k)));
  saveOpen();
  renderList({ entrance: true });
};

// the top bar gains its rule once the page scrolls under it
let scrolled = false;
addEventListener('scroll', () => {
  const s = scrollY > 4;
  if (s !== scrolled) { scrolled = s; document.querySelector('.top').classList.toggle('scrolled', s); }
}, { passive: true });

// catch up on anything missed while the tab was in the background
let returning = false;
let napping; // stop listening half a minute after the tab is hidden: live connections are limited
document.addEventListener('visibilitychange', async () => {
  if (!state.me || $('app').classList.contains('hidden')) return;
  clearTimeout(napping);
  if (document.visibilityState !== 'visible') { napping = setTimeout(unsubscribe, 30000); return; }
  returning = true;
  try {
    const key = () => friends().map((p) => p.id + p.display_name).join() + state.compare;
    const before = key();
    await loadPeople();
    await Promise.all([loadProgress(), before === key() ? null : loadLinks()]);
    before === key() ? refreshAll() : render();
    social.refresh();
    if (!state.channels.length || before !== key()) subscribe();
    await Promise.race([lcSync(), new Promise((r) => setTimeout(r, 2500))]);
  } catch { /* offline: still ask below, a failed save says so */ } finally { returning = false; }
  showAsk();
});
// Two windows side by side: coming back changes focus, not visibility.
addEventListener('focus', () => setTimeout(() => { if (!returning) showAsk(); }, 400));

// ---------- "Did you solve it?" ----------
// Opening a problem remembers it (per person, on this device). On return the app asks about it,
// newest first, unless it got ticked meanwhile (by hand, by auto-tick or on another device).
const ASK_MAX_AGE = 24 * 3600e3;
const askKey = () => `opened:${state.me.id}`;
function openedList() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(askKey())) || []; } catch { /* unreadable: start over */ }
  return list.filter((o) => state.byId.has(o.id) && Date.now() - o.at < ASK_MAX_AGE && !doneSet(state.me.id).has(o.id));
}
const saveOpened = (list) => localStorage.setItem(askKey(), JSON.stringify(list.slice(0, 5)));
const forgetOpened = (ids) => saveOpened(openedList().filter((o) => !ids.includes(o.id)));

function rememberOpen(e) {
  const a = e.target.closest?.('a[data-open]');
  if (!a || !state.me || (e.type === 'auxclick' && e.button !== 1)) return;
  const id = a.dataset.open;
  hideAsk();
  if (!doneSet(state.me.id).has(id)) saveOpened([{ id, at: Date.now() }, ...openedList().filter((o) => o.id !== id)]);
}
document.addEventListener('click', rememberOpen);
document.addEventListener('auxclick', rememberOpen);

function showAsk() {
  if (!state.me || document.visibilityState !== 'visible' || $('app').classList.contains('hidden')) return;
  const list = openedList();
  if (!list.length) return hideAsk();
  const box = $('ask');
  const p = state.byId.get(list[0].id);
  if (!box.hidden && box.dataset.id === p.id) return;
  const wasHidden = box.hidden;
  box.dataset.id = p.id;
  box.innerHTML = `<p class="ask-q" id="ask-q">Did you solve <b>${esc(p.title)}</b>?${list.length > 1 ? `<span class="ask-more">${list.length - 1} more to answer</span>` : ''}</p>
    <div class="ask-row">
      <button class="btn primary" type="button" data-ask="yes">Solved</button>
      <button class="btn" type="button" data-ask="no">Didn’t solve</button>
      <a class="btn quiet" href="${esc(problemUrl(p))}" data-open="${esc(p.id)}" target="_blank" rel="noopener">Visit and check<svg class="icon" aria-hidden="true"><use href="#i-out"/></svg><span class="sr"> (opens in a new tab)</span></a>
    </div>`;
  box.hidden = false;
  document.body.classList.add('has-ask');
  if (wasHidden) box.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate(-50%, 16px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: reduced() ? 200 : 420, easing: SPRING });
}
function hideAsk() {
  $('ask').hidden = true;
  document.body.classList.remove('has-ask');
}
// The question answers itself when its problem gets ticked some other way.
function refreshAsk() {
  if (!$('ask').hidden && doneSet(state.me.id).has($('ask').dataset.id)) { hideAsk(); showAsk(); }
}
$('ask').addEventListener('click', (e) => {
  const what = e.target.closest('[data-ask]')?.dataset.ask;
  if (!what) return;
  const { id } = $('ask').dataset;
  forgetOpened([id]);
  if (what === 'yes') {
    toast(`Ticked ${state.byId.get(id).title}`, 2400, 'me');
    if (!doneSet(state.me.id).has(id)) toggle(id, true);
  }
  hideAsk();
  showAsk();
  $('ask').querySelector('button')?.focus();
});

// ---------- boot ----------
const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };
let dataReady = null;
function loadData() {
  dataReady ||= fetch('data/problems.json')
    .then((r) => { if (!r.ok) throw new Error(`problem list returned ${r.status}`); return r.json(); })
    .then((d) => {
      // expand compact rows: [id, title, diff, tier, sectionIndex, sub, tufSlug?, [site, url, access]?]
      for (const s of d.sheets) {
        s.items = s.rows.map(([id, title, diff, tier, sec, sub, tuf, link]) => ({
          id, title, diff: DIFF[diff] || null, tier: TIER[tier] || null, section: s.sections[sec], sec, sub: sub || null, tuf: tuf || null,
          site: link ? link[0] : null, url: link ? link[1] : null, plus: !!link && link[2] === 'plus',
        }));
        s.groups = s.sections.map((name, idx) => ({ name, idx, items: s.items.filter((p) => p.sec === idx) })).filter((g) => g.items.length);
        for (const p of s.items) if (!state.byId.has(p.id)) state.byId.set(p.id, p);
      }
      state.data = d;
    })
    .catch((err) => { dataReady = null; throw err; });
  return dataReady;
}

// A step that never answers shows the error screen (naming the step) instead of spinning forever.
let bootStep = '';
function step(name, promise, ms = 12000) {
  bootStep = name;
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error(`${name} took too long`)), ms))]);
}
function failBoot(err) {
  const why = err?.message ? `${err.message[0].toUpperCase()}${err.message.slice(1).replace(/\.$/, '')}. ` : '';
  $('fail-msg').textContent = `${why}Check your connection, then try again.`;
  show('fail');
}

async function boot() {
  show('boot');
  try {
    await step('Loading the problem list', loadData());
    await step('Loading your account', loadPeople());
    await step('Loading progress', Promise.all([loadProgress(), loadLinks()]));
  } catch (err) {
    failBoot(err);
    return;
  }
  firstPaint = true;
  try {
    show('app');
    render({ entrance: true });
  } catch (err) {
    failBoot(new Error(`Drawing the page failed (${err?.message || err})`));
    return;
  }
  try { arrive(); } catch { /* motion only */ }
  subscribe();
  social.route();
  Promise.race([lcSync(), new Promise((r) => setTimeout(r, 2500))]).then(showAsk);
}

// The one orchestrated entrance: people, then Up next, then the dots fill in section by section.
function arrive() {
  if (reduced()) { $('app').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); return; }
  staggerIn($('hero').querySelectorAll('.person, .upnext'), { y: 10, step: 70, duration: 560 });
  const clusters = [...$('hero').querySelectorAll('.cl')];
  clusters.forEach((cl, i) => cl.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 120 + i * 22, easing: OUT, fill: 'backwards' }));
  staggerIn([$('today'), document.querySelector('.filters')], { y: 8, step: 60, duration: 480 });
}

// No auth answer at all (supabase-js didn't load or hung): say so after 12 s.
const authWatch = setTimeout(() => { if (booted === undefined) failBoot(new Error('Sign-in check took too long')); }, 12000);

let booted; // undefined until the first auth event, so a signed-out start still shows the login form
sb.auth.onAuthStateChange((_event, session) => {
  const uid = session?.user?.id || null;
  if (uid === booted) return;
  clearTimeout(authWatch);
  booted = uid;
  if (!session) {
    state.me = null;
    state.fresh.clear();
    state.people = [];
    state.compare = null;
    state.linkEdit = null;
    unsubscribe();
    hideAsk();
    $('auth-form').reset();
    setAuthMode(resetToken ? 'reset' : 'in');
    document.title = 'DSA Mates';
    setBusy($('auth-submit'), false, MODES[mode].button);
    show('auth');
    return;
  }
  state.me = session.user;
  if (resetToken) { setAuthMode('reset'); show('auth'); return; }
  // run outside the auth callback (supabase-js recommends not awaiting inside it)
  setTimeout(boot, 0);
});

// Installable app: the service worker caches the site so it opens from the home screen, even offline.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// ---------- auto-tick from LeetCode and GeeksforGeeks ----------
// The "leetcode" Edge Function reads each linked account's public solves (LeetCode: last 20 accepted;
// GfG: all) and ticks sheet problems. It runs every 15 min (pg_cron) and when the app opens.
// Code360 keeps its solved list private, so those rows are ticked by hand.
function ago(iso) {
  if (!iso) return 'not checked yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'checked just now';
  if (m < 60) return `checked ${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `checked ${h} h ago` : `checked ${Math.round(h / 24)} d ago`;
}

const linksHTML = (uid) => Object.keys(LINK_SITES).map((site) => linkHTML(uid, site)).join('');

function linkHTML(uid, site) {
  const { name, help, max } = LINK_SITES[site];
  const link = state.links[site].get(uid);
  if (uid !== state.me.id) {
    return link ? `<p class="p-lc"><span>${name} <b>${esc(link.username)}</b></span><span title="Anyone can type any ${name} username">not verified</span></p>` : '';
  }
  const attr = (what) => `data-lc="${what}" data-site="${site}"`;
  if (state.linkEdit === site) {
    return `<form class="lc-form" id="lc-form" data-site="${site}" novalidate>
      <label class="sr" for="lc-input">${name} username</label>
      <input id="lc-input" name="username" placeholder="${name} username" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${max}" value="${esc(link?.username || '')}">
      <button class="btn primary" type="submit">${link ? 'Save' : 'Connect'}</button>
      <p class="lc-msg" id="lc-msg" role="alert"></p>
      <p class="lc-help">${help} New solves tick within 15 minutes, or when you open the app. Unticking stays manual.</p>
      <div class="lc-row"><button class="btn quiet" type="button" ${attr('cancel')}>Cancel</button>${link ? `<button class="btn quiet" type="button" ${attr('unlink')}>Disconnect</button>` : ''}</div>
    </form>`;
  }
  if (!link) return `<p class="p-lc"><button class="lc-btn" type="button" ${attr('edit')}>Connect ${name}</button><span>to tick solves automatically</span></p>`;
  return `<p class="p-lc"><span>${name} <b>${esc(link.username)}</b></span><span title="Last checked">${ago(link.checked_at)}</span><button class="lc-btn" type="button" ${attr('sync')} aria-label="Sync with ${name} now"><svg class="icon" aria-hidden="true"><use href="#i-sync"/></svg>Sync</button><button class="lc-btn" type="button" ${attr('edit')} aria-label="Change ${name} username">Change</button></p>`;
}

const lcBtn = (what, site) => `[data-lc="${what}"][data-site="${site}"]`;

function redrawPeople(focus) {
  const pid = partnerId();
  $('hero').querySelector('.people').innerHTML = personHTML(state.me.id, 'me') + personHTML(pid, 'pt');
  refreshCounts();
  refreshToday();
  if (focus) $('hero').querySelector(focus)?.focus();
}

const lcCall = (action, extra = {}) => fnCall('leetcode', { action, ...extra });

const titles = (ids) => ids.length === 1 ? (state.byId.get(ids[0])?.title || ids[0]) : `${ids.length} problems`;

let lcBusy = false;
// site = the one whose Sync button was pressed; without it (app opened) only new ticks are announced.
async function lcSync(site = null) {
  if (lcBusy || !state.me || !Object.values(state.links).some((m) => m.has(state.me.id))) return;
  lcBusy = true;
  try {
    const { results = [] } = await lcCall('sync');
    for (const r of results) {
      const link = state.links[r.site || 'leetcode']?.get(r.user_id);
      if (link && !r.skipped && !r.error) link.checked_at = new Date().toISOString();
    }
    const mine = results.filter((r) => r.user_id === state.me.id);
    const ticked = mine.filter((r) => r.added?.length);
    if (ticked.length) {
      forgetOpened(ticked.flatMap((r) => r.added));
      toast(`From ${ticked.map((r) => LINK_SITES[r.site || 'leetcode'].name).join(' and ')}: ticked ${titles(ticked.flatMap((r) => r.added))}`, 3600, 'me');
    } else if (site) {
      const { name } = LINK_SITES[site];
      const r = mine.find((x) => (x.site || 'leetcode') === site);
      toast(r?.error ? `${name} sync failed: ${r.error}` : r?.skipped ? 'Checked less than a minute ago. Try again shortly.' : `Up to date: no new sheet problems solved on ${name}.`);
    }
  } catch (err) {
    if (site) toast(`${LINK_SITES[site].name} sync failed: ${err.message}`);
  } finally {
    lcBusy = false;
    if (!state.linkEdit && $('hero').querySelector('.people')) redrawPeople(site ? lcBtn('sync', site) : null);
  }
}

function lcAction(what, site) {
  const { name } = LINK_SITES[site];
  if (what === 'edit') { state.linkEdit = site; redrawPeople('#lc-input'); return; }
  if (what === 'cancel') { state.linkEdit = null; redrawPeople(lcBtn('edit', site)); return; }
  if (what === 'sync') { toast(`Checking ${name}…`, 1500); lcSync(site); return; }
  if (what === 'unlink') {
    lcCall('unlink', { site })
      .then(() => { state.links[site].delete(state.me.id); state.linkEdit = null; redrawPeople(lcBtn('edit', site)); toast(`${name} disconnected.`); })
      .catch((err) => { const msg = $('lc-msg'); if (msg) msg.textContent = err.message; });
  }
}

$('hero').addEventListener('submit', async (e) => {
  if (e.target.id !== 'lc-form') return;
  e.preventDefault();
  const { site } = e.target.dataset;
  const { name } = LINK_SITES[site];
  const input = $('lc-input');
  const username = input.value.trim();
  const msg = $('lc-msg');
  if (!username) { msg.textContent = `Enter your ${name} username.`; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  const btn = e.target.querySelector('button[type="submit"]');
  setBusy(btn, true, 'Checking…');
  try {
    const r = await lcCall('link', { site, username });
    state.links[site].set(state.me.id, { username: r.username, checked_at: new Date().toISOString() });
    state.linkEdit = null;
    redrawPeople(lcBtn('sync', site));
    toast(r.added?.length ? `Connected ${r.username}. Ticked ${titles(r.added)} you already solved.` : `Connected ${r.username}. New solves will tick here automatically.`, 4200, 'me');
  } catch (err) {
    setBusy(btn, false, state.links[site].has(state.me.id) ? 'Save' : 'Connect');
    msg.textContent = err.message;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
});

// ---------- friends, Discover, settings (social.js) ----------
const social = initSocial({ sb, state, $, esc, toast, setBusy, reduced, staggerIn, friends, fnCall, loadPeople, render, compareWith, subscribe, loadProgress, loadLinks, setNextbar: () => setNextbar(!nextVisible), placeInk });
