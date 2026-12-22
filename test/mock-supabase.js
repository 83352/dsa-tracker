// In-memory stand-in for supabase-js, used only by dev.html (built by test/make-dev.mjs).
// Lets the UI be exercised without real accounts. window.__partner(id, done) simulates the partner ticking live.
// URL flags (dev.html?auth&slow ...):
//   auth    start signed out (any username/password signs in; password "wrong" fails)
//   noname  no profile for "me" yet, so the name screen shows
//   solo    no partner profile (partner has not signed up)
//   slow    data loads take 1.5 s (loading state)
//   fail    loading progress fails (error state); window.__failNext = true fails the next tick
//   rich    lots of progress for both (realistic screenshots)
const flags = new URLSearchParams(location.search);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const delay = () => (flags.has('slow') ? wait(1500) : Promise.resolve());

const ME = 'u-me', PARTNER = 'u-partner';
const db = {
  profiles: [{ id: ME, display_name: 'Teja' }, { id: PARTNER, display_name: 'Partner' }]
    .filter((p) => !(flags.has('noname') && p.id === ME) && !(flags.has('solo') && p.id === PARTNER)),
  progress: [
    { user_id: ME, problem_id: 'two-sum' }, { user_id: ME, problem_id: 'valid-anagram' },
    { user_id: PARTNER, problem_id: 'two-sum' }, { user_id: PARTNER, problem_id: 'contains-duplicate' },
    { user_id: PARTNER, problem_id: 'reverse-integer' },
  ].map((r, i) => ({ ...r, done_at: new Date(Date.now() - (i + 1) * 3600e3 * (i < 2 ? 1 : 30)).toISOString() })),
  leetcode_links: flags.has('solo') ? [] : [{ user_id: PARTNER, username: 'partner_lc', checked_at: new Date(Date.now() - 6 * 60000).toISOString() }],
  gfg_links: [],
};
if (flags.has('rich')) {
  // both finished the patterns; Teja is further into the sheet; a few solves today
  const day = 86400e3;
  for (let i = 1; i <= 22; i++) for (const u of [ME, PARTNER]) db.progress.push({ user_id: u, problem_id: `tuf-pattern-${i}`, done_at: new Date(Date.now() - (30 - i) * day).toISOString() });
  ['tuf-count-all-digits-of-a-number', 'tuf-count-number-of-odd-digits-in-a-number', 'reverse-integer', 'palindrome-number', 'tuf-return-the-largest-digit-in-a-number', 'tuf-factorial-of-a-given-number-i', 'armstrong-number']
    .forEach((id, i) => db.progress.push({ user_id: ME, problem_id: id, done_at: new Date(Date.now() - (i < 3 ? i * 1800e3 + 600e3 : (8 - i) * day)).toISOString() }));
  ['tuf-count-all-digits-of-a-number', 'tuf-count-number-of-odd-digits-in-a-number']
    .forEach((id, i) => db.progress.push({ user_id: PARTNER, problem_id: id, done_at: new Date(Date.now() - (i ? 2 : 5) * 3600e3).toISOString() }));
}
const listeners = [];
const emit = (table, eventType, row) =>
  listeners.filter((l) => l.table === table).forEach((l) => l.cb({ eventType, new: eventType === 'DELETE' ? {} : row, old: eventType === 'DELETE' ? row : {} }));

function query(table) {
  const result = async () => {
    await delay();
    if (flags.has('fail') && table === 'progress') return { data: null, error: { message: 'simulated network error' } };
    return { data: [...db[table]], error: null };
  };
  return {
    select() { return { range: result, then: (ok, bad) => result().then(ok, bad) }; },
    async upsert(row) {
      await wait(120);
      if (window.__failNext) { window.__failNext = false; return { error: { message: 'simulated failure' } }; }
      const key = table === 'progress' ? (r) => r.user_id === row.user_id && r.problem_id === row.problem_id : (r) => r.id === row.id;
      if (table === 'progress') row = { ...row, done_at: new Date().toISOString() };
      if (!db[table].some(key)) db[table].push(row); else Object.assign(db[table].find(key), row);
      return { error: null };
    },
    delete() {
      return {
        async match(m) {
          await wait(120);
          if (window.__failNext) { window.__failNext = false; return { error: { message: 'simulated failure' } }; }
          db[table] = db[table].filter((r) => !Object.entries(m).every(([k, v]) => r[k] === v));
          return { error: null };
        },
      };
    },
  };
}

// The real sign-up posts to the "signup" Edge Function; never let dev.html reach it.
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opts) => {
  if (String(url).includes('/functions/v1/signup')) {
    await wait(400);
    const { username } = JSON.parse(opts.body);
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return new Response(JSON.stringify({ error: 'Username must be 3–20 characters: a–z, 0–9 or _.' }), { status: 400 });
    if (username === 'taken') return new Response(JSON.stringify({ error: 'That username is taken.' }), { status: 409 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }
  // Auto-tick function (LeetCode and GfG): "nobody" doesn't exist; linking or syncing ticks demo problems for me.
  if (String(url).includes('/functions/v1/leetcode')) {
    await wait(500);
    const { action, username, site = 'leetcode' } = JSON.parse(opts.body);
    const table = { leetcode: 'leetcode_links', gfg: 'gfg_links' }[site];
    const demo = { leetcode: ['contains-duplicate', 'group-anagrams'], gfg: ['tuf-linear-search', 'tuf-frog-jump'] };
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    const tick = (problem_id) => {
      if (db.progress.some((r) => r.user_id === ME && r.problem_id === problem_id)) return [];
      const row = { user_id: ME, problem_id, done_at: new Date().toISOString() }; db.progress.push(row); emit('progress', 'INSERT', row); return [problem_id];
    };
    if (action === 'link') {
      if (username === 'nobody') return json(404, { error: `No ${site === 'gfg' ? 'GeeksforGeeks' : 'LeetCode'} user called “nobody”.` });
      db[table] = db[table].filter((l) => l.user_id !== ME).concat({ user_id: ME, username, checked_at: new Date().toISOString() });
      return json(200, { ok: true, username, added: tick(demo[site][0]) });
    }
    if (action === 'unlink') { db[table] = db[table].filter((l) => l.user_id !== ME); return json(200, { ok: true }); }
    const synced = (from, rows) => rows.map((l) => ({ user_id: l.user_id, site: from, skipped: false, added: l.user_id === ME ? tick(demo[from][1]) : [] }));
    return json(200, { ok: true, results: [...synced('leetcode', db.leetcode_links), ...synced('gfg', db.gfg_links)] });
  }
  return realFetch(url, opts);
};

let authCb = null;
const session = () => ({ user: { id: ME, user_metadata: {} } });
export function createClient() {
  return {
    auth: {
      onAuthStateChange(cb) {
        authCb = cb;
        setTimeout(() => cb(flags.has('auth') ? 'INITIAL_SESSION' : 'SIGNED_IN', flags.has('auth') ? null : session()), 0);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signOut() { setTimeout(() => authCb?.('SIGNED_OUT', null), 0); return {}; },
      async signInWithPassword({ password }) {
        await wait(500);
        if (password === 'wrong') return { error: { message: 'Invalid login credentials' } };
        setTimeout(() => authCb?.('SIGNED_IN', session()), 0);
        return { error: null };
      },
      async signUp() { return {}; },
      async getSession() { return { data: { session: { access_token: 'dev-token' } } }; },
    },
    from: query,
    channel() {
      const ch = { on(_t, f, cb) { listeners.push({ table: f.table, cb }); return ch; }, subscribe() { return ch; } };
      return ch;
    },
    removeChannel() { listeners.length = 0; },
  };
}

window.__db = db;
window.__partner = (problem_id, done = true) => {
  const row = { user_id: PARTNER, problem_id, done_at: new Date().toISOString() };
  if (done) { db.progress.push(row); emit('progress', 'INSERT', row); }
  else { db.progress = db.progress.filter((r) => !(r.user_id === PARTNER && r.problem_id === problem_id)); emit('progress', 'DELETE', row); }
};
