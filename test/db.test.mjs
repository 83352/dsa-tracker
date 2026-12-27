// Database rules: what each person may see and change. Runs the project's real SQL in memory (db.mjs).
import fs from 'node:fs';
import { makeDb } from './db.mjs';

const U = Object.fromEntries(['teja', 'pat', 'cara', 'dev', 'eve', 'hana'].map((n, i) => [n, `0000000${i + 1}-0000-4000-8000-000000000000`]));
// Two people from the first, two-person version: their names and ticks have to survive the migrations.
const db = await makeDb({ before: (old) => old.exec(`
  insert into auth.users (id, email) values ('${U.teja}', 'teja@dsa.tejam.tech'), ('${U.pat}', 'pat@dsa.tejam.tech');
  insert into profiles (id, display_name) values ('${U.teja}', 'Teja'), ('${U.pat}', 'Pat');
  insert into progress (user_id, problem_id) values ('${U.teja}', 'two-sum'), ('${U.pat}', 'two-sum'), ('${U.pat}', 'jump-game');`) });

let good = 0, bad = 0;
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) { good++; return; }
  bad++;
  console.log(`FAIL ${name}  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
// Run one statement as a signed-in person (or "anon"); errors come back as their message.
async function as(who, sql, { topic = '', email } = {}) {
  const claims = who === 'anon' ? '' : JSON.stringify({ sub: U[who], email: email ?? `${who}@dsa.tejam.tech` });
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`, [claims, topic]);
    await tx.exec(`set local role ${who === 'anon' ? 'anon' : 'authenticated'}`);
    return (await tx.query(sql)).rows;
  }).catch((e) => `error: ${e.message}`);
}
const val = async (who, sql, o) => { const r = await as(who, sql, o); return Array.isArray(r) ? (r[0] ? Object.values(r[0])[0] : null) : r; };
const denied = async (name, who, sql) => { const r = await as(who, sql); ok(name, typeof r === 'string' && /permission denied|row-level security|violates|allowed/.test(r), true); };
const sees = (who, whom) => val(who, `select count(*)::int from progress where user_id = '${U[whom]}'`);
const add = (who, whom) => val(who, `select add_friend('${whom}')`);
const accept = (who, whom) => val(who, `select accept_friend('${U[whom]}')`);

ok('old live feed is empty', (await db.query('select 1 from pg_publication_tables')).rows.length, 0);
await denied("members can't empty the link tables", 'teja', 'truncate leetcode_links');
// existing pair keeps working
ok('existing pair are friends', await sees('teja', 'pat'), 2);

// notes and Revisit dates are private, even from friends
ok('they are friends at this point', (await sees('pat', 'teja')) > 0, true);
ok('own note saves', (await as('teja', `insert into problem_marks (user_id, problem_id, note, revisit_on) values ('${U.teja}', 'two-sum', 'hash map', '2027-01-01') on conflict (user_id, problem_id) do update set note = excluded.note returning note`))[0]?.note, 'hash map');
ok('own note readable', await val('teja', 'select note from problem_marks'), 'hash map');
ok('a friend cannot read it', (await as('pat', 'select * from problem_marks')).length, 0);
ok('a stranger cannot read it', (await as('eve', 'select * from problem_marks')).length, 0);
await denied('signed out cannot read notes', 'anon', 'select * from problem_marks');
await denied('no notes for someone else', 'pat', `insert into problem_marks (user_id, problem_id, note) values ('${U.teja}', 'jump-game', 'x')`);
ok('a friend cannot change it', (await as('pat', `update problem_marks set note = 'x' returning 1`)).length, 0);
ok('a friend cannot delete it', (await as('pat', 'delete from problem_marks returning 1')).length, 0);
await denied('unknown problem refused', 'teja', `insert into problem_marks (user_id, problem_id) values ('${U.teja}', 'no-such-problem')`);
await denied('note length capped', 'teja', `update problem_marks set note = repeat('x', 2001)`);

ok('usernames filled in', await val('teja', `select username from profiles where id = '${U.pat}'`), 'pat');
ok('old site: reads names', (await as('teja', 'select id, display_name from profiles')).length, 2);

for (const n of ['cara', 'dev', 'eve']) await db.exec(`insert into auth.users values ('${U[n]}', '${n}@dsa.tejam.tech'); insert into profiles (id, username, display_name) values ('${U[n]}', '${n}', '${n}');`);
// strangers
ok('stranger sees no ticks', await sees('cara', 'teja'), 0);
ok('stranger sees only own profile', (await as('cara', 'select id from profiles')).length, 1);
ok('stranger with another email domain sees nothing', (await as('cara', 'select id from profiles', { email: 'cara@evil.com' })).length, 0);
for (const t of ['profiles', 'progress', 'friendships', 'blocks', 'reports', 'app_config', 'problems', 'recovery_emails', 'leetcode_links', 'gfg_links']) await denied(`signed out can't read ${t}`, 'anon', `select * from ${t}`);
for (const t of ['friendships', 'blocks', 'reports', 'app_config']) await denied(`members can't read ${t}`, 'cara', `select * from ${t}`);
await denied("signed out can't call discover", 'anon', 'select * from discover()');
await denied("can't call the rate limiter", 'cara', `select take_hit('x','y',1,1)`);
await denied("last_seen is private", 'pat', 'select last_seen from profiles');

// requests
ok('request sent', await add('cara', 'TEJA '), 'sent');
ok('sending twice', await add('cara', 'teja'), 'already');
ok('pending: still no ticks', [await sees('cara', 'teja'), await sees('teja', 'cara')], [0, 0]);
ok("can't accept own request", await accept('cara', 'teja'), 'gone');
await denied("can't write a friendship directly", 'cara', `insert into friendships values ('${U.teja}','${U.cara}','${U.teja}', now())`);
ok('receiver sees the request, no totals', (await as('teja', `select kind, solved from my_people() where username = 'cara'`))[0], { kind: 'received', solved: null });
ok('accept', await accept('teja', 'cara'), 'accepted');
ok('friends now see ticks', await sees('cara', 'teja'), 1);
ok('friend of a friend stays hidden', await sees('cara', 'pat'), 0);
ok('asking back accepts', [await add('dev', 'eve'), await add('eve', 'dev')], ['sent', 'accepted']);
ok('self / unknown', [await add('dev', 'dev'), await add('dev', 'nobody_here')], ['self', 'unknown']);

// writing
ok('tick own', await as('cara', `insert into progress (user_id, problem_id) values ('${U.cara}', 'jump-game')`), []);
await denied("can't tick for a friend", 'cara', `insert into progress (user_id, problem_id) values ('${U.teja}', 'jump-game')`);
await denied("can't tick a made-up problem", 'cara', `insert into progress (user_id, problem_id) values ('${U.cara}', 'made-up')`);
await denied("can't set the solve time", 'cara', `insert into progress (user_id, problem_id, done_at) values ('${U.cara}', 'two-sum', now())`);
await as('cara', `delete from progress where user_id = '${U.teja}'`);
ok("can't untick a friend", await sees('teja', 'teja'), 1);
await as('cara', `update profiles set display_name = 'x' where id = '${U.teja}'`);
ok("can't rename a friend", await val('teja', `select display_name from profiles where id = '${U.teja}'`), 'Teja');
await denied("can't change own username", 'cara', `update profiles set username = 'teja2'`);
await denied('blocked name refused', 'cara', `update profiles set display_name = 'Ad min'`);
const rename = async (who, name) => { const r = await as(who, `update profiles set display_name = '${name}' where id = '${U[who]}' returning display_name`); return r[0]?.display_name ?? r; };
for (const name of ['', '  ', '\u200b', '\u200b\u00a0\u200b', '\u3164', '\u2800', '\u2060', '\u00ad\u3000', '\t', '\u200c', '\u200d\u00a0\u200c']) ok(`a name nobody can see: ${JSON.stringify(name)}`, await rename('cara', name), 'error: Enter a name people can see.');
for (const [name, kept] of [['  Teja  ', 'Teja'], ['Ravi\u00a0Teja'], ['తేజ రెడ్డి'], ['Asha 🌸'], ['రాజ్\u200cకుమార్'], ['രാജന്\u200d'], ['Asha 👩\u200d💻'], ['R\u200bavi', 'Ravi'], ['Akshit Kumar']]) ok(`a name is kept: ${name}`, await rename('cara', name), kept ?? name);

// live channel
const topic = (n) => ({ topic: `progress:${U[n]}` });
await db.exec('truncate realtime.messages');
await as('teja', `insert into progress (user_id, problem_id) values ('${U.teja}', 'jump-game'), ('${U.teja}', '3sum')`);
await as('teja', `delete from progress where problem_id = '3sum'`);
const msgs = (await db.query('select topic, event, private, payload from realtime.messages order by id')).rows;
ok('one live message per statement', msgs.map((m) => [m.topic, m.private, Object.keys(m.payload)[0], Object.values(m.payload)[0].length]), [[`progress:${U.teja}`, true, 'add', 2], [`progress:${U.teja}`, true, 'del', 1]]);
ok('friend can join the channel', (await as('cara', 'select 1 from realtime.messages', topic('teja'))).length, 2);
ok('owner can join', (await as('teja', 'select 1 from realtime.messages', topic('teja'))).length, 2);
ok("stranger can't join", (await as('dev', 'select 1 from realtime.messages', topic('teja'))).length, 0);
ok('bad topic refused', (await as('dev', 'select 1 from realtime.messages', { topic: 'progress:x' })).length, 0);

// discover
const found = async (who, q = '') => (await as(who, `select username, kind from discover('${q}')`)).map((r) => r.username);
ok('old accounts stay unlisted, new ones are listed, never yourself', [(await found('dev')).sort(), (await found('cara')).includes('cara')], [['cara', 'eve'], false]);
await as('teja', `update profiles set discoverable = true where id = '${U.teja}'`);
await as('eve', `update profiles set discoverable = false where id = '${U.eve}'`);
ok('people can list and unlist themselves', (await found('dev')).sort(), ['cara', 'teja']);
ok('search', await found('dev', 'TEJ'), ['teja']);
ok('wildcards are literal', await found('dev', '%'), []);

// removing and blocking
await as('teja', `select remove_friend('${U.cara}')`);
ok('removed: ticks hidden again', [await sees('cara', 'teja'), await sees('teja', 'cara')], [0, 0]);
await as('teja', `select block_user('${U.dev}')`);
ok('blocked: cannot ask, same reply as unknown', await add('dev', 'teja'), 'unknown');
ok('blocked: hidden from Discover both ways', [(await found('dev')).includes('teja'), (await found('teja')).includes('dev')], [false, false]);
await as('teja', `select block_user('${U.pat}')`);
ok('blocking a friend ends it', await sees('pat', 'teja'), 0);
ok('blocked person is not told', (await as('pat', 'select * from my_people()')).length, 0);
await as('teja', `select unblock_user('${U.dev}')`);
ok('unblock lets them ask', await add('dev', 'teja'), 'sent');
ok('report', await val('dev', `select report_user('${U.teja}', 'spam')`), 'ok');
const nobody = '99999999-0000-4000-8000-000000000000';
ok('blocking or reporting someone whose account is gone', [await val('dev', `select block_user('${nobody}')`), await val('dev', `select report_user('${nobody}', 'spam')`), (await db.query('select count(*)::int as n from reports')).rows[0].n], ['', 'ok', 1]);

// someone who isn't listed in Discover: their name shows only once they accept
await db.exec(`insert into auth.users values ('${U.hana}', 'hana@dsa.tejam.tech'); insert into profiles (id, username, display_name, discoverable) values ('${U.hana}', 'hana', 'Hana Realname', false)`);
const shown = async (who, whom) => Object.values((await as(who, `select kind, display_name from my_people() where username = '${whom}'`))[0]);
await add('cara', 'hana');
ok('asked: the username only', await shown('cara', 'hana'), ['sent', 'hana']);
ok('they see who asks', await shown('hana', 'cara'), ['received', 'Akshit Kumar']);
await as('cara', `select block_user('${U.hana}')`);
ok('blocked by id: still', await shown('cara', 'hana'), ['blocked', 'hana']);
await as('cara', `select unblock_user('${U.hana}')`); await add('cara', 'hana'); await accept('hana', 'cara');
ok('friends: the name', await shown('cara', 'hana'), ['friend', 'Hana Realname']);

// limits
await db.exec(`insert into auth.users select gen_random_uuid(), 'u' || i || '@dsa.tejam.tech' from generate_series(1, 60) i;
  insert into profiles (id, username, display_name) select id, 'u_' || row_number() over (), 'U' from auth.users where email ~ '^u[0-9]';
  insert into friendships select least(id, '${U.eve}'), greatest(id, '${U.eve}'), id, now() from auth.users where email ~ '^u[0-9]' order by email limit 49;`);
ok('50 friends is the limit', await add('eve', 'cara'), 'full');
await db.exec(`insert into friendships values ('${U.cara}', '${U.eve}', '${U.cara}')`);
ok('full: cannot accept', await accept('eve', 'cara'), 'full');
ok('full: they cannot accept me', (await db.exec(`update friendships set requested_by = '${U.eve}' where a = '${U.cara}' and b = '${U.eve}'`), await accept('cara', 'eve')), 'their_full');
let last; for (let i = 0; i < 32; i++) last = await add('pat', `ghost_${i}`);
ok('30 requests a day', last, 'slow');

// recovery email, deleting an account
await db.exec(`insert into recovery_emails (user_id, email, code_hash) values ('${U.pat}', 'p@example.com', 'h')`);
ok('own recovery email readable', await val('pat', 'select email from recovery_emails'), 'p@example.com');
ok('not by others', (await as('teja', 'select email from recovery_emails')).length, 0);
await denied('code hash is private', 'pat', 'select code_hash from recovery_emails');
// error log
await denied('nobody signed in reads the error log', 'pat', 'select * from error_log');
await denied('or writes to it', 'pat', "insert into error_log (side, place, message) values ('app', 'x', 'y')");
await denied('or sees the bug list', 'pat', 'select * from private.bugs');
await db.exec(`insert into error_log (side, place, message, user_id, version) values ('app', 'a', 'failed after 12 s', '${U.pat}', 'v1'), ('app', 'a', 'failed after 40 s', '${U.teja}', 'v2'), ('app', 'b', 'other', null, 'v2')`);
ok('same bug is one row', (await db.query('select place, times::int, people::int from private.bugs')).rows, [{ place: 'a', times: 2, people: 2 }, { place: 'b', times: 1, people: 0 }]);
await db.exec(`delete from auth.users where id = '${U.teja}'`);
ok('deleting an account removes its error reports', (await db.query(`select count(*)::int n from error_log where user_id = '${U.teja}'`)).rows[0].n, 0);
ok('deleting an account removes its data', (await db.query(`select (select count(*) from progress where user_id = '${U.teja}')::int + (select count(*) from profiles where id = '${U.teja}')::int + (select count(*) from problem_marks where user_id = '${U.teja}')::int + (select count(*) from friendships where '${U.teja}' in (a, b))::int as n`)).rows[0].n, 0);

// how much the error log takes
const logRows = (n, side, at = 'now()') => db.exec(`insert into error_log (side, place, message, at) select '${side}', 'x', 'm', ${at} from generate_series(1, ${n})`);
const logged = async () => (await db.query('select side, count(*)::int as n from error_log group by 1 order by 1')).rows.map((r) => [r.side, r.n]);
await db.exec('truncate error_log');
await logRows(3300, 'app'); await logRows(1, 'server');
ok('3,000 rows a day from the app, the server still gets through', await logged(), [['app', 3000], ['server', 1]]);

// what the database does by itself: each job runs here once on old and new rows
const jobs = Object.fromEntries((await db.query('select jobname, schedule, command from cron.job')).rows.map((j) => [j.jobname, j]));
ok('the jobs', Object.keys(jobs).sort(), ['cron-history-cleanup', 'daily-cleanup', 'error-log-cleanup', 'leetcode-sync']);
ok('auto-tick every 5 minutes, still with its secret', [jobs['leetcode-sync'].schedule, /functions\/v1\/leetcode'.*x-sync-secret/s.test(jobs['leetcode-sync'].command)], ['*/5 * * * *', true]);
await logRows(2500, 'server', "now() - interval '2 days'"); await logRows(9, 'app', "now() - interval '31 days'");
await db.exec(jobs['error-log-cleanup'].command);
ok('error log: the newest 5,000 of the last 30 days', [(await logged()).reduce((n, r) => n + r[1], 0), (await db.query("select count(*)::int as n from error_log where at < now() - interval '30 days'")).rows[0].n], [5000, 0]);
await db.exec(`truncate recovery_emails; truncate private.hits;
  insert into recovery_emails (user_id, email, pending_email, code_hash, code_expires, code_tries) values
    ('${U.pat}', 'ok@x.com', null, null, null, 0), ('${U.cara}', 'ok2@x.com', 'typo@x.com', 'h', now() - interval '3 days', 2),
    ('${U.dev}', null, 'never@x.com', 'h', now() - interval '3 days', 0), ('${U.eve}', null, 'fresh@x.com', 'h', now() + interval '10 minutes', 0), ('${U.hana}', null, 'today@x.com', 'h', now() - interval '5 hours', 0);
  insert into private.hits (kind, key, at) values ('x', 'old', now() - interval '3 days'), ('x', 'new', now());
  insert into cron.job_run_details values (1, now() - interval '8 days', now() - interval '8 days'), (1, now() - interval '9 days', null), (1, now(), now());`);
await db.exec(jobs['daily-cleanup'].command); await db.exec(jobs['cron-history-cleanup'].command);
ok('addresses nobody confirmed go after a day, confirmed ones stay', (await db.query('select email, pending_email from recovery_emails order by user_id')).rows.map(Object.values), [['ok@x.com', null], ['ok2@x.com', null], [null, 'fresh@x.com'], [null, 'today@x.com']]);
ok('used-up limits and job history', [(await db.query('select key from private.hits')).rows.length, (await db.query('select 1 from cron.job_run_details')).rows.length], [1, 1]);

// the functions deployed before a migration keep working after it
const server = (sql) => db.transaction(async (tx) => { await tx.exec('set local role service_role'); return Object.values((await tx.query(sql)).rows[0])[0]; }).catch((e) => e.message);
ok('take_hit with its four arguments', [await server(`select take_hit('t', 'k', 1, 60)`), await server(`select take_hit('t', 'k', 1, 60)`)], [true, false]);
const migration = fs.readFileSync(new URL('../supabase/migrations/20261227_limits_and_cleanup.sql', import.meta.url), 'utf8');
ok('running it again, after it stopped half way, is fine', await db.exec(migration).then(() => 'ok', (e) => e.message), 'ok');
ok('no problem list: stops with a reason', await db.transaction(async (tx) => { await tx.exec('truncate problems cascade'); await tx.exec(migration); }).catch((e) => e.message.slice(0, 25)), 'public.problems is empty.');
await db.close();

// a new Supabase project hands out no rights by itself: what the app reads and writes there (functions.test.mjs does the server's part)
const fresh = await makeDb({ oldRights: false });
await fresh.exec(`insert into auth.users values ('${U.teja}', 'teja@dsa.tejam.tech'); insert into profiles (id, username, display_name) values ('${U.teja}', 'teja', 'Teja');`);
for (const sql of ['select id, username, display_name, discoverable, created_at from profiles', `update profiles set display_name = 'T' where id = '${U.teja}'`, 'select user_id, problem_id, done_at from progress',
  `insert into progress (user_id, problem_id) values ('${U.teja}', 'two-sum')`, 'delete from progress', `insert into problem_marks (user_id, problem_id, note) values ('${U.teja}', 'two-sum', 'x')`, 'update problem_marks set stage = 1', 'select * from problem_marks', 'delete from problem_marks',
  'select * from leetcode_links', 'select * from gfg_links', 'select email, pending_email from recovery_emails', 'select * from my_people()', 'select * from discover()', "select add_friend('nobody')"]) {
  ok(`new project: ${sql}`, await fresh.transaction(async (tx) => { await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.teja, email: 'teja@dsa.tejam.tech' })]); await tx.exec('set local role authenticated'); await tx.query(sql); return 'ok'; }).catch((e) => e.message), 'ok');
}

console.log(`database rules: ${good} checks passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
