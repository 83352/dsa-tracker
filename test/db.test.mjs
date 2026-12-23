// Database rules test. Runs schema.sql + the public migration on an in-memory Postgres (PGlite) with small
// stand-ins for Supabase's auth, realtime, cron and net schemas. Never touches the live database.
// Usage: npm i --no-save @electric-sql/pglite (anywhere on the module path), then: node test/db.test.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(process.env.PGLITE_DIR ? `${process.env.PGLITE_DIR}/x.js` : import.meta.url);
const { PGlite } = await import(new URL(`file:///${req.resolve('@electric-sql/pglite').replace(/\\/g, '/')}`));
const db = new PGlite();
const U = Object.fromEntries(['teja', 'pat', 'cara', 'dev', 'eve'].map((n, i) => [n, `0000000${i + 1}-0000-4000-8000-000000000000`]));

await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema realtime; create schema cron; create schema extensions;
  create table auth.users (id uuid primary key, email text);
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create table realtime.messages (id serial, topic text, extension text, payload jsonb, event text, private boolean);
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
    $$ insert into realtime.messages (topic, extension, payload, event, private) values ($3, 'broadcast', $1, $2, $4) $$;
  create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
  grant usage on schema auth, realtime, public to anon, authenticated, service_role;
  grant select on realtime.messages to authenticated;
  create publication supabase_realtime;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  insert into auth.users values ('${U.teja}', 'teja@dsa.tejam.tech'), ('${U.pat}', 'pat@dsa.tejam.tech');
`);
const base = fs.readFileSync('supabase/schema.sql', 'utf8').split('-- DSA Mates')[0].replace(/^create extension.*$/gm, '');
await db.exec(base);
await db.exec(`insert into profiles (id, display_name) values ('${U.teja}', 'Teja'), ('${U.pat}', 'Pat');
  insert into progress (user_id, problem_id) values ('${U.teja}', 'two-sum'), ('${U.pat}', 'two-sum'), ('${U.pat}', 'jump-game');`);
await db.exec(fs.readFileSync('supabase/migrations/20261222_public.sql', 'utf8').replace('--@@problems@@', fs.readFileSync('supabase/problems.sql', 'utf8')));
await db.exec(fs.readFileSync('supabase/migrations/20261223_marks.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261224_listed_by_default.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261225_old_site_gone.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261226_error_log.sql', 'utf8'));

let bad = 0;
const ok = (name, got, want) => {
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (!same) bad++;
  console.log(`${same ? 'ok  ' : 'FAIL'} ${name}${same ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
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
ok('real names pass', await as('cara', `update profiles set display_name = 'Akshit Kumar' where id = '${U.cara}'`), []);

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

console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
