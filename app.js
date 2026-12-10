import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// LeetCode problems use their slug as id; problems only on takeuforward carry their TUF slug.
const problemUrl = (p) => (p.tuf
  ? `https://takeuforward.org/practice/dsa/${encodeURIComponent(p.tuf)}`
  : `https://leetcode.com/problems/${p.id}/`);

const state = {
  data: null,            // { sheets: [{ key, name, items, groups }] }
  byId: new Map(),       // problem id -> problem (first sheet that has it)
  me: null,              // auth user
  profiles: new Map(),   // id -> display_name
  done: new Map(),       // user_id -> Set(problem_id)
  sheet: localStorage.getItem('sheet') || 'a2z',
  // first visit on this device: open the first section of each sheet so there is something to tick
  open: new Set(JSON.parse(localStorage.getItem('open') || '["a2z::Beginner Problems","nc250::Arrays & Hashing"]')),
  fresh: new Set(),      // partner ticks that arrived live and haven't been seen yet
  seq: new Map(),        // problem id -> latest local toggle number (so a stale failure can't undo a newer tick)
  channel: null,
  lc: new Map(),         // user_id -> { username, checked_at } (LeetCode auto-tick)
  lcEdit: false,         // the LeetCode form is open in my row
};

// ---------- motion ----------
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reduceMQ.matches;
const SPRING = CSS.supports('transition-timing-function', 'linear(0, 1)')
  ? 'linear(0, 0.034 1.3%, 0.14 2.9%, 0.31 4.9%, 0.53 7.6%, 0.74 10.7%, 0.88 14%, 0.97 17.6%, 1.02 21.6%, 1.04 26%, 1.035 31%, 1.015 38%, 1 46%, 0.996 56%, 1)'
  : 'cubic-bezier(0.16, 1, 0.3, 1)';
const OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EXIT = 'cubic-bezier(0.4, 0, 1, 1)';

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
    const a = el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: SPRING });
    a.id = 'flip';
  });
  return result;
}

// ---------- small helpers ----------
const VIEWS = ['boot', 'auth', 'name', 'fail', 'app'];
function show(id) {
  VIEWS.forEach((x) => $(x).classList.toggle('hidden', x !== id));
  const view = $(id);
  if (id !== 'boot' && id !== 'app') staggerIn(view.querySelector('.gate-inner').children, { y: 8, step: 40, duration: 420 });
}

function toast(msg, ms = 3200) {
  const t = $('toast');
  t.getAnimations().forEach((a) => a.cancel());
  t.textContent = msg;
  t.hidden = false;
  t.animate(reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate(-50%, 14px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 320, easing: SPRING });
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    const out = t.animate([{ opacity: 1 }, { opacity: 0, transform: reduced() ? 'translate(-50%, 0)' : 'translate(-50%, 8px)' }], { duration: 160, easing: EXIT, fill: 'forwards' });
    out.onfinish = () => { t.hidden = true; out.cancel(); };
  }, ms);
}

const doneSet = (uid) => state.done.get(uid) || state.done.set(uid, new Set()).get(uid);
const others = () => [...state.profiles.keys()].filter((id) => id !== state.me.id);
const partnerId = () => others()[0] || null;
const nameOf = (id) => state.profiles.get(id) || 'Partner';
const initialOf = (id) => (nameOf(id).trim()[0] || 'P').toUpperCase();
const currentSheet = () => state.data.sheets.find((s) => s.key === state.sheet) || state.data.sheets[0];
const filters = () => ({ q: $('search').value.trim().toLowerCase(), diff: $('f-diff').value, status: $('f-status').value });
const isFiltering = () => { const f = filters(); return !!(f.q || f.diff || f.status); };
const saveOpen = () => localStorage.setItem('open', JSON.stringify([...state.open]));
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

// ---------- auth ----------
// Accounts are <username>@dsa.tejam.tech, created by the "signup" Edge Function.
const DOMAIN = 'dsa.tejam.tech';
const toEmail = (u) => (u.includes('@') ? u : `${u}@${DOMAIN}`);
const fromEmail = (e) => (e || '').split('@')[0];

let signUpMode = false;
function setAuthMode(up) {
  signUpMode = up;
  $('confirm-row').classList.toggle('hidden', !up);
  $('user-hint').classList.toggle('hidden', !up);
  $('auth-pass2').required = up;
  $('auth-pass').autocomplete = up ? 'new-password' : 'current-password';
  $('auth-title').textContent = up ? 'Create your account' : 'Sign in';
  $('auth-submit').textContent = up ? 'Create account' : 'Sign in';
  $('auth-switch-text').textContent = up ? 'Have an account?' : 'New here?';
  $('auth-toggle').textContent = up ? 'Sign in instead' : 'Create an account';
  authMsg('');
  if (up && !reduced()) $('confirm-row').animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: OUT });
}
$('auth-toggle').onclick = () => { setAuthMode(!signUpMode); $('auth-user').focus(); };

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

// Sign-up goes through the "signup" Edge Function (supabase/functions/signup), which creates a
// confirmed <username>@dsa.tejam.tech account and closes after two accounts exist.
async function signUp(username, password) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
    body: JSON.stringify({ username, password }),
  });
  const body = await res.json().catch(() => ({}));
  return res.ok ? null : body.error || `Sign-up failed (${res.status}).`;
}

$('auth-form').onsubmit = async (e) => {
  e.preventDefault();
  const user = $('auth-user').value.trim().toLowerCase();
  const password = $('auth-pass').value;
  if (!user) return authMsg('Enter your username.', 'auth-user');
  if (!password) return authMsg('Enter your password.', 'auth-pass');
  if (signUpMode) {
    if (!/^[a-z0-9_]{3,20}$/.test(user)) return authMsg('Usernames are 3–20 characters: lowercase letters, numbers or _.', 'auth-user');
    if (password !== $('auth-pass2').value) return authMsg("Passwords don't match.", 'auth-pass2');
  }
  const btn = $('auth-submit');
  authMsg('');
  setBusy(btn, true, signUpMode ? 'Creating account…' : 'Signing in…');
  const done = () => setBusy(btn, false, signUpMode ? 'Create account' : 'Sign in');
  try {
    if (signUpMode) {
      const err = await signUp(user, password);
      if (err) { done(); return authMsg(err, 'auth-user'); }
    }
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(user), password });
    if (error) {
      done();
      return authMsg(error.message === 'Invalid login credentials' ? 'Wrong username or password.' : error.message, 'auth-pass');
    }
    // success: the auth listener switches views; keep the button busy until then
  } catch {
    done();
    authMsg("Couldn't reach the server. Check your connection and try again.");
  }
};

$('signout').onclick = () => sb.auth.signOut();
$('fail-signout').onclick = () => sb.auth.signOut();
$('fail-retry').onclick = () => boot();

$('name-form').onsubmit = async (e) => {
  e.preventDefault();
  const display_name = $('name-input').value.trim();
  if (!display_name) { $('name-msg').textContent = 'Enter a name.'; return $('name-input').focus(); }
  const btn = e.target.querySelector('button');
  setBusy(btn, true, 'Saving…');
  const { error } = await sb.from('profiles').upsert({ id: state.me.id, display_name });
  setBusy(btn, false, 'Continue');
  if (error) return ($('name-msg').textContent = `Couldn't save your name: ${error.message}`);
  await boot();
};

// ---------- data ----------
async function loadProfiles() {
  const { data, error } = await sb.from('profiles').select('id, display_name');
  if (error) throw error;
  state.profiles = new Map(data.map((p) => [p.id, p.display_name]));
}

async function loadLinks() {
  const { data, error } = await sb.from('leetcode_links').select('user_id, username, checked_at');
  if (error) return; // optional feature: the tracker works without it
  state.lc = new Map(data.map((r) => [r.user_id, { username: r.username, checked_at: r.checked_at }]));
}

async function loadProgress() {
  const { data, error } = await sb.from('progress').select('user_id, problem_id').range(0, 9999);
  if (error) throw error;
  state.done = new Map();
  for (const r of data) doneSet(r.user_id).add(r.problem_id);
}

function subscribe() {
  if (state.channel) sb.removeChannel(state.channel);
  state.channel = sb
    .channel('progress-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'progress' }, async (p) => {
      const row = p.eventType === 'DELETE' ? p.old : p.new;
      if (!row?.user_id || !row?.problem_id) return;
      const set = doneSet(row.user_id);
      const had = set.has(row.problem_id);
      if (p.eventType === 'DELETE') set.delete(row.problem_id);
      else set.add(row.problem_id);
      if (!state.profiles.has(row.user_id)) { await loadProfiles().catch(() => {}); return render(); }
      if (row.user_id !== state.me.id && p.eventType !== 'DELETE' && !had) {
        state.fresh.add(row.problem_id);
        const prob = state.byId.get(row.problem_id);
        if (prob) toast(`${nameOf(row.user_id)} solved ${prob.title}`);
      }
      if (p.eventType === 'DELETE') state.fresh.delete(row.problem_id);
      refreshProblem(row.problem_id);
      refreshCounts();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadProfiles().then(render).catch(() => {}))
    .subscribe();
}

async function toggle(problemId, checked) {
  const mine = doneSet(state.me.id);
  const n = (state.seq.get(problemId) || 0) + 1;
  state.seq.set(problemId, n);
  checked ? mine.add(problemId) : mine.delete(problemId);
  refreshProblem(problemId, true);
  refreshCounts();
  const { error } = await Promise.resolve(checked
    ? sb.from('progress').upsert({ user_id: state.me.id, problem_id: problemId }, { ignoreDuplicates: true })
    : sb.from('progress').delete().match({ user_id: state.me.id, problem_id: problemId })
  ).catch((err) => ({ error: err }));
  if (error && state.seq.get(problemId) === n) {
    checked ? mine.delete(problemId) : mine.add(problemId);
    refreshProblem(problemId);
    refreshCounts();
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
  ink.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth})`;
}
addEventListener('resize', () => placeInk(false));

// ---------- render: manifest (who has done what, plus the seat map) ----------
function renderManifest() {
  const sheet = currentSheet();
  const pid = partnerId();
  const pax = (uid, cls) => {
    const label = uid ? esc(nameOf(uid)) : 'Partner';
    return `<div class="pax ${cls}" data-uid="${uid || ''}">
      <span class="swatch" aria-hidden="true"></span>
      <span class="pax-name">${label}${uid === state.me.id ? '<span class="you">you</span>' : ''}</span>
      ${uid ? `<span class="pax-count"><b data-n>0</b><span class="of">/ ${sheet.items.length}</span></span>
      <span class="pax-pct" data-pct>0%</span>
      <span class="pax-split" data-split></span>
      ${lcHTML(uid)}` : '<span class="pax-wait">Seat open: waiting for your partner to sign up.</span>'}
    </div>`;
  };
  const coaches = sheet.groups
    .map((g) => `<a class="sm-coach" href="#coach-${g.idx}" data-sec="${g.idx}" title="${String(g.idx + 1).padStart(2, '0')} ${esc(g.name)}">${g.items.map((p) => `<i class="seat" data-id="${p.id}"></i>`).join('')}</a>`)
    .join('');
  $('manifest').innerHTML = `
    <div class="pax-list">${pax(state.me.id, 'me')}${pax(pid, 'pt')}</div>
    <div class="seatmap${pid ? '' : ' solo'}" role="group" aria-label="Seat map: every problem in ${esc(sheet.name)}, top half you, bottom half your partner. Pick a section to jump to it.">${coaches}</div>
    <p class="seat-legend" aria-hidden="true"><span><i class="lg me"></i>${esc(nameOf(state.me.id))}</span>${pid ? `<span><i class="lg pt"></i>${esc(nameOf(pid))}</span>` : ''}<span class="lg-note">Each mark is one problem. Tap a section to jump there.</span></p>`;
}

// ---------- render: list ----------
function matches(p, f, mine, theirs) {
  if (f.q && !p.title.toLowerCase().includes(f.q) && !p.id.includes(f.q)) return false;
  if (f.diff && p.diff !== f.diff) return false;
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
    p.tuf ? '<span class="tuf" title="Opens on takeuforward.org">TUF</span>' : '<span></span>',
    p.tier ? `<span class="tier">${p.tier}</span>` : '<span class="tier"></span>',
    p.diff ? `<span class="diff ${p.diff}" title="${p.diff}"><i></i><i></i><i></i><span class="dl">${p.diff}</span></span>` : '<span class="diff"></span>',
  ].join('');
  return `<div class="line${d ? ' mine' : ''}${t ? ' theirs' : ''}${fresh ? ' fresh' : ''}" data-id="${p.id}">
    <label class="berth me"><input type="checkbox" class="tick" data-id="${p.id}"${d ? ' checked' : ''} aria-label="${esc(p.title)}: solved by me"><span class="cell"><svg class="stamp" aria-hidden="true"><use href="#i-check"/></svg></span></label>
    ${pid ? `<span class="berth pt" role="img" aria-label="${pName} ${t ? 'solved this' : "hasn't solved this yet"}" title="${pName} ${t ? 'solved this' : "hasn't solved this yet"}"><span class="cell"><b>${esc(initialOf(pid))}</b></span></span>` : ''}
    <a class="pname" href="${esc(problemUrl(p))}" target="_blank" rel="noopener">${esc(p.title)}<svg class="out" aria-hidden="true"><use href="#i-out"/></svg><span class="sr"> (opens in a new tab)</span></a>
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
  const filtering = !!(f.q || f.diff || f.status);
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
        <span class="code">${String(g.idx + 1).padStart(2, '0')}</span>
        <span class="cname">${esc(g.name)}</span>
        <span class="tally"><span class="t-me" data-me>0</span>${pid ? '<span class="t-pt" data-pt>0</span>' : ''}<span class="t-of">/ ${g.items.length}</span>${filtering ? `<span class="t-match">${count} shown</span>` : ''}</span>
      </button></h2>
      <div class="extent" aria-hidden="true"><span class="trk"><i class="x-me"></i></span>${pid ? '<span class="trk"><i class="x-pt"></i></span>' : ''}</div>
      <div class="coach-body" id="cb-${g.idx}" role="group" aria-label="${esc(g.name)}"${open ? '' : ' hidden'}>${open ? bodyHTML(g, f, mine, theirs, pid) : ''}</div>
    </section>`;
  }
  list.innerHTML = html || `<div class="empty"><p class="empty-t">No problems match.</p><p>Try a different search, or clear the filters to see the whole sheet.</p><button type="button" class="btn" data-clear>Clear filters</button></div>`;
  $('result-count').textContent = filtering ? `${shown} ${shown === 1 ? 'problem matches' : 'problems match'}` : '';
  syncToggleAll();
  refreshCounts();
  observeFresh();
  if (entrance || firstPaint) staggerIn(list.children, { step: 24, max: 10 });
  firstPaint = false;
}

function render({ entrance = false } = {}) {
  if (!state.me || !state.data) return;
  renderTabs();
  renderManifest();
  renderList({ entrance });
  refreshSeats();
}

// ---------- in-place updates (no re-render, so focus and scroll stay put) ----------
function refreshProblem(id, stamp = false) {
  const mine = doneSet(state.me.id).has(id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid).has(id) : false;
  const fresh = theirs && state.fresh.has(id);
  for (const line of $('list').querySelectorAll(`.line[data-id="${CSS.escape(id)}"]`)) {
    const wasTheirs = line.classList.contains('theirs');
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
    }
    if (stamp && mine && !reduced()) {
      line.querySelector('.berth.me .cell').animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(0.86)', offset: 0.35 }, { transform: 'scale(1)' }],
        { duration: 320, easing: OUT },
      );
    }
    if (theirs && !wasTheirs && fresh) observeFresh();
  }
  const seat = $('manifest').querySelector(`.seat[data-id="${CSS.escape(id)}"]`);
  if (seat) {
    seat.classList.toggle('m', mine);
    seat.classList.toggle('p', theirs);
    seat.classList.toggle('fresh', fresh);
  }
}

function refreshSeats() {
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  for (const seat of $('manifest').querySelectorAll('.seat')) {
    const id = seat.dataset.id;
    seat.classList.toggle('m', mine.has(id));
    seat.classList.toggle('p', theirs.has(id));
    seat.classList.toggle('fresh', theirs.has(id) && state.fresh.has(id));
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
  refreshSeats();
  refreshCounts();
}

function refreshCounts() {
  const sheet = currentSheet();
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  const total = sheet.items.length;

  for (const el of $('manifest').querySelectorAll('.pax[data-uid]')) {
    const uid = el.dataset.uid;
    if (!uid) continue;
    const set = uid === state.me.id ? mine : theirs;
    const items = sheet.items.filter((p) => set.has(p.id));
    const by = (d) => items.filter((p) => p.diff === d).length;
    el.querySelector('[data-n]').textContent = items.length;
    el.querySelector('[data-pct]').textContent = `${pct(items.length, total)}%`;
    el.querySelector('[data-split]').innerHTML = `<span class="d Easy">Easy ${by('Easy')}</span><span class="d Medium">Medium ${by('Medium')}</span><span class="d Hard">Hard ${by('Hard')}</span>`;
  }

  for (const sec of $('list').querySelectorAll('.coach')) {
    const g = sheet.groups[+sec.dataset.sec];
    const nMe = g.items.filter((p) => mine.has(p.id)).length;
    const nPt = g.items.filter((p) => theirs.has(p.id)).length;
    sec.querySelector('[data-me]').textContent = nMe;
    const ptEl = sec.querySelector('[data-pt]');
    if (ptEl) ptEl.textContent = nPt;
    sec.querySelector('.x-me').style.transform = `scaleX(${nMe / g.items.length})`;
    const xp = sec.querySelector('.x-pt');
    if (xp) xp.style.transform = `scaleX(${nPt / g.items.length})`;
    sec.querySelector('.coach-toggle').setAttribute('aria-label',
      `${g.name}: you ${nMe}${pid ? `, ${nameOf(pid)} ${nPt}` : ''}, of ${g.items.length}`);
  }
  for (const a of $('manifest').querySelectorAll('.sm-coach')) {
    const g = sheet.groups[+a.dataset.sec];
    const nMe = g.items.filter((p) => mine.has(p.id)).length;
    const nPt = g.items.filter((p) => theirs.has(p.id)).length;
    a.setAttribute('aria-label', `${g.name}: you ${nMe}${pid ? `, ${nameOf(pid)} ${nPt}` : ''}, of ${g.items.length}`);
  }
}

// Partner ticks that arrived live stay marked until you've looked at them.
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
  $('manifest').querySelector(`.seat[data-id="${CSS.escape(id)}"]`)?.classList.remove('fresh');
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
    if (animate) staggerIn(body.children, { y: -4, step: 16, max: 14, duration: 260 });
  } else if (animate && !reduced()) {
    const out = body.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: 130, easing: EXIT, fill: 'forwards' });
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
  state.sheet = key;
  localStorage.setItem('sheet', key);
  for (const t of $('tabs').querySelectorAll('[role="tab"]')) {
    const on = t.dataset.sheet === key;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
  }
  placeInk();
  renderManifest();
  refreshSeats();
  renderList({ entrance: true });
  staggerIn([$('manifest')], { y: 4, duration: 260 });
}

$('list').addEventListener('change', (e) => {
  if (e.target.matches('.tick')) toggle(e.target.dataset.id, e.target.checked);
});
$('list').addEventListener('click', (e) => {
  const t = e.target.closest('.coach-toggle');
  if (t) {
    const sec = t.closest('.coach');
    setOpen(sec, t.getAttribute('aria-expanded') !== 'true');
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

$('manifest').addEventListener('click', (e) => {
  const lc = e.target.closest('[data-lc]');
  if (lc) return lcAction(lc.dataset.lc);
  const a = e.target.closest('.sm-coach');
  if (!a) return;
  e.preventDefault();
  let sec = $(`coach-${a.dataset.sec}`);
  if (!sec) { clearFilters(); sec = $(`coach-${a.dataset.sec}`); }
  if (!sec) return;
  setOpen(sec, true, { animate: false });
  sec.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  sec.querySelector('.coach-toggle').focus({ preventScroll: true });
  if (!reduced()) sec.querySelector('.coach-h').animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 600, delay: 250, easing: OUT });
});

function clearFilters() {
  $('search').value = '';
  $('f-diff').value = '';
  $('f-status').value = '';
  renderList();
}

let typing;
$('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(renderList, 90); });
$('search').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('search').value) { e.preventDefault(); $('search').value = ''; renderList(); }
});
for (const id of ['f-diff', 'f-status']) $(id).addEventListener('change', () => renderList());
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || $('app').classList.contains('hidden')) return;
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

// catch up on anything missed while the tab was in the background
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !state.me || $('app').classList.contains('hidden')) return;
  const before = [...state.profiles.keys()].join();
  try {
    await Promise.all([loadProfiles(), loadProgress()]);
  } catch { return; }
  [...state.profiles.keys()].join() === before ? refreshAll() : render();
  lcSync();
});

// ---------- boot ----------
const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };
let dataReady = null;
function loadData() {
  dataReady ||= fetch('data/problems.json')
    .then((r) => { if (!r.ok) throw new Error(`problem list returned ${r.status}`); return r.json(); })
    .then((d) => {
      // expand compact rows: [id, title, diff, tier, sectionIndex, sub, tufSlug?]
      for (const s of d.sheets) {
        s.items = s.rows.map(([id, title, diff, tier, sec, sub, tuf]) => ({
          id, title, diff: DIFF[diff] || null, tier: TIER[tier] || null, section: s.sections[sec], sec, sub: sub || null, tuf: tuf || null,
        }));
        s.groups = s.sections.map((name, idx) => ({ name, idx, items: s.items.filter((p) => p.sec === idx) })).filter((g) => g.items.length);
        for (const p of s.items) if (!state.byId.has(p.id)) state.byId.set(p.id, p);
      }
      state.data = d;
    })
    .catch((err) => { dataReady = null; throw err; });
  return dataReady;
}

async function boot() {
  show('boot');
  try {
    await loadData();
    await loadProfiles();
    if (!state.profiles.has(state.me.id)) {
      const u = fromEmail(state.me.email);
      const metaName = state.me.user_metadata?.display_name?.trim() || (u && u[0].toUpperCase() + u.slice(1));
      if (!metaName) { show('name'); $('name-input').focus(); return; }
      const { error } = await sb.from('profiles').upsert({ id: state.me.id, display_name: metaName.slice(0, 30) });
      if (error) toast(error.message);
      await loadProfiles();
    }
    await Promise.all([loadProgress(), loadLinks()]);
  } catch (err) {
    const why = err?.message ? `${err.message[0].toUpperCase()}${err.message.slice(1).replace(/\.$/, '')}. ` : '';
    $('fail-msg').textContent = `${why}Check your connection, then try again.`;
    show('fail');
    return;
  }
  firstPaint = true;
  show('app');
  render({ entrance: true });
  staggerIn([$('manifest'), document.querySelector('.filters')], { y: 6, step: 60, duration: 380 });
  subscribe();
  lcSync();
}

let booted; // undefined until the first auth event, so a signed-out start still shows the login form
sb.auth.onAuthStateChange((_event, session) => {
  const uid = session?.user?.id || null;
  if (uid === booted) return;
  booted = uid;
  if (!session) {
    state.me = null;
    state.fresh.clear();
    if (state.channel) { sb.removeChannel(state.channel); state.channel = null; }
    setAuthMode(false);
    $('auth-form').reset();
    setBusy($('auth-submit'), false, 'Sign in');
    show('auth');
    return;
  }
  state.me = session.user;
  // run outside the auth callback (supabase-js recommends not awaiting inside it)
  setTimeout(boot, 0);
});

// Installable app: the service worker caches the site so it opens from the home screen, even offline.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// ---------- LeetCode auto-tick ----------
// The "leetcode" Edge Function reads each linked account's last 20 accepted submissions and ticks
// sheet problems solved after the link was made. It runs every 15 min (pg_cron) and when the app opens.
const LC_FN = `${SUPABASE_URL}/functions/v1/leetcode`;

function ago(iso) {
  if (!iso) return 'not checked yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function lcHTML(uid) {
  const link = state.lc.get(uid);
  if (uid !== state.me.id) {
    return link ? `<span class="pax-lc">LeetCode <b>${esc(link.username)}</b></span>` : '';
  }
  if (state.lcEdit) {
    return `<form class="pax-lc lc-form" id="lc-form" novalidate>
      <label class="sr" for="lc-input">LeetCode username</label>
      <input id="lc-input" name="username" placeholder="LeetCode username" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" value="${esc(link?.username || '')}">
      <button class="btn primary" type="submit">${link ? 'Save' : 'Connect'}</button>
      <button class="btn quiet" type="button" data-lc="cancel">Cancel</button>
      ${link ? '<button class="btn quiet" type="button" data-lc="unlink">Disconnect</button>' : ''}
      <p class="lc-msg" id="lc-msg" role="alert"></p>
      <p class="lc-help">New accepted solutions on LeetCode tick here automatically (within 15 minutes, or when you open the app). Unticking stays manual.</p>
    </form>`;
  }
  if (!link) return '<span class="pax-lc"><button class="link" type="button" data-lc="edit">Connect LeetCode</button><span class="lc-note">to tick problems automatically</span></span>';
  return `<span class="pax-lc">LeetCode <b>${esc(link.username)}</b><span class="lc-note" title="Last checked">${ago(link.checked_at)}</span><button class="link" type="button" data-lc="sync" aria-label="Sync with LeetCode now">Sync</button><button class="link" type="button" data-lc="edit">Change</button></span>`;
}

function redrawManifest(focus) {
  renderManifest();
  refreshCounts();
  refreshSeats();
  if (focus) $('manifest').querySelector(focus)?.focus();
}

async function lcCall(action, extra = {}) {
  const { data } = await sb.auth.getSession();
  const res = await fetch(LC_FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token || SUPABASE_KEY}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

const titles = (ids) => ids.length === 1 ? (state.byId.get(ids[0])?.title || ids[0]) : `${ids.length} problems`;

let lcBusy = false;
async function lcSync(manual = false) {
  if (lcBusy || !state.me || !state.lc.size) return;
  lcBusy = true;
  try {
    const { results = [] } = await lcCall('sync');
    const mine = results.find((r) => r.user_id === state.me.id);
    for (const r of results) if (!r.skipped && !r.error && state.lc.has(r.user_id)) state.lc.get(r.user_id).checked_at = new Date().toISOString();
    if (mine?.added?.length) toast(`From LeetCode: ticked ${titles(mine.added)}`);
    else if (manual) toast(mine?.error ? `LeetCode sync failed: ${mine.error}` : mine?.skipped ? 'Checked less than a minute ago. Try again shortly.' : 'Up to date: no new sheet problems solved on LeetCode.');
  } catch (err) {
    if (manual) toast(`LeetCode sync failed: ${err.message}`);
  } finally {
    lcBusy = false;
    if (!state.lcEdit) redrawManifest(manual ? '[data-lc="sync"]' : null);
  }
}

function lcAction(what) {
  if (what === 'edit') { state.lcEdit = true; redrawManifest('#lc-input'); return; }
  if (what === 'cancel') { state.lcEdit = false; redrawManifest('[data-lc="edit"]'); return; }
  if (what === 'sync') { toast('Checking LeetCode…', 1500); lcSync(true); return; }
  if (what === 'unlink') {
    lcCall('unlink')
      .then(() => { state.lc.delete(state.me.id); state.lcEdit = false; redrawManifest('[data-lc="edit"]'); toast('LeetCode disconnected.'); })
      .catch((err) => { $('lc-msg').textContent = err.message; });
  }
}

$('manifest').addEventListener('submit', async (e) => {
  if (e.target.id !== 'lc-form') return;
  e.preventDefault();
  const input = $('lc-input');
  const username = input.value.trim();
  const msg = $('lc-msg');
  if (!username) { msg.textContent = 'Enter your LeetCode username.'; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
  const btn = e.target.querySelector('button[type="submit"]');
  setBusy(btn, true, 'Checking…');
  try {
    const r = await lcCall('link', { username });
    state.lc.set(state.me.id, { username: r.username, checked_at: new Date().toISOString() });
    state.lcEdit = false;
    redrawManifest('[data-lc="sync"]');
    toast(r.added?.length ? `Connected ${r.username}. Ticked ${titles(r.added)} from your recent solves.` : `Connected ${r.username}. New solves will tick here automatically.`, 4200);
  } catch (err) {
    setBusy(btn, false, state.lc.has(state.me.id) ? 'Save' : 'Connect');
    msg.textContent = err.message;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
});
