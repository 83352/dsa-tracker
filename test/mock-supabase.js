// In-memory stand-in for supabase-js, used only by dev.html (built by test/make-dev.mjs).
// Lets the UI be exercised without real accounts. window.__partner(id, done, who) simulates a friend ticking live.
// URL flags (dev.html?auth&slow ...):
//   auth    start signed out (any username/password signs in; password "wrong" fails)
//   solo    no friends or requests yet
//   many    50 friends (the limit) and 12 requests; friends=N = exactly N friends with everyday names (two share one)
//   slow    data loads take 1.5 s (loading state)
//   offline nothing loads or saves (window.__offline = true does it later); nomarks = the notes table isn't there yet
//   fail    loading progress fails (error state); window.__failNext = true: the next write is refused
//   rich    lots of progress for me and one friend (realistic screenshots); full = both finished A2Z
// Add friend: "nobody" is unknown, "full" has 50 friends. Email code: 123456. Password for deleting: "right".
const flags = new URLSearchParams(location.search);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const delay = () => (flags.has('slow') ? wait(1500) : Promise.resolve());

const ME = 'u-me', PARTNER = 'u-partner';
// The install and username prompts stay away unless the test asks for them (?nudge).
if (!flags.has('nudge')) localStorage.setItem('nudges', JSON.stringify({ install: { n: 9 }, [`names:${ME}`]: { n: 9 } }));
const db = {
  profiles: [
    { id: ME, username: 'teja', display_name: 'Teja', discoverable: false }, { id: PARTNER, username: 'partner', display_name: 'Partner' },
    { id: 'u-asha', username: 'asha_k', display_name: 'Asha', discoverable: true }, { id: 'u-ravi', username: 'ravi', display_name: 'Ravi', discoverable: true },
    { id: 'u-long', username: 'a_very_long_username', display_name: 'Venkata Satyanarayana Murthy K', discoverable: true }, { id: 'u-bad', username: 'spammer', display_name: 'Spammer' },
    ...Array.from({ length: 60 }, (_, i) => ({ id: `u-${i}`, username: `solver_${i}`, display_name: `Solver ${i}`, discoverable: i < 45 })),
  ],
  // [person, kind]
  people: flags.has('solo') ? [] : flags.has('many')
    ? [[PARTNER, 'friend'], ...Array.from({ length: 49 }, (_, i) => [`u-${i}`, 'friend']), ...Array.from({ length: 12 }, (_, i) => [`u-${i + 48}`, 'received']).slice(1)]
    : [[PARTNER, 'friend'], ['u-asha', 'friend'], ['u-ravi', 'received'], ['u-long', 'sent'], ['u-bad', 'blocked']],
  recovery_emails: [],
  progress: [
    { user_id: ME, problem_id: 'two-sum' }, { user_id: ME, problem_id: 'valid-anagram' },
    { user_id: PARTNER, problem_id: 'two-sum' }, { user_id: PARTNER, problem_id: 'contains-duplicate' },
    { user_id: PARTNER, problem_id: 'reverse-integer' },
  ].map((r, i) => ({ ...r, done_at: new Date(Date.now() - (i + 1) * 3600e3 * (i < 2 ? 1 : 30)).toISOString() })),
  leetcode_links: [{ user_id: PARTNER, username: 'partner_lc', checked_at: new Date(Date.now() - 6 * 60000).toISOString() }],
  gfg_links: [],
  problem_marks: [],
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
if (flags.has('rich')) {
  // a believable last few weeks on the Progress page
  const more = ['majority-element', 'maximum-subarray', 'next-permutation', 'rotate-array', 'move-zeroes', '3sum', 'binary-search', 'sort-colors', 'valid-anagram', 'missing-number', 'single-number', 'pascals-triangle', 'jump-game', 'merge-intervals'];
  more.forEach((id, i) => { if (i % 4 !== 3) db.progress.push({ user_id: ME, problem_id: id, done_at: new Date(Date.now() - (i * 5 + 9) * 86400e3).toISOString() }); if (i % 3 !== 1) db.progress.push({ user_id: PARTNER, problem_id: id, done_at: new Date(Date.now() - (i * 6 + 3) * 86400e3).toISOString() }); });
  const on = (n) => new Date(Date.now() + n * 86400e3).toLocaleDateString('en-CA');
  db.problem_marks = [{ user_id: ME, problem_id: 'next-permutation', note: 'From the right, find the first dip. Swap it with the next bigger number, then reverse the tail.', revisit_on: on(0), stage: 1 }, { user_id: ME, problem_id: 'two-sum', note: '', revisit_on: on(0), stage: 0 }, { user_id: ME, problem_id: '3sum', note: 'Sort, fix one, two pointers. Skip repeats.', revisit_on: on(4), stage: 0 }];
}
if (flags.has('friends')) {
  const names = 'Partner,Asha Rao,Ravi Teja,Sneha Reddy,Venkata Satyanarayana Murthy K,Arjun Nair,Priya Sharma,Kiran Kumar,Divya,Rahul Verma,Meghana,Sai Charan,Ananya Iyer,Vikram Singh,Harsha,Pooja Patel,Nikhil,Lakshmi Prasanna,Aditya Joshi,Kavya,Rohit Das,Ishita Bose,Manoj,Swathi,Ravi Teja,Tarun,Neha Gupta,Abhinav,Keerthi,Siddharth Menon,Anjali,Varun,Bhavana,Naveen,Shreya Kulkarni,Pranav,Ritika,Gautham,Madhuri,Yash Agarwal,Deepika,Suresh,Tanvi Shah,Akhil,Nandini,Karthik,Sahithi,Mohit Jain,Chaitanya,Zoya Khan'.split(',').slice(0, +flags.get('friends'));
  db.people = names.map((n, i) => [i ? `f-${i}` : PARTNER, 'friend']);
  names.forEach((n, i) => { if (!i) return; db.profiles.push({ id: `f-${i}`, username: `${n.toLowerCase().replace(/[^a-z]+/g, '_').slice(0, 15)}${i % 3 ? '' : i}`, display_name: n, discoverable: true });
    // most people are quiet on a given day
    for (let k = 0; k < (i * 37) % 11 + 2; k++) db.progress.push({ user_id: `f-${i}`, problem_id: `tuf-pattern-${k + 1}`, done_at: new Date(Date.now() - (i % 6 === 1 && k < 1 + i % 3 ? 60e3 * (k + 1) : (k + 2) * 86400e3)).toISOString() }); });
}
if (flags.has('friends') && flags.has('rich')) {
  // the first few friends are well into the sheet, each at their own pace (for comparing several)
  const rows = (await (await fetch('data/problems.json')).json()).sheets.find((x) => x.key === 'a2z').rows.map((r) => r[0]);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [i, pace] of [[1, .8], [2, .6], [3, .45], [4, .3], [5, .2], [6, .5]]) rows.forEach((id, k) => {
    if (rnd() < (k < 14 ? 1 : k < 60 ? pace : k < 100 ? pace * .5 : pace * .08) && !db.progress.some((r) => r.user_id === `f-${i}` && r.problem_id === id)) db.progress.push({ user_id: `f-${i}`, problem_id: id, done_at: new Date(Date.now() - (3 + (k % 50)) * 86400e3).toISOString() });
  });
}
if (flags.has('full')) {
  const sheet = (await (await fetch('data/problems.json')).json()).sheets.find((s) => s.key === 'a2z');
  db.progress = [ME, PARTNER].flatMap((u) => sheet.rows.map((r, i) => ({ user_id: u, problem_id: r[0], done_at: new Date(Date.now() - (i + 30) * 3600e3).toISOString() })));
}
// Live channels: "progress:<user id>", like the database trigger sends.
let channels = [];
window.__channels = () => channels.map((c) => c.topic);
const emit = (_t, type, row) => channels.filter((c) => c.topic === `progress:${row.user_id}`)
  .forEach((c) => c.cb({ payload: { [type === 'DELETE' ? 'del' : 'add']: [{ id: row.problem_id, at: row.done_at }] } }));

const failed = () => { if (!window.__failNext) return null; window.__failNext = false; return { data: null, error: { code: '23514', message: 'simulated failure' } }; };
function query(table) {
  let rows = (r) => true, one = false, op = null, arg = null;
  const and = (f) => { const g = rows; rows = (r) => g(r) && f(r); return q; };
  const run = async () => {
    if (op) {
      await wait(120);
      if (window.__offline) return { error: { message: 'TypeError: Failed to fetch', code: '' } };
      window.__writes = (window.__writes || 0) + 1;
      const f = failed(); if (f) return f;
      if (op === 'update') { if (/admin/i.test(arg.display_name || '')) return { error: { message: "That name isn't allowed." } }; db[table].filter(rows).forEach((r) => Object.assign(r, arg)); }
      if (op === 'delete') db[table] = db[table].filter((r) => !rows(r));
      if (op === 'upsert') {
        for (const a of [arg].flat()) {
          const old = db[table].find((r) => r.user_id === a.user_id && r.problem_id === a.problem_id);
          if (old && table === 'problem_marks') Object.assign(old, a);
          if (!old) db[table].push(table === 'progress' ? { ...a, done_at: new Date().toISOString() } : { ...a });
        }
      }
      return { error: null };
    }
    await delay();
    if (window.__offline || flags.has('offline')) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    if (flags.has('nomarks') && table === 'problem_marks') return { data: null, error: { code: 'PGRST205', message: 'no such table' } };
    if (flags.has('fail') && table === 'progress') return { data: null, error: { message: 'simulated network error' } };
    const out = db[table].filter(rows).slice(0, 1000).map((r) => ({ ...r }));
    return { data: one ? out[0] || null : out, error: null };
  };
  const q = {
    select: () => q, eq: (k, v) => and((r) => r[k] === v), in: (k, v) => and((r) => v.includes(r[k])),
    match: (m) => and((r) => Object.entries(m).every(([k, v]) => r[k] === v)),
    maybeSingle() { one = true; return q; },
    update(v) { op = 'update'; arg = v; return q; }, delete() { op = 'delete'; return q; }, upsert(v) { op = 'upsert'; arg = v; return q; },
    then: (ok, bad) => run().then(ok, bad),
  };
  return q;
}

const solved = (id) => db.progress.filter((r) => r.user_id === id).length || (id.length * 7 + id.charCodeAt(id.length - 1)) % 300;
const kindOf = (id) => db.people.find(([p]) => p === id)?.[1];
const setKind = (id, kind) => { db.people = db.people.filter(([p]) => p !== id); if (kind) db.people.push([id, kind]); };
const profile = (id) => db.profiles.find((p) => p.id === id);
const RPC = {
  my_people: ({ p_since }) => db.people.map(([id, kind]) => ({ id, username: profile(id).username, display_name: profile(id).display_name, kind,
    solved: kind === 'friend' ? solved(id) : null, today: kind === 'friend' ? db.progress.filter((r) => r.user_id === id && r.done_at >= p_since).length : null })),
  add_friend: ({ p_username: u }) => {
    const p = db.profiles.find((x) => x.username === u);
    if (u === 'full') return 'their_full';
    if (!p || kindOf(p.id) === 'blocked') return 'unknown';
    if (p.id === ME) return 'self';
    if (kindOf(p.id) === 'received') { setKind(p.id, 'friend'); return 'accepted'; }
    if (kindOf(p.id)) return 'already';
    if (db.people.filter(([, k]) => k === 'friend').length >= 50) return 'full';
    setKind(p.id, 'sent'); return 'sent';
  },
  accept_friend: ({ p_user }) => { if (db.people.filter(([, k]) => k === 'friend').length >= 50) return 'full'; setKind(p_user, 'friend'); return 'accepted'; },
  remove_friend: ({ p_user }) => { setKind(p_user); return null; },
  block_user: ({ p_user }) => { setKind(p_user, 'blocked'); return null; },
  unblock_user: ({ p_user }) => { setKind(p_user); return null; },
  report_user: () => 'ok',
  discover: ({ p_search: q, p_page }) => db.profiles.filter((p) => p.discoverable && p.id !== ME && kindOf(p.id) !== 'blocked' && (p.username + p.display_name.toLowerCase()).includes(q.toLowerCase()))
    .slice(p_page * 20, p_page * 20 + 21).map((p) => ({ id: p.id, username: p.username, display_name: p.display_name, solved: solved(p.id), kind: kindOf(p.id) || 'none' })),
};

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
  if (String(url).includes('/functions/v1/recover')) {
    await wait(400);
    const { action, email, code } = JSON.parse(opts.body);
    const json = (status, body) => new Response(JSON.stringify(body), { status });
    if (action === 'set' && email.startsWith('nomail')) return json(502, { error: "Couldn't send the email. Check the address and try again." });
    if (action === 'set') { db.recovery_emails = [{ user_id: ME, email: null, pending_email: email }]; return json(200, { ok: true }); }
    if (action === 'verify') {
      if (code !== '123456') return json(400, { error: 'Wrong code.' });
      const r = db.recovery_emails[0]; r.email = r.pending_email; r.pending_email = null; return json(200, { ok: true, email: r.email });
    }
    if (action === 'remove') db.recovery_emails = [];
    return json(200, { ok: true });
  }
  if (String(url).includes('/functions/v1/account')) {
    await wait(400);
    return JSON.parse(opts.body).password === 'right' ? new Response('{"ok":true}') : new Response('{"error":"Wrong password."}', { status: 403 });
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
    const synced = (from, rows) => rows.filter((l) => l.user_id === ME).map((l) => ({ user_id: l.user_id, site: from, skipped: false, added: l.user_id === ME ? tick(demo[from][1]) : [] }));
    return json(200, { ok: true, results: [...synced('leetcode', db.leetcode_links), ...synced('gfg', db.gfg_links)] });
  }
  return realFetch(url, opts);
};

let authCb = null;
const session = () => ({ access_token: 'dev-token', user: { id: ME, user_metadata: {} } });
let signedIn = !flags.has('auth') && !sessionStorage.mockSignedOut; // signing out starts the page again: this tab stays signed out
const signIn = () => { signedIn = true; sessionStorage.removeItem('mockSignedOut'); setTimeout(() => authCb?.('SIGNED_IN', session()), 0); };
export function createClient() {
  return {
    auth: {
      onAuthStateChange(cb) {
        authCb = cb;
        setTimeout(() => cb('INITIAL_SESSION', signedIn ? session() : null), 0);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signOut() { signedIn = false; sessionStorage.mockSignedOut = 1; setTimeout(() => authCb?.('SIGNED_OUT', null), 0); return { error: null }; },
      async signInWithPassword({ password }) {
        await wait(500);
        if (password === 'wrong') return { error: { status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' } };
        signIn();
        return { error: null };
      },
      async updateUser() { await wait(300); return failed() || { error: null }; },
      async verifyOtp({ token_hash }) {
        await wait(300);
        if (token_hash === 'old') return { error: { status: 403, code: 'otp_expired', message: 'expired' } };
        signIn();
        return { data: { user: session().user }, error: null };
      },
      async getSession() { return { data: { session: signedIn ? session() : null } }; },
    },
    from: query,
    async rpc(name, args) { await wait(150); if (window.__offline || flags.has('offline')) return { data: null, error: { message: 'TypeError: Failed to fetch' } }; return failed() || { data: RPC[name](args), error: null }; },
    realtime: { async setAuth() {} },
    channel(topic) { const ch = { topic, on(_t, _f, cb) { ch.cb = cb; return ch; }, subscribe(cb) { channels.push(ch); ch.state = 'joined'; setTimeout(() => cb?.('SUBSCRIBED'), 0); return ch; } }; return ch; },
    removeChannel(ch) { ch.state = 'closed'; channels = channels.filter((c) => c !== ch); },
  };
}

window.__db = db;
window.__partner = (problem_id, done = true, who = PARTNER) => {
  const row = { user_id: who, problem_id, done_at: new Date().toISOString() };
  if (done) { db.progress.push(row); emit('progress', 'INSERT', row); }
  else { db.progress = db.progress.filter((r) => !(r.user_id === who && r.problem_id === problem_id)); emit('progress', 'DELETE', row); }
};
