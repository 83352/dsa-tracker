// The Edge Functions: the real code on the project's real SQL (backend.mjs), with only the rights a new Supabase project gives.
import fs from 'node:fs';
import { start } from './backend.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const s = await start({ oldRights: false }), { db, env, mails, solves } = s;
console.error = () => {}; // the functions print what went wrong
const timer = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => timer(f, ms === 400 ? 0 : ms, ...a); // the pause between two accounts
const limitOf = AbortSignal.timeout; AbortSignal.timeout = (ms) => limitOf.call(AbortSignal, ms / 100); // "no answer" in 0.1 s

let good = 0, bad = 0;
const ok = (name, got, want = true) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { good++; return; }
  bad++;
  console.log(`FAIL ${name}  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
const val = async (sql, ...args) => Object.values((await rows(sql, ...args))[0] ?? {})[0];
const logins = () => val('select count(*)::int from auth.users');
const errors = () => rows('select side, level, place, message from error_log order by id');
const forget = () => db.exec('truncate error_log; truncate private.hits');
// Count a limit as used n times more, for the one who used it last.
const use = (kind, n) => db.query('insert into private.hits (kind, key) select kind, key from (select kind, key from private.hits where kind = $1 order by at desc limit 1) h, generate_series(1, $2::int)', [kind, n]);
const tokens = new Map();
const token = (who) => { if (!tokens.has(who)) tokens.set(who, s.signIn(who).access_token); return tokens.get(who); };
const until = async (what, f) => { for (let i = 0; i < 600; i++) { if (f()) return; await new Promise((r) => timer(r, 5)); } throw new Error(`waited 3 s for ${what}`); };
let nets = 0;
const network = () => `10.1.${++nets >> 8}.${nets & 255}`; // every call comes from a network of its own, unless it says which
async function call(name, body, { as, from = network(), headers = {}, method = 'POST' } = {}) {
  const r = await fetch(`${s.url}/functions/v1/${name}`, { method, headers: { 'cf-connecting-ip': from, ...(as ? { authorization: `Bearer ${token(as)}` } : {}), ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined });
  return { s: r.status, h: r.headers, ...(await r.json().catch(() => ({}))) };
}
const teja = await s.person('Teja');

// ---------- signup ----------
const nu = { username: 'newbie', password: 'long-enough', captcha: 'ok' };
delete env.TURNSTILE_SECRET;
ok('closed without the captcha secret', (await call('signup', nu)).s, 503);
ok('a failure on our side is logged, without the form', [(await errors()).map((e) => [e.side, e.place]), JSON.stringify(await rows('select * from error_log')).includes('long-enough')], [[['server', 'signup']], false]);
env.TURNSTILE_SECRET = 'x'; await forget();
ok('a robot', (await call('signup', { ...nu, captcha: 'a robot' })).s, 400);
ok('a robot learns nothing about names', (await call('signup', { ...nu, username: teja.username, captcha: 'a robot' })).error, (await call('signup', { ...nu, captcha: 'a robot' })).error);
ok('dry run', [(await call('signup', { ...nu, captcha: '', dryRun: true })).s, await logins()], [200, 1]);
ok('short password', (await call('signup', { ...nu, password: 'short' })).s, 400);
ok('password contains the username', (await call('signup', { ...nu, password: 'xxNewbie123' })).s, 400);
ok('bad username', (await call('signup', { ...nu, username: 'a b' })).s, 400);
ok('taken', (await call('signup', { ...nu, username: teja.username.toUpperCase() })).s, 409);
ok('created with a profile', [(await call('signup', nu)).s, await val(`select display_name from profiles where username = 'newbie'`)], [200, 'Newbie']);
ok('a reserved name leaves no login behind', [(await call('signup', { ...nu, username: 'admin1' })).s, await logins()], [400, 2]);
await db.exec(`update app_config set value = '2' where key = 'signup_cap'`);
ok('full', (await call('signup', { ...nu, username: 'third' })).s, 403);
await db.exec(`update app_config set value = '1,000' where key = 'signup_cap'`);
ok('a cap that is not a number closes sign-up', (await call('signup', { ...nu, username: 'third', dryRun: true })).s, 403);
await db.exec(`update app_config set value = '1000' where key = 'signup_cap'`);
const hostel = network();
await call('signup', { ...nu, username: 'first_one' }, { from: hostel }); await use('signup', 59);
ok('60 accounts a day from one network, and no login left behind', [(await call('signup', { ...nu, username: 'one_more' }, { from: hostel })).s, await logins()], [429, 3]);
ok('others still can', (await call('signup', { ...nu, username: 'elsewhere' })).s, 200);
ok('other sites are not allowed', (await call('signup', {}, { headers: { origin: 'https://evil.com' } })).h.get('access-control-allow-origin'), 'https://dsamates.vercel.app');
// Auth breaks between the login and its profile, and while undoing it: docs/BUGS.md has the repair.
const broken = [s.fail({}, 'POST', /profiles/, 500), s.fail({}, 'DELETE', /admin\/users/, 500)]; await forget();
ok('half a sign-up: the usual text', (await call('signup', { ...nu, username: 'halfway' })).error, 'Something went wrong on our side. Try again in a minute.');
broken.forEach((end) => end());
ok('and one row to find it by', (await errors()).filter((e) => e.message.startsWith('login without a profile')).length, 1);
const repair = read('docs/BUGS.md').match(/delete from auth\.users u[^;]+;/)[0].replace('<name>', 'halfway');
ok('the repair leaves a login that was just made', await rows(repair), []);
await db.exec(`update auth.users set created_at = now() - interval '2 days'`);
ok('it removes this one', await rows(repair), [{ email: 'halfway@dsa.tejam.tech' }]);
ok('and nobody who has a profile', await rows(repair.replaceAll('halfway', 'newbie')), []);
const down = s.fail({}, 'POST', /admin\/users/, 503); await forget();
ok('the sign-in service is down', [(await call('signup', { ...nu, username: 'later_on' })).s, (await errors()).length], [500, 1]);
down();

// ---------- what counts as one network ----------
const keyOf = async (from) => { await call('signup', { ...nu, dryRun: true }, { from }); return val(`select key from private.hits where kind = 'signup-try' order by at desc limit 1`); };
const home = await keyOf('2401:4900:1c2a:33ff::1');
ok('IPv6: all addresses of one connection', [await keyOf('2401:4900:1C2A:33FF:abcd:1:2:3') === home, await keyOf('2401:4900:1c2a:3400::1') === home], [true, false]);
ok('IPv6: the same address, written differently', await keyOf('2401:db8::7:0:0:0:1'), await keyOf('2401:0db8:0000:0007:0000:0000:0000:0001'));
ok('IPv4 written as IPv6 is that one address', [await keyOf('::ffff:10.9.9.1') === await keyOf('10.9.9.1'), await keyOf('10.9.9.1') === await keyOf('10.9.9.2')], [true, false]);
ok('no address is stored', JSON.stringify(await rows('select * from private.hits')).includes('10.9.9'), false);

// ---------- account ----------
const gone = await s.person('Gone');
ok('delete needs sign-in', (await call('account', { action: 'delete', password: gone.password })).s, 401);
ok('delete needs the password', [(await call('account', { action: 'delete', password: 'x' }, { as: gone })).s, (await call('account', { action: 'delete', password: {} }, { as: gone })).s], [403, 403]);
const busy = s.fail(gone, 'POST', /token/, 503);
ok('trouble at the sign-in service is not "wrong password"', (await call('account', { action: 'delete', password: gone.password }, { as: gone })).s, 500);
busy();
ok('delete', [(await call('account', { action: 'delete', password: gone.password }, { as: gone })).s, await val('select count(*)::int from auth.users where id = $1', gone.id)], [200, 0]);

// ---------- recover ----------
const reset = (who, o) => call('recover', { action: 'reset', username: who.username }, o);
const to = () => mails.at(-1)?.to[0];
delete env.RESEND_API_KEY;
ok('email off without a key', (await call('recover', { action: 'set', email: 'a@b.com' }, { as: teja })).s, 503);
env.RESEND_API_KEY = 'x';
ok('set needs sign-in', (await call('recover', { action: 'set', email: 'a@b.com' })).s, 401);
ok('bad address', [(await call('recover', { action: 'set', email: 'a@b' }, { as: teja })).s, (await call('recover', { action: 'set', email: ['a@b.com'] }, { as: teja })).s], [400, 400]);
await call('recover', { action: 'set', email: 'A@b.com' }, { as: teja });
const code = mails[0].text.match(/\d{6}/)[0];
ok('unverified address gets no reset link', [(await reset(teja)).s, mails.length], [200, 1]);
ok('wrong code', (await call('recover', { action: 'verify', code: code === '000000' ? '000001' : '000000' }, { as: teja })).s, 400);
ok('right code', (await call('recover', { action: 'verify', code }, { as: teja })).email, 'a@b.com');
ok('code works once', (await call('recover', { action: 'verify', code }, { as: teja })).s, 400);
ok('reset mails a link', [(await reset(teja)).s, to(), mails.at(-1).text.includes('dsamates.vercel.app/#reset=')], [200, 'a@b.com', true]);
const known = await reset(teja), ghost = await reset({ username: 'ghost' });
ok('same reply for an unknown account', [known.s, known.ok], [ghost.s, ghost.ok]);
for (let i = 0; i < 4; i++) await reset(teja);
ok('three reset links an hour', mails.filter((m) => m.text.includes('#reset=')).length, 3);
await call('recover', { action: 'set', email: 'new@b.com' }, { as: teja });
for (let i = 0; i < 6; i++) await call('recover', { action: 'verify', code: 'nope' }, { as: teja });
ok('code dies after 5 wrong tries', (await call('recover', { action: 'verify', code: mails.at(-1).text.match(/\d{6}/)[0] }, { as: teja })).s, 400);
await call('recover', { action: 'set', email: 'new@b.com' }, { as: teja });
await call('recover', { action: 'verify', code: mails.at(-1).text.match(/\d{6}/)[0] }, { as: teja });
ok('the old address is told of a change', [to(), mails.at(-1).subject], ['a@b.com', 'Your DSA Mates recovery email was changed to another address']);
await call('recover', { action: 'remove' }, { as: teja });
ok('and of a removal', [to(), mails.at(-1).subject, await val('select count(*)::int from recovery_emails')], ['new@b.com', 'Your DSA Mates recovery email was removed', 0]);
// The mails of a day: 80, of which 25 are kept for resets.
await db.query(`insert into recovery_emails (user_id, email) values ($1, 'a@b.com')`, [teja.id]);
await use('mail-other', 55);
ok('codes used up', (await call('recover', { action: 'set', email: 'x@b.com' }, { as: teja })).s, 429);
await db.exec(`delete from private.hits where kind = 'reset-user'`); mails.length = 0;
await reset(teja); ok('a reset still goes out', to(), 'a@b.com');
const campus = network();
await db.exec(`delete from private.hits where kind = 'reset-user'`); await reset(teja, { from: campus }); await use('reset-net-day', 14);
await db.exec(`delete from private.hits where kind = 'reset-user'`); mails.length = 0;
await reset(teja, { from: campus }); ok('15 resets a day from one network', mails.length, 0);
await reset(teja); ok('someone elsewhere still gets one', to(), 'a@b.com');
await db.exec(`delete from private.hits where kind = 'mail-other'`); await use('code-day', 8);
ok('8 codes a day', (await call('recover', { action: 'set', email: 'x@b.com' }, { as: teja })).s, 429);

// ---------- leetcode ----------
const link = (who, username, site) => call('leetcode', { action: 'link', site, username }, { as: who });
const sync = (who) => call('leetcode', { action: 'sync' }, { as: who });
const again = () => db.exec(`update leetcode_links set checked_at = null; update gfg_links set checked_at = null`); // as if some time had passed
const row = JSON.parse(read('data/problems.json')).sheets[0].rows.find((r) => r[7]?.[0] === 'GfG'), gfg = row[7][1].match(/problems\/([^/]+)/)[1];
const T = 1766700000; // a moment on 26 December 2025
await forget();
ok('needs sign-in or the secret', [(await call('leetcode', { action: 'sync' })).s, (await call('leetcode', { action: 'sync' }, { headers: { 'x-sync-secret': 'guess' } })).s, (await call('leetcode', { action: {}, site: {} })).s], [401, 401, 401]);
ok('no such site or action', [(await call('leetcode', { action: 'sync', site: 'constructor' }, { as: teja })).s, (await call('leetcode', { action: 'x' }, { as: teja })).s], [400, 400]);
ok('nobody by that name', [(await link(teja, 'nobody')).s, (await link(teja, 'nobody', 'gfg')).s, (await link(teja, { a: 1 })).s], [404, 404, 400]);
ok('none of this is an error of ours', await errors(), []);
solves.Teja_LC = [['two-sum', T], ['not-on-the-sheet', T + 1]]; solves.teja_gfg = [[gfg, T]];
ok('connecting ticks', (await link(teja, 'teja_lc')).added, ['two-sum']);
ok('GfG too', (await link(teja, 'teja_gfg', 'gfg')).added, [row[0]]);
ok('with the time it was solved', await val(`select extract(epoch from done_at)::int from progress where user_id = $1 and problem_id = 'two-sum'`, teja.id), T);
ok('within a minute it is not asked again', (await sync(teja)).results.map((x) => x.skipped), [true, true]);
solves.kmp = [['find-the-index-of-the-first-occurrence-in-a-string', T], ['course-schedule', T]];
const pat = await s.person('Pat');
ok('a problem LeetCode has renamed, and one that is two rows', (await link(pat, 'kmp')).added.sort(), ['course-schedule', 'implement-strstr', 'tuf-course-schedule-i']);

await s.unsolve(teja, 'two-sum', row[0]); await again();
ok('unticked stays unticked', [(await sync(teja)).results.map((x) => x.added), await s.ticks(teja)], [[[], []], []]);
ok('also when the same name is saved again', [(await link(teja, 'TEJA_LC')).added, (await link(teja, 'Teja_GfG', 'gfg')).added], [[], []]);
await call('leetcode', { action: 'unlink' }, { as: teja });
ok('disconnecting and connecting brings the ticks back', (await link(teja, 'teja_lc')).added, ['two-sum']);

solves.Teja_LC = 429; await again(); await forget();
ok('a check that fails says so', (await sync(teja)).results.find((x) => x.site === 'leetcode').error, 'LeetCode answered 429');
ok('and is logged', (await errors()).map((e) => [e.level, e.place]), [['warn', 'own sync:leetcode']]);
solves.fresh = 429; await forget();
const first = await link(pat, 'fresh');
ok('connected, but the first check fails', [first.s, first.pending, (await errors()).map((e) => e.level)], [200, true, ['warn']]);
solves.fresh = [['3sum', T]]; await again();
ok('the next one ticks', (await sync(pat)).results[0].added, ['3sum']);
solves.fresh = null; await again();
ok('no list is not an error', !(await sync(pat)).results[0].error);
delete solves.fresh; await again();
ok('a name that is gone is', (await sync(pat)).results[0].error, 'no LeetCode user called “fresh”');
solves.fresh = []; await again(); await forget();
const stuck = s.fail({}, 'PATCH', /leetcode_links/, 500, { message: 'permission denied for table leetcode_links' });
ok('our own trouble is not theirs to read', [(await sync(pat)).results[0].error, (await errors()).map((e) => e.level)], ['Something went wrong on our side. Try again in a minute.', ['error']]);
stuck();
const says = async () => { await again(); return (await sync(pat)).results[0].error; };
s.hangs.add('fresh');
ok('no answer at all', await says(), "LeetCode didn't answer properly");
s.hangs.clear();
solves.fresh = '<!DOCTYPE html>'; ok('a page instead of a list', await says(), "LeetCode didn't answer properly");
solves.fresh = '{"data":null}'; ok('nothing in it', await says(), "LeetCode didn't answer properly");
solves.fresh = '{"errors":[{"message":{}}]}'; ok('a reason that is not text', await says(), "LeetCode didn't answer properly");
solves.fresh = [['jump-game', T * 1000]]; ok('times in another format', await says(), "LeetCode sent times we can't read");
solves.fresh = [['jump-game', T + 1]]; await again();
ok('the solves after that still tick', (await sync(pat)).results[0].added, ['jump-game']);
solves.odd = '<!DOCTYPE html>'; await forget();
const odd = await link(pat, 'odd', 'gfg');
ok('connecting while the other site is in trouble', [odd.s, odd.error, (await errors()).map((e) => e.level)], [502, "Couldn't sync with GeeksforGeeks: GeeksforGeeks didn't answer properly", ['warn']]);
solves.odd = JSON.stringify({ status: 'success', result: { Easy: { 1: { slug: gfg, user_subtime: '26/12/2025 10:00' } } } }); await forget();
ok('GfG times in another format', [(await link(pat, 'odd', 'gfg')).pending, (await errors())[0]?.message], [true, "GeeksforGeeks sent times we can't read"]);
await call('leetcode', { action: 'unlink', site: 'gfg' }, { as: pat });

// the background run
const eve = await s.person('Eve'); solves.Teja_LC = [];
solves.eve_lc = [['two-sum', T]]; await link(eve, 'eve_lc'); await s.unsolve(eve, 'two-sum');
solves.eve_lc = [['two-sum', T], ['jump-game', T + 9]]; solves.fresh = [['3sum', T], ['4sum', T + 5]]; await again();
s.visits.length = 0; await Promise.all(Array.from({ length: 20 }, () => sync(eve)));
ok('20 checks at the same moment ask LeetCode once', s.visits, ['leetcode.com']);
ok('my own check leaves others alone', [await s.ticks(eve), (await s.ticks(pat)).includes('4sum')], [['jump-game'], false]);
await s.unsolve(eve, 'jump-game'); await again(); await s.cron();
ok('the background run ticks for everyone, and what was unticked stays so', [await s.ticks(eve), (await s.ticks(pat)).includes('4sum')], [[], true]);
// It reads its list first and can reach a person a minute later.
solves.eve_lc = [['two-sum', T], ['jump-game', T + 9], ['4sum', T + 20]]; await again();
let go = s.hold({}, 'POST', /rpc\/sync_due/), run = s.cron();
await until('the list', () => go.rule.hits);
await sync(eve); await s.unsolve(eve, '4sum'); await call('leetcode', { action: 'unlink' }, { as: pat }); const loud = console.error, said = []; console.error = (...a) => said.push(a.join(' ')); go(); await run; console.error = loud;
ok('unticked while the run was busy', await s.ticks(eve), []);
ok('disconnected while the run was busy: passed over', said, []);
solves.other_name = [['3sum', T + 1]]; await again();
let answer; solves.eve_lc = new Promise((r) => { answer = r; }); run = s.cron(); s.visits.length = 0;
await until('LeetCode', () => s.visits.includes('leetcode.com'));
await link(eve, 'other_name'); answer([['two-sum', T + 5000]]); await run;
solves.other_name = [['3sum', T + 1], ['jump-game', T + 50]]; await again();
ok('another name saved while the run was busy keeps its own place', (await sync(eve)).results[0].added, ['jump-game']);

await db.exec('truncate leetcode_links, gfg_links');
const crowd = (name) => db.exec(`insert into auth.users (id, email) select gen_random_uuid(), '${name}_' || i || '@dsa.tejam.tech' from generate_series(1, 30) i;
  insert into profiles (id, username, display_name) select id, split_part(email, '@', 1), 'U' from auth.users where email like '${name}\\_%';
  insert into leetcode_links (user_id, username) select id, username from profiles where username like '${name}\\_%'`);
await crowd('down'); for (let i = 1; i <= 30; i++) solves[`down_${i}`] = 503;
s.visits.length = 0; await forget(); await s.cron();
ok('stops after three failures in a row, with one report', [s.visits.filter((v) => v === 'leetcode.com').length, (await errors()).map((e) => e.place)], [3, ['background sync:leetcode']]);
await db.exec('truncate leetcode_links');
await crowd('fine'); for (let i = 1; i <= 30; i++) solves[`fine_${i}`] = [];
s.hangs.add('fine_1'); s.visits.length = 0; await s.cron(); s.hangs.clear();
ok('25 at a time; one that never answers does not hold up the others', [s.visits.filter((v) => v === 'leetcode.com').length, await val('select count(*)::int from leetcode_links where checked_at is null')], [25, 5]);
await db.exec('truncate leetcode_links');

// ---------- the sign-in check itself is down ----------
await forget();
const out = s.fail(teja, 'GET', /auth\/v1\/user/, 503);
ok('is not "sign in first"', [(await sync(teja)).s, (await call('account', { action: 'delete', password: 'x' }, { as: teja })).s], [500, 500]);
await forget();
ok('reports are still taken', [(await call('log', { events: [{ message: 'boom' }] }, { as: teja })).s, (await errors()).map((e) => e.side)], [200, ['app']]);
out();
await forget();
s.endSessions(teja);
ok('a session that has ended is', [(await sync(teja)).s, (await call('leetcode', { action: 'sync' }, { headers: { authorization: 'Bearer nonsense' } })).s, (await errors()).length], [401, 401, 0]);
tokens.delete(teja);

// ---------- log ----------
await forget();
const ev = (o) => ({ events: [{ place: 'app.js', message: 'boom', ...o }] });
const logged = () => rows('select side, user_id, message, stack, trail, page from error_log order by id');
ok('signed-out report is stored', [(await call('log', ev())).s, (await logged()).map((e) => [e.side, e.user_id])], [200, [['app', null]]]);
await call('log', ev({ side: 'server', user_id: pat.id, message: 'bad for a.b@c.com at https://x.com/y?name=zed#reset=abc eyJhbGci.abc.def sb_secret_abcdefgh "Ravi"', trail: ['open /#add=someone', 7, 'reset=QQQ'] }), { as: teja });
const got = (await logged())[1];
ok('sender cannot fake who or where', [got.side, got.user_id], ['app', teja.id]);
ok('private things are taken out', /a\.b|c\.com|zed|abc|Ravi|someone|QQQ/.test(JSON.stringify({ ...got, user_id: '' })), false);
await call('log', ev({ message: `${'x '.repeat(330)}someone.with.a.long.name@example.com` }));
ok('also when the text is cut in the middle of them', /someone/.test(JSON.stringify(await logged())), false);
await forget();
await call('log', { events: Array.from({ length: 50 }, () => ({ message: 'x '.repeat(4500), stack: 'y '.repeat(4500) })) });
ok('ten at a time, cut to size', (await logged()).map((e) => [e.message.length, e.stack.length]), Array(10).fill([500, 3000]));
await forget();
await call('log', { events: [{ message: `${'a'.repeat(499)}😀` }, { message: 'boom' }] });
ok('half an emoji does not cost the others their report', (await logged()).length, 2);
ok('junk is ignored', [(await call('log', { events: [null, 4, {}, { message: {} }] })).s, (await call('log', {})).s, (await logged()).length], [200, 200, 2]);
const loop = network(); await call('log', ev(), { from: loop }); await use('log', 119);
ok('120 reports an hour from one network, with the same answer', [(await call('log', ev(), { from: loop })).s, (await logged()).length], [200, 3]);

// ---------- together ----------
ok('the functions and the site use the same supabase-js', fs.readdirSync(new URL('../vendor', import.meta.url)).some((f) => f.includes(read('supabase/functions/_shared/kit.ts').match(/supabase-js@([\d.]+)'/)[1])), true);

console.log(`edge functions: ${good} checks passed, ${bad} failed`);
await s.stop();
process.exit(bad ? 1 : 0);
