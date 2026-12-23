// Edge Function test: runs the real function code in Node with a fake Supabase client and fake outside sites.
// Usage: node test/functions.test.mjs   (needs esbuild; set ESBUILD_DIR to a folder that has it installed)
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
const req = createRequire(process.env.ESBUILD_DIR ? `${process.env.ESBUILD_DIR}/x.js` : import.meta.url);
const esbuild = req('esbuild');

let T, users, hits, mails, outside, links;
const env = { SUPABASE_URL: 'http://fake', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}' };
function reset() {
  for (const k of ['TURNSTILE_SECRET', 'RESEND_API_KEY']) delete env[k];
  users = [{ id: 'u1', email: 'teja@dsa.tejam.tech', pw: 'pw-teja-1' }];
  T = { app_config: [{ key: 'signup_cap', value: '5' }, { key: 'sync_secret', value: 'S3' }], profiles: [{ id: 'u1', username: 'teja', display_name: 'Teja' }], recovery_emails: [], progress: [], leetcode_links: [], gfg_links: [], error_log: [] };
  hits = {}; mails = []; outside = []; links = 0;
}
globalThis.__fakeClient = () => {
  const from = (t) => {
    let rows = T[t], op = 'select', arg, one = false, count = false, opts = {};
    const q = {
      select(_c, o) { count = !!o?.count; return q; }, eq(k, v) { rows = rows.filter((r) => r[k] === v); return q; },
      single() { one = true; return q; }, maybeSingle() { one = true; return q; },
      insert(r) { op = 'insert'; arg = r; return q; }, upsert(r, o = {}) { op = 'upsert'; arg = r; opts = o; return q; }, update(r) { op = 'update'; arg = r; return q; }, delete() { op = 'delete'; return q; },
      then(ok) {
        const pk = t === 'progress' ? (a, b) => a.user_id === b.user_id && a.problem_id === b.problem_id : (a, b) => a.user_id === b.user_id;
        let data = null, error = null;
        if (op === 'select') data = one ? (rows[0] ? { ...rows[0] } : null) : rows.map((r) => ({ ...r }));
        if (op === 'insert') { if (t === 'profiles' && arg.username.startsWith('admin')) error = { code: '23514' }; else T[t].push(...[].concat(arg)); }
        if (op === 'upsert') { data = []; for (const r of [].concat(arg)) { const had = T[t].find((x) => pk(x, r)); if (!had) { T[t].push({ ...r }); data.push(r); } else if (!opts.ignoreDuplicates) Object.assign(had, r); } }
        if (op === 'update') rows.forEach((r) => Object.assign(r, arg));
        if (op === 'delete') T[t] = T[t].filter((r) => !rows.includes(r));
        return Promise.resolve({ data, error, count: count ? rows.length : null }).then(ok);
      },
    };
    return q;
  };
  return {
    from,
    async rpc(name, a) {
      if (name === 'take_hit') { const k = `${a.p_kind}:${a.p_key}`; if ((hits[k] ?? 0) >= a.p_max) return { data: false }; hits[k] = (hits[k] ?? 0) + 1; return { data: true }; }
      if (name === 'sync_due') return { data: T[`${a.p_site}_links`].slice(0, a.p_limit) };
    },
    auth: {
      getUser: async (jwt) => ({ data: { user: users.find((u) => `jwt-${u.id}` === jwt) ?? null } }),
      signInWithPassword: async ({ email, password }) => (users.some((u) => u.email === email && u.pw === password) ? {} : { error: {} }),
      admin: {
        createUser: async (u) => { const user = { id: `u${users.length + 1}`, email: u.email, pw: u.password }; users.push(user); return { data: { user } }; },
        deleteUser: async (id) => { users = users.filter((u) => u.id !== id); return {}; },
        generateLink: async () => { links++; return { data: { properties: { hashed_token: 'TOKEN' } } }; },
      },
    },
  };
};
globalThis.fetch = async (url, o = {}) => {
  url = String(url); outside.push(url);
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
  if (url.includes('turnstile')) return json({ success: o.body.get('response') === 'good' });
  if (url.includes('resend')) { mails.push(JSON.parse(o.body)); return json({}); }
  if (url.includes('problems.json')) return json({ sheets: [{ rows: [['two-sum'], ['tuf-a', '', '', '', 0, '', 'a', ['GfG', 'https://www.geeksforgeeks.org/problems/a-slug/1', 'free']]] }] });
  if (url.includes('leetcode')) { const { variables } = JSON.parse(o.body); if (variables.u.startsWith('broken')) return json({}, 429); return json({ data: { matchedUser: variables.u === 'nobody' ? null : { username: variables.u }, recentAcSubmissionList: [{ titleSlug: 'two-sum', timestamp: '1700000000' }, { titleSlug: 'not-on-sheet', timestamp: '1700000001' }] } }); }
  if (url.includes('geeksforgeeks')) return json({ status: 'success', result: { Easy: { 1: { slug: 'a-slug', user_subtime: '2026-01-01 10:00:00' } } } });
  throw new Error(`unexpected request ${url}`);
};
const realError = console.error; console.error = () => {};
const realTimer = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => realTimer(f, Math.min(ms ?? 0, 1), ...a);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fn-'));
const fn = {};
await Promise.all(['signup', 'account', 'recover', 'leetcode', 'log'].map((name) => esbuild.build({
  entryPoints: [`supabase/functions/${name}/index.ts`], bundle: true, format: 'esm', outfile: path.join(dir, `${name}.mjs`), logLevel: 'error',
  plugins: [{ name: 'fake', setup(b) { b.onResolve({ filter: /^npm:/ }, () => ({ path: 'fake', namespace: 'f' })); b.onLoad({ filter: /.*/, namespace: 'f' }, () => ({ contents: 'export const createClient = () => globalThis.__fakeClient();' })); } }],
})));
for (const name of ['signup', 'account', 'recover', 'leetcode', 'log']) {
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { fn[name] = h; } };
  await import(`file:///${path.join(dir, `${name}.mjs`).replace(/\\/g, '/')}`);
}
async function call(name, body, { as, headers = {}, method = 'POST' } = {}) {
  const r = await fn[name](new Request('http://x', { method, headers: { 'cf-connecting-ip': '1.1.1.1', ...(as ? { authorization: `Bearer jwt-${as}` } : {}), ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined }));
  return { s: r.status, h: r.headers, ...(await r.json().catch(() => ({}))) };
}
let bad = 0;
const ok = (name, got, want = true) => { const same = JSON.stringify(got) === JSON.stringify(want); if (!same) bad++; console.log(`${same ? 'ok  ' : 'FAIL'} ${name}${same ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

// signup
reset();
const nu = { username: 'newbie', password: 'long-enough' };
ok('signup closed without the captcha secret', (await call('signup', nu)).s, 503);
env.TURNSTILE_SECRET = 'x';
ok('bad captcha', (await call('signup', { ...nu, captcha: 'no' })).s, 400);
ok('nothing created', users.length, 1);
ok('dry run', [(await call('signup', { ...nu, dryRun: true })).s, users.length], [200, 1]);
ok('short password', (await call('signup', { ...nu, password: 'short' })).s, 400);
ok('password contains username', (await call('signup', { ...nu, password: 'xxNewbie123' })).s, 400);
ok('bad username', (await call('signup', { ...nu, username: 'a b' })).s, 400);
ok('taken', (await call('signup', { ...nu, username: 'TEJA' })).s, 409);
ok('created with a profile', [(await call('signup', { ...nu, captcha: 'good' })).s, T.profiles.at(-1).username], [200, 'newbie']);
ok('reserved name leaves no account behind', [(await call('signup', { ...nu, username: 'admin1', captcha: 'good' })).s, users.length], [400, 2]);
T.app_config[0].value = '2';
ok('cap reached', (await call('signup', { ...nu, username: 'third', captcha: 'good' })).s, 403);
T.app_config[0].value = '999'; hits = {};
let r; for (let i = 0; i < 21; i++) r = await call('signup', { username: `mass_${i}`, password: 'long-enough', captcha: 'good' });
ok('20 accounts a day from one address', r.s, 429);
ok('CORS: other sites are not allowed', (await call('signup', {}, { headers: { origin: 'https://evil.com' } })).h.get('access-control-allow-origin'), 'https://dsamates.vercel.app');

// account
reset();
ok('delete needs sign-in', (await call('account', { action: 'delete', password: 'pw-teja-1' })).s, 401);
ok('delete needs the password', [(await call('account', { action: 'delete', password: 'x' }, { as: 'u1' })).s, users.length], [403, 1]);
ok('delete', [(await call('account', { action: 'delete', password: 'pw-teja-1' }, { as: 'u1' })).s, users.length], [200, 0]);

// recover
reset();
ok('email off without a key', (await call('recover', { action: 'set', email: 'a@b.com' }, { as: 'u1' })).s, 503);
env.RESEND_API_KEY = 'x';
ok('set needs sign-in', (await call('recover', { action: 'set', email: 'a@b.com' })).s, 401);
ok('bad address', (await call('recover', { action: 'set', email: 'a@b' }, { as: 'u1' })).s, 400);
await call('recover', { action: 'set', email: 'A@b.com' }, { as: 'u1' });
const code = mails[0].text.match(/\d{6}/)[0];
ok('unverified address gets no reset link', [(await call('recover', { action: 'reset', username: 'teja' })).s, mails.length], [200, 1]);
ok('wrong code', (await call('recover', { action: 'verify', code: code === '000000' ? '000001' : '000000' }, { as: 'u1' })).s, 400);
ok('right code', (await call('recover', { action: 'verify', code }, { as: 'u1' })).email, 'a@b.com');
ok('code works once', (await call('recover', { action: 'verify', code }, { as: 'u1' })).s, 400);
ok('reset mails a link', [(await call('recover', { action: 'reset', username: 'teja' })).s, mails.at(-1).to, mails.at(-1).text.includes('dsamates.vercel.app/#reset=TOKEN')], [200, ['a@b.com'], true]);
const known = await call('recover', { action: 'reset', username: 'teja' }), ghost = await call('recover', { action: 'reset', username: 'ghost' });
ok('same reply for an unknown account', [known.s, known.ok], [ghost.s, ghost.ok]);
for (let i = 0; i < 6; i++) await call('recover', { action: 'reset', username: 'teja' });
ok('three reset links an hour', links, 3);
await call('recover', { action: 'set', email: 'new@b.com' }, { as: 'u1' });
for (let i = 0; i < 6; i++) await call('recover', { action: 'verify', code: 'nope' }, { as: 'u1' });
ok('code dies after 5 wrong tries', (await call('recover', { action: 'verify', code: mails.at(-1).text.match(/\d{6}/)[0] }, { as: 'u1' })).s, 400);

// leetcode
reset();
ok('sync refused without sign-in or secret', [(await call('leetcode', { action: 'sync' })).s, (await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'guess' } })).s], [401, 401]);
ok('unknown site user', (await call('leetcode', { action: 'link', username: 'nobody' }, { as: 'u1' })).s, 404);
ok('link ticks', (await call('leetcode', { action: 'link', username: 'me' }, { as: 'u1' })).added, ['two-sum']);
ok('gfg link ticks', (await call('leetcode', { action: 'link', site: 'gfg', username: 'me' }, { as: 'u1' })).added, ['tuf-a']);
ok('own sync within a minute is skipped', (await call('leetcode', { action: 'sync' }, { as: 'u1' })).results.map((x) => x.skipped), [true, true]);
T.leetcode_links.push({ user_id: 'u2', username: 'other', watermark: null, checked_at: null });
ok('my sync leaves others alone', [(await call('leetcode', { action: 'sync' }, { as: 'u1' })).results.every((x) => x.user_id === 'u1'), T.leetcode_links[1].checked_at], [true, null]);
await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'S3' } });
ok('background run syncs the others', T.progress.some((p) => p.user_id === 'u2'));
T.progress = T.progress.filter((p) => p.user_id !== 'u2');
await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'S3' } });
ok('an untick stays unticked', T.progress.some((p) => p.user_id === 'u2'), false);
T.leetcode_links = Array.from({ length: 40 }, (_, i) => ({ user_id: `b${i}`, username: `broken${i}`, watermark: null, checked_at: null })); T.gfg_links = []; outside = [];
await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'S3' } });
ok('stops after three failures in a row', outside.filter((u) => u.includes('leetcode')).length, 3);
T.leetcode_links = Array.from({ length: 40 }, (_, i) => ({ user_id: `b${i}`, username: `fine${i}`, watermark: null, checked_at: null })); outside = [];
await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'S3' } });
ok('batch of 25', outside.filter((u) => u.includes('leetcode')).length, 25);

// error log
reset();
const ev = (o) => ({ events: [{ place: 'app.js', message: 'boom', ...o }] });
ok('signed-out report is stored', [(await call('log', ev())).s, T.error_log.length, T.error_log[0].side, T.error_log[0].user_id], [200, 1, 'app', null]);
await call('log', ev({ side: 'server', user_id: 'u9', message: 'bad for a.b@c.com at https://x.com/y?name=zed#reset=abc eyJhbGci.abc.def sb_secret_abcdefgh "Ravi"', trail: ['open /#add=someone', 7, 'reset=QQQ'] }), { as: 'u1' });
const got = T.error_log[1];
ok('sender cannot fake who or where', [got.side, got.user_id], ['app', 'u1']);
ok('private things are taken out', /a\.b|c\.com|zed|abc|Ravi|someone|QQQ/.test(JSON.stringify(got)), false);
await call('log', { events: Array.from({ length: 50 }, () => ({ message: 'x'.repeat(9000), stack: 'y'.repeat(9000) })) });
ok('ten at a time, cut to size', [T.error_log.length, T.error_log.at(-1).message.length, T.error_log.at(-1).stack.length], [12, 500, 3000]);
ok('junk is ignored', [(await call('log', { events: [null, 4, {}, { message: {} }] })).s, (await call('log', {})).s, T.error_log.length], [200, 200, 12]);
for (let i = 0; i < 130; i++) await call('log', ev());
ok('120 reports an hour from one address', T.error_log.length <= 12 + 120, true);
reset(); env.TURNSTILE_SECRET = '';
await call('signup', { username: 'newbie', password: 'long-enough' });
ok('server failures are logged without the form', [T.error_log.length, T.error_log[0].side, JSON.stringify(T.error_log).includes('long-enough')], [1, 'server', false]);
await call('signup', { username: 'a b', password: 'long-enough' });
ok('ordinary refusals are not', T.error_log.length, 1);

fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
