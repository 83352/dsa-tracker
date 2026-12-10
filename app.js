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
  data: null,            // { sheets: [{ key, name, items: [...] }] }
  me: null,              // auth user
  profiles: new Map(),   // id -> display_name
  done: new Map(),       // user_id -> Set(problem_id)
  sheet: localStorage.getItem('sheet') || 'a2z',
  open: new Set(JSON.parse(localStorage.getItem('open') || '[]')),
  channel: null,
};

// ---------- helpers ----------
function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}
const show = (id) => ['auth', 'name', 'app'].forEach((x) => $(x).classList.toggle('hidden', x !== id));
const doneSet = (uid) => state.done.get(uid) || state.done.set(uid, new Set()).get(uid);
const others = () => [...state.profiles.keys()].filter((id) => id !== state.me.id);
const partnerId = () => others()[0] || null;
const nameOf = (id) => state.profiles.get(id) || 'Partner';
const currentSheet = () => state.data.sheets.find((s) => s.key === state.sheet) || state.data.sheets[0];

// ---------- auth ----------
// Two fixed accounts, created in the Supabase dashboard as <username>@dsa.tejam.tech.
const DOMAIN = 'dsa.tejam.tech';
const toEmail = (u) => (u.includes('@') ? u : `${u}@${DOMAIN}`);
const fromEmail = (e) => (e || '').split('@')[0];

let signUpMode = false;
$('auth-toggle').onclick = (e) => {
  e.preventDefault();
  signUpMode = !signUpMode;
  $('confirm-row').classList.toggle('hidden', !signUpMode);
  $('auth-pass2').required = signUpMode;
  $('auth-pass').autocomplete = signUpMode ? 'new-password' : 'current-password';
  $('auth-submit').textContent = signUpMode ? 'Create account' : 'Sign in';
  $('auth-toggle').textContent = signUpMode ? 'Have an account? Sign in' : 'New here? Create an account';
  $('auth-msg').textContent = '';
};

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
  const msg = $('auth-msg');
  if (signUpMode && password !== $('auth-pass2').value) return (msg.textContent = 'Passwords do not match.');
  msg.textContent = '…';
  if (signUpMode) {
    const err = await signUp(user, password).catch((x) => x.message);
    if (err) return (msg.textContent = err);
  }
  const { error } = await sb.auth.signInWithPassword({ email: toEmail(user), password });
  msg.textContent = error ? (error.message === 'Invalid login credentials' ? 'Wrong username or password.' : error.message) : '';
};

$('signout').onclick = () => sb.auth.signOut();

$('name-form').onsubmit = async (e) => {
  e.preventDefault();
  const display_name = $('name-input').value.trim();
  const { error } = await sb.from('profiles').upsert({ id: state.me.id, display_name });
  if (error) return toast(error.message);
  await enterApp();
};

// ---------- data ----------
async function loadProfiles() {
  const { data, error } = await sb.from('profiles').select('id, display_name');
  if (error) throw error;
  state.profiles = new Map(data.map((p) => [p.id, p.display_name]));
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
      if (p.eventType === 'DELETE') doneSet(row.user_id).delete(row.problem_id);
      else doneSet(row.user_id).add(row.problem_id);
      if (!state.profiles.has(row.user_id)) await loadProfiles().catch(() => {});
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadProfiles().then(render))
    .subscribe();
}

async function toggle(problemId, checked) {
  const mine = doneSet(state.me.id);
  checked ? mine.add(problemId) : mine.delete(problemId);
  render();
  const { error } = checked
    ? await sb.from('progress').upsert({ user_id: state.me.id, problem_id: problemId }, { ignoreDuplicates: true })
    : await sb.from('progress').delete().match({ user_id: state.me.id, problem_id: problemId });
  if (error) {
    checked ? mine.delete(problemId) : mine.add(problemId);
    render();
    toast('Could not save: ' + error.message);
  }
}

// ---------- render ----------
function renderTabs() {
  $('tabs').innerHTML = state.data.sheets
    .map((s) => `<button data-sheet="${s.key}" class="${s.key === state.sheet ? 'active' : ''}">${esc(s.name)}</button>`)
    .join('');
}

function renderScoreboard() {
  const sheet = currentSheet();
  const total = sheet.items.length;
  const people = [state.me.id, ...others()];
  $('scoreboard').innerHTML = people
    .map((uid) => {
      const set = doneSet(uid);
      const items = sheet.items.filter((p) => set.has(p.id));
      const n = items.length;
      const by = (d) => items.filter((p) => p.diff === d).length;
      const cls = uid === state.me.id ? 'me' : 'partner';
      const label = uid === state.me.id ? `${esc(nameOf(uid))} (you)` : esc(nameOf(uid));
      return `<div class="score ${cls}">
        <div class="who"><span>${label}</span><span class="num">${n} / ${total}</span></div>
        <div class="bar"><i style="width:${total ? (n / total) * 100 : 0}%"></i></div>
        <div class="sub"><span>${Math.round((n / total) * 100) || 0}%</span><span>Easy ${by('Easy')}</span><span>Medium ${by('Medium')}</span><span>Hard ${by('Hard')}</span></div>
      </div>`;
    })
    .join('') + (others().length ? '' : `<div class="score partner"><div class="who"><span class="muted">Waiting for your partner to sign up…</span></div></div>`);
}

function matches(p, q, diff, status) {
  if (q && !p.title.toLowerCase().includes(q) && !p.id.includes(q)) return false;
  if (diff && p.diff !== diff) return false;
  const me = doneSet(state.me.id).has(p.id);
  const pt = partnerId() ? doneSet(partnerId()).has(p.id) : false;
  if (status === 'todo' && me) return false;
  if (status === 'mine' && !me) return false;
  if (status === 'partner' && !(pt && !me)) return false;
  if (status === 'both' && !(pt && me)) return false;
  return true;
}

function renderList() {
  const sheet = currentSheet();
  const q = $('search').value.trim().toLowerCase();
  const diff = $('f-diff').value;
  const status = $('f-status').value;
  const filtering = q || diff || status;
  const mine = doneSet(state.me.id);
  const pid = partnerId();
  const theirs = pid ? doneSet(pid) : new Set();
  const pInitial = pid ? esc(nameOf(pid).trim()[0]?.toUpperCase() || 'P') : '';

  // group by section, keeping sheet order
  const groups = new Map();
  for (const p of sheet.items) {
    if (!groups.has(p.section)) groups.set(p.section, []);
    groups.get(p.section).push(p);
  }

  let html = '';
  for (const [section, items] of groups) {
    const shown = items.filter((p) => matches(p, q, diff, status));
    if (filtering && !shown.length) continue;
    const key = `${sheet.key}::${section}`;
    const isOpen = filtering || state.open.has(key);
    const nMe = items.filter((p) => mine.has(p.id)).length;
    const nPt = items.filter((p) => theirs.has(p.id)).length;

    let rows = '';
    let lastSub = null;
    for (const p of shown) {
      if (p.sub && p.sub !== lastSub) {
        rows += `<div class="sub-h">${esc(p.sub)}</div>`;
        lastSub = p.sub;
      }
      const d = mine.has(p.id);
      const t = theirs.has(p.id);
      rows += `<div class="row ${d ? 'done' : ''}">
        <input type="checkbox" class="check" data-id="${p.id}" ${d ? 'checked' : ''} aria-label="Mark ${esc(p.title)} done">
        <a class="name" href="${esc(problemUrl(p))}" target="_blank" rel="noopener" title="${esc(p.title)}">${esc(p.title)}</a>
        ${p.tuf ? '<span class="pill src" title="Opens on takeuforward.org">TUF</span>' : ''}
        ${p.tier ? `<span class="pill tier">${p.tier}</span>` : ''}
        ${p.diff ? `<span class="pill ${p.diff}">${p.diff}</span>` : ''}
        ${pid ? `<span class="who-done ${t ? '' : 'off'}" title="${t ? esc(nameOf(pid)) + ' solved this' : esc(nameOf(pid)) + ' has not solved this yet'}">${pInitial}</span>` : ''}
      </div>`;
    }

    html += `<details class="section" data-key="${esc(key)}" ${isOpen ? 'open' : ''}>
      <summary>
        <span class="title">${esc(section)}</span>
        <span class="counts"><span style="color:var(--me)">${nMe}</span>${pid ? `<span style="color:var(--partner)">${nPt}</span>` : ''}<span class="muted">/ ${items.length}</span></span>
        <span class="mini me"><span class="bar"><i style="width:${(nMe / items.length) * 100}%"></i></span></span>
      </summary>
      ${rows || '<div class="empty">Nothing here.</div>'}
    </details>`;
  }
  $('list').innerHTML = html || '<div class="empty">No problems match these filters.</div>';
}

function render() {
  if (!state.me || !state.data) return;
  renderTabs();
  renderScoreboard();
  renderList();
}

// ---------- events ----------
$('tabs').onclick = (e) => {
  const b = e.target.closest('button[data-sheet]');
  if (!b) return;
  state.sheet = b.dataset.sheet;
  localStorage.setItem('sheet', state.sheet);
  render();
};
$('list').addEventListener('change', (e) => {
  if (e.target.matches('.check')) toggle(e.target.dataset.id, e.target.checked);
});
$('list').addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d.matches?.('details.section') || $('search').value || $('f-diff').value || $('f-status').value) return;
  d.open ? state.open.add(d.dataset.key) : state.open.delete(d.dataset.key);
  localStorage.setItem('open', JSON.stringify([...state.open]));
}, true);
for (const id of ['search', 'f-diff', 'f-status']) $(id).addEventListener('input', renderList);
$('toggle-all').onclick = () => {
  const sheet = currentSheet();
  const keys = [...new Set(sheet.items.map((p) => `${sheet.key}::${p.section}`))];
  const allOpen = keys.every((k) => state.open.has(k));
  keys.forEach((k) => (allOpen ? state.open.delete(k) : state.open.add(k)));
  $('toggle-all').textContent = allOpen ? 'Expand all' : 'Collapse all';
  localStorage.setItem('open', JSON.stringify([...state.open]));
  renderList();
};
// catch up on anything missed while the tab was in the background
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && state.me) {
    await Promise.all([loadProfiles(), loadProgress()]).catch(() => {});
    render();
  }
});

// ---------- boot ----------
async function enterApp() {
  await loadProfiles();
  if (!state.profiles.has(state.me.id)) {
    const u = fromEmail(state.me.email);
    const metaName = state.me.user_metadata?.display_name?.trim() || (u && u[0].toUpperCase() + u.slice(1));
    if (metaName) {
      const { error } = await sb.from('profiles').upsert({ id: state.me.id, display_name: metaName.slice(0, 30) });
      if (error) toast(error.message);
      await loadProfiles();
    } else {
      show('name');
      return;
    }
  }
  await loadProgress();
  show('app');
  render();
  subscribe();
}

const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };
const dataReady = fetch('data/problems.json')
  .then((r) => r.json())
  .then((d) => {
    // expand compact rows: [id, title, diff, tier, sectionIndex, sub, tufSlug?]
    for (const s of d.sheets) {
      s.items = s.rows.map(([id, title, diff, tier, sec, sub, tuf]) => ({
        id, title, diff: DIFF[diff] || null, tier: TIER[tier] || null, section: s.sections[sec], sub: sub || null, tuf: tuf || null,
      }));
    }
    state.data = d;
  });

let booted; // undefined until the first auth event, so a signed-out start still shows the login form
sb.auth.onAuthStateChange((_event, session) => {
  const uid = session?.user?.id || null;
  if (uid === booted) return;
  booted = uid;
  if (!session) {
    state.me = null;
    if (state.channel) sb.removeChannel(state.channel);
    show('auth');
    return;
  }
  state.me = session.user;
  // run outside the auth callback (supabase-js recommends not awaiting inside it)
  setTimeout(() => dataReady.then(enterApp).catch((err) => toast('Load failed: ' + err.message, 6000)), 0);
});
