// A stand-in for Supabase on this computer, so the real site can be tested from end to end: the project's real SQL
// (db.mjs), its real Edge Functions, and just enough of the Auth, REST and Realtime protocols for the real supabase-js.
// It serves the built site too. LeetCode, GeeksforGeeks, Turnstile and Resend are faked below, so nothing leaves the machine.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { WebSocketServer } from 'ws';
import { makeDb } from './db.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url)), SERVER = process.env.SERVER_DIR || REPO; // see db.mjs
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml' };
const PUBLIC_KEY = 'sb_publishable_test', SECRET_KEY = 'sb_secret_test';
// Headers a browser or this test server adds by itself.
const BROWSER = /^(host|connection|content-length|origin|referer|user-agent|accept|accept-(language|encoding)|sec-.*|cookie|priority|pragma|cache-control|transfer-encoding|cf-connecting-ip|x-sync-secret)$/;

// Give it another build with SITE_DIR, another server version with SERVER_DIR: the two are never updated at the same moment.
export async function start({ root = process.env.SITE_DIR || path.join(REPO, 'dist'), oldRights } = {}) {
  const db = await makeDb({ oldRights });
  await db.exec(`update app_config set value = '1000' where key = 'signup_cap'; insert into app_config values ('sync_secret', 'cron') on conflict (key) do update set value = 'cron'`);
  const people = new Map();   // user id -> { id, email, password }
  const sessions = new Map(); // session id -> { user, refresh, parent }: the refresh token that counts, and the one before it
  const otps = new Map();     // hashed reset token -> user id
  const key = randomBytes(16);
  // solves: LeetCode or GfG username -> [[slug, unix time]], null = the list isn't given, a number = that HTTP status instead;
  // or a promise of one of these. hangs: usernames and hosts that never answer. visits: every outside address asked for.
  const s = { db, log: [], mails: [], solves: {}, hangs: new Set(), visits: [] };

  // ---------- people and their sessions ----------
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = (text) => createHmac('sha256', key).update(text).digest('base64url');
  const pub = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
  let minted = 0, expired = 0;
  function mint(user, sid = randomUUID(), used) {
    const now = Math.floor(Date.now() / 1000), old = sessions.get(sid), again = old && used === old.parent; // its answer got lost: the same one once more, as Supabase does
    const refresh = again ? old.refresh : randomBytes(9).toString('base64url');
    if (!again) sessions.set(sid, { user: user.id, refresh, parent: used });
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: sid, n: ++minted })}`;
    return { access_token: `${body}.${sign(body)}`, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: pub(user) };
  }
  // Who a request speaks for.
  function whois(headers) {
    const token = (headers.authorization || '').replace(/^Bearer /i, '') || headers.apikey || '';
    if (token === SECRET_KEY) return { role: 'service_role', claims: { role: 'service_role' } };
    if (!token.startsWith('ey')) return { role: 'anon', claims: { role: 'anon' } };
    const [h, p, sig] = token.split('.');
    if (sign(`${h}.${p}`) !== sig) return { error: [401, { code: 'PGRST301', message: 'JWT invalid' }] };
    const claims = JSON.parse(Buffer.from(p, 'base64url'));
    if (claims.exp <= Date.now() / 1000 || claims.n <= expired) return { error: [401, { code: 'PGRST303', message: 'JWT expired' }], claims };
    return { role: 'authenticated', claims };
  }
  let serial = 0;
  s.person = async (name = 'Asha', { listed = true } = {}) => {
    const username = `${name.toLowerCase().replace(/[^a-z0-9]/g, '')}_${++serial}`;
    const u = { id: randomUUID(), email: `${username}@dsa.tejam.tech`, password: `password-${serial}` };
    people.set(u.id, u);
    await db.query('insert into auth.users values ($1, $2)', [u.id, u.email]);
    await db.query('insert into profiles (id, username, display_name, discoverable) values ($1, $2, $3, $4)', [u.id, username, name, listed]);
    return Object.assign(u, { username, name });
  };
  s.befriend = (x, y) => db.query('insert into friendships (a, b, requested_by, accepted_at) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, now())', [x.id, y.id]);
  s.solve = async (who, ...ids) => { await db.query('insert into progress (user_id, problem_id) select $1, unnest($2::text[])', [who.id, ids]); await relay(); };
  s.unsolve = async (who, ...ids) => { await db.query('delete from progress where user_id = $1 and problem_id = any($2)', [who.id, ids]); await relay(); };
  s.ticks = async (who) => (await db.query('select problem_id from progress where user_id = $1 order by 1', [who.id])).rows.map((r) => r.problem_id);
  s.marks = async (who) => Object.fromEntries((await db.query('select problem_id, note, revisit_on::text, stage from problem_marks where user_id = $1', [who.id])).rows.map(({ problem_id, ...m }) => [problem_id, m]));
  s.note = (who, id, note) => db.query('insert into problem_marks (user_id, problem_id, note) values ($1, $2, $3) on conflict (user_id, problem_id) do update set note = excluded.note', [who.id, id, note]); // as another device would
  s.signIn = (who) => mint(people.get(who.id)); // a ready session, to open a window already signed in
  s.sessions = (who) => [...sessions.values()].filter((x) => x.user === who.id).length;
  s.endSessions = (who) => { for (const [sid, x] of sessions) if (x.user === who.id) sessions.delete(sid); };

  // Run something in the database as somebody, the way PostgREST does.
  const as = (who, run, topic = '') => db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`, [JSON.stringify(who.claims), topic]);
    await tx.exec(`set local role ${who.role}`);
    return run(tx);
  });

  // ---------- REST: the part of PostgREST the app and the functions use ----------
  const q = (name) => `"${String(name).replace(/"/g, '')}"`;
  const pk = new Map((await db.query(`select c.relname as t, array_agg(a.attname::text) as cols from pg_index i join pg_class c on c.oid = i.indrelid join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indisprimary and c.relnamespace = 'public'::regnamespace group by 1`)).rows.map((r) => [r.t, r.cols]));
  function where(params, args) {
    const out = [];
    for (const [k, v] of params) {
      if (['select', 'columns', 'on_conflict'].includes(k)) continue;
      const [, op, rest] = v.match(/^(eq|in|is)\.(.*)$/s) || [];
      if (!op || (op === 'is' && rest !== 'null')) throw new Error(`the test server doesn't know the filter ${k}=${v}`);
      if (op === 'is') { out.push(`t.${q(k)} is null`); continue; }
      args.push(op === 'eq' ? rest : rest.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')));
      out.push(op === 'eq' ? `t.${q(k)} = $${args.length}` : `t.${q(k)}::text = any($${args.length}::text[])`);
    }
    return out.length ? ` where ${out.join(' and ')}` : '';
  }
  const list = (sel) => (!sel || sel === '*' ? 't.*' : sel.split(',').map((c) => `t.${q(c)}`).join(', '));
  async function rest(req, url, body) {
    const who = whois(req.headers);
    if (who.error) return who.error;
    const [, , , table, fn] = url.pathname.split('/');
    const params = [...url.searchParams], cols = list(url.searchParams.get('select')), prefer = String(req.headers.prefer || '');
    const one = (rows) => (!String(req.headers.accept).includes('vnd.pgrst.object') ? [200, rows] : rows.length === 1 ? [200, rows[0]] : [406, { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object', details: `The result contains ${rows.length} rows` }]);
    try {
      return await as(who, async (tx) => {
        const rows = async (sql, args) => JSON.parse((await tx.query(`with t as (${sql}) select coalesce(json_agg(t), '[]')::text as j from t`, args)).rows[0].j);
        if (table === 'rpc') {
          const { rows: [f] } = await tx.query(`select proretset as set, prorettype::regtype::text as type, proargnames as names, proargtypes::regtype[]::text[] as types from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`, [fn]);
          if (!f) return [404, { code: 'PGRST202', message: `Could not find the function public.${fn}` }];
          const names = Object.keys(body), args = names.map((n) => body[n]);
          const call = `public.${q(fn)}(${names.map((n, i) => `${q(n)} => $${i + 1}::${f.types[f.names.indexOf(n)]}`).join(', ')})`;
          if (f.set) return [200, await rows(`select * from ${call}`, args)];
          const out = (await tx.query(`select ${f.type === 'void' ? `${call}::text` : `to_json(${call})`} as v`, args)).rows[0].v;
          return f.type === 'void' ? [204] : [200, out];
        }
        const args = [];
        if (req.method === 'GET') return one(await rows(`select ${cols} from public.${q(table)} t${where(params, args)}`, args));
        if (req.method === 'HEAD') return [200, null, { 'content-range': `*/${(await tx.query(`select count(*)::int as n from public.${q(table)} t${where(params, args)}`, args)).rows[0].n}` }];
        const answer = async (sql) => {
          if (prefer.includes('return=representation')) return one(JSON.parse((await tx.query(`with t as (${sql} returning t.*) select coalesce(json_agg(x), '[]')::text as j from (select ${cols} from t) x`, args)).rows[0].j));
          await tx.query(sql, args);
          return [req.method === 'POST' ? 201 : 204];
        };
        if (req.method === 'DELETE') return answer(`delete from public.${q(table)} t${where(params, args)}`);
        if (req.method === 'PATCH') {
          args.push(JSON.stringify(body));
          return answer(`update public.${q(table)} t set ${Object.keys(body).map((k) => `${q(k)} = r.${q(k)}`).join(', ')} from json_populate_record(null::public.${q(table)}, $1::json) r${where(params, args)}`);
        }
        const all = [body].flat(), names = [...new Set(all.flatMap(Object.keys))];
        const clash = (url.searchParams.get('on_conflict')?.split(',') || pk.get(table)).map(q).join(', ');
        const onClash = prefer.includes('resolution=ignore') ? ` on conflict (${clash}) do nothing` : prefer.includes('resolution=merge') ? ` on conflict (${clash}) do update set ${names.map((c) => `${q(c)} = excluded.${q(c)}`).join(', ')}` : '';
        args.push(JSON.stringify(all));
        return answer(`insert into public.${q(table)} as t (${names.map(q).join(', ')}) select ${names.map((c) => `r.${q(c)}`).join(', ')} from json_populate_recordset(null::public.${q(table)}, $1::json) r${onClash}`);
      });
    } catch (e) {
      if (!e.code) throw e;
      const status = { 42501: who.role === 'anon' ? 401 : 403, 23505: 409, 23503: 409, '42P01': 404 }[e.code] || 400;
      return [status, { code: e.code, message: e.message, details: e.detail || null, hint: e.hint || null }];
    }
  }

  // ---------- Auth ----------
  async function auth(req, url, body) {
    const p = url.pathname.replace('/auth/v1/', ''), by = whois(req.headers);
    const no = (status, code, msg) => [status, { code, error_code: code, message: msg, msg }, { 'x-supabase-api-version': '2024-01-01' }];
    if (p === 'token' && url.searchParams.get('grant_type') === 'password') {
      const u = [...people.values()].find((x) => x.email === body.email && x.password === body.password);
      return u ? [200, mint(u)] : no(400, 'invalid_credentials', 'Invalid login credentials');
    }
    if (p === 'token') {
      const found = [...sessions].find(([, x]) => [x.refresh, x.parent].includes(body.refresh_token));
      return found ? [200, mint(people.get(found[1].user), found[0], body.refresh_token)] : no(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    }
    if (p === 'logout') {
      const scope = url.searchParams.get('scope') || 'global', { sub, session_id: own } = by.claims;
      if (!own) return no(401, 'no_authorization', 'This endpoint requires a Bearer token');
      for (const [sid, x] of sessions) if (x.user === sub && (scope === 'global' || (scope === 'local') === (sid === own))) sessions.delete(sid);
      return [204];
    }
    if (p === 'verify') {
      const id = otps.get(body.token_hash); otps.delete(body.token_hash);
      return id ? [200, mint(people.get(id))] : no(403, 'otp_expired', 'Email link is invalid or has expired');
    }
    if (p === 'user') {
      const u = by.role === 'authenticated' && sessions.has(by.claims.session_id) && people.get(by.claims.sub);
      if (!u) return no(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
      if (req.method === 'PUT' && body.password) u.password = body.password;
      return [200, pub(u)];
    }
    if (by.role !== 'service_role') return no(403, 'not_admin', 'User not allowed');
    const known = [...people.values()].find((x) => x.email === body.email);
    if (p === 'admin/users') {
      if (known) return no(422, 'email_exists', 'A user with this email address has already been registered');
      const u = { id: randomUUID(), email: body.email, password: body.password };
      people.set(u.id, u); await db.query('insert into auth.users values ($1, $2)', [u.id, u.email]);
      return [200, pub(u)];
    }
    if (p === 'admin/generate_link') {
      if (!known) return no(404, 'user_not_found', 'User not found');
      const hashed_token = randomBytes(12).toString('hex'); otps.set(hashed_token, known.id);
      return [200, { ...pub(known), action_link: '', email_otp: '', hashed_token, redirect_to: '', verification_type: 'recovery' }];
    }
    if (p.startsWith('admin/users/')) {
      const id = p.slice('admin/users/'.length);
      if (!people.has(id)) return no(404, 'user_not_found', 'User not found');
      if (req.method === 'GET') return [200, pub(people.get(id))];
      s.endSessions({ id }); people.delete(id); await db.query('delete from auth.users where id = $1', [id]);
      return [200, {}];
    }
    return no(404, 'not_found', `the test server has no ${req.method} ${url.pathname}`);
  }

  // ---------- Realtime: join, leave, heartbeat, and the broadcasts the database triggers send ----------
  const sockets = new Set();
  async function relay() {
    const { rows } = await db.query('delete from realtime.messages returning id, topic, event, payload');
    for (const m of rows.sort((x, y) => x.id - y.id)) for (const c of sockets) for (const [topic, join] of c.joined) {
      if (topic === `realtime:${m.topic}`) c.ws.send(JSON.stringify([join, null, topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload }]));
    }
  }
  s.drop = (who) => { for (const c of sockets) if (c.who === who.id) c.ws.terminate(); }; // the live connection breaks, the browser may reconnect
  const joins = [];
  s.joins = (who) => joins.filter((t) => t === `realtime:progress:${who.id}`).length;
  s.listeners = (who) => [...sockets].filter((c) => c.joined.has(`realtime:progress:${who.id}`)).length;
  function socket(ws) {
    const c = { ws, joined: new Map() };
    sockets.add(c);
    ws.on('close', () => sockets.delete(c));
    ws.on('message', async (raw) => {
      const [join, ref, topic, event, payload] = JSON.parse(raw);
      const reply = (status, response = {}) => ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status, response }]));
      if (event === 'heartbeat') return reply('ok');
      if (event === 'phx_leave') { c.joined.delete(topic); return reply('ok'); }
      if (event !== 'phx_join') return;
      const who = whois({ authorization: `Bearer ${payload.access_token || ''}` });
      c.who = who.claims?.sub;
      const stop = await rule(c.who, 'JOIN', topic, 'before');
      if (stop?.cut) return ws.terminate();
      if (stop) return reply('error', { reason: 'refused by the test' });
      const may = who.role && await as(who, async (tx) => (await tx.query('select private.can_watch(realtime.topic()) as ok')).rows[0].ok, topic.replace('realtime:', '')).catch(() => false);
      if (!may) return reply('error', { reason: 'Unauthorized: You do not have permissions to read from this Channel topic' });
      c.joined.set(topic, join); joins.push(topic);
      reply('ok', { postgres_changes: [] });
    });
  }

  // ---------- the outside world ----------
  async function outside(url, o) {
    const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
    const { hostname } = new URL(url), { query = '', variables, handle = variables?.u } = typeof o.body === 'string' ? JSON.parse(o.body) : {};
    s.visits.push(hostname);
    if (s.hangs.has(hostname) || s.hangs.has(handle)) return new Promise((_, no) => o.signal?.addEventListener('abort', () => no(o.signal.reason)));
    if (url.includes('turnstile')) return json({ success: o.body.get('response') !== 'a robot' });
    if (url.includes('resend')) { s.mails.push(JSON.parse(o.body)); return json({}); }
    if (url.includes('problems.json')) return json(JSON.parse(fs.readFileSync(path.join(SERVER, 'data/problems.json'), 'utf8')));
    const username = Object.keys(s.solves).find((n) => n.toLowerCase() === handle.toLowerCase()); // both sites ignore upper and lower case
    if (query.includes('matchedUser')) return json({ data: { matchedUser: username ? { username } : null } });
    const solved = await s.solves[username];
    if (typeof solved === 'number') return json({}, solved);
    if (typeof solved === 'string') return new Response(solved); // not what was asked for
    if (url.includes('leetcode.com')) return json({ data: { recentAcSubmissionList: solved?.map(([titleSlug, timestamp]) => ({ titleSlug, timestamp })) ?? null } });
    if (url.includes('geeksforgeeks')) return solved ? json({ status: 'success', result: { Easy: Object.fromEntries(solved.map(([slug, t], i) => [i, { slug, user_subtime: new Date((t + 19800) * 1000).toISOString().slice(0, 19).replace('T', ' ') }])) } }) : json({}, 406);
    throw new Error(`the test server has no answer for ${url}`);
  }

  // ---------- Edge Functions: the real code, bundled with the site's own supabase-js ----------
  const handlers = {};
  async function loadFunctions(base) {
    const env = s.env = { SUPABASE_URL: base, SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET_KEY }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUBLIC_KEY }), TURNSTILE_SECRET: 'x', RESEND_API_KEY: 'x' };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-fn-'));
    const names = fs.readdirSync(path.join(SERVER, 'supabase/functions')).filter((n) => !n.startsWith('_'));
    const lib = path.join(REPO, 'vendor', fs.readdirSync(path.join(REPO, 'vendor')).find((f) => f.startsWith('supabase-js')));
    await Promise.all(names.map((n) => esbuild.build({
      entryPoints: [path.join(SERVER, `supabase/functions/${n}/index.ts`)], bundle: true, format: 'esm', platform: 'node', outfile: path.join(dir, `${n}.mjs`), logLevel: 'error',
      plugins: [{ name: 'lib', setup(b) { b.onResolve({ filter: /^npm:@supabase\/supabase-js/ }, () => ({ path: lib })); } }],
    })));
    const real = globalThis.fetch;
    globalThis.fetch = (u, o = {}) => (String(u?.url || u).startsWith(base) ? real(u, o) : outside(String(u?.url || u), o));
    for (const n of names) {
      globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handlers[n] = h; } };
      await import(pathToFileURL(path.join(dir, `${n}.mjs`)).href);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  s.cron = () => handlers.leetcode(new Request('http://x', { method: 'POST', headers: { 'x-sync-secret': 'cron' }, body: '{"action":"sync"}' })).then((r) => r.json());

  // ---------- trouble on request, for one person's requests ----------
  // hold: answers wait. 'before' = the server hasn't acted yet, 'after' = it has. fail: answers with this instead.
  // cut: no answer at all, as without a connection. Each returns a function that ends the trouble (.rule.hits counts).
  let rules = [];
  const add = (r) => { rules.push(Object.assign(r, { hits: 0 })); return Object.assign(() => { rules = rules.filter((x) => x !== r); r.go?.(); }, { rule: r }); };
  s.hold = (who, method, path, when = 'after') => { const r = { who: who.id, method, path, when }; r.until = new Promise((go) => { r.go = go; }); return add(r); };
  s.fail = (who, method, path, status, body = {}) => add({ who: who.id, method, path, when: 'before', status, body });
  s.cut = (who) => { for (const c of sockets) if (c.who === who.id) c.ws.terminate(); return add({ who: who.id, when: 'before', cut: true }); };
  s.mend = (who) => { const mine = rules.filter((r) => r.who === who.id); rules = rules.filter((r) => r.who !== who.id); for (const r of mine) r.go?.(); };
  async function rule(who, method, path, when) {
    const seen = new Set(), next = () => rules.find((r) => !seen.has(r) && r.who === who && r.when === when && (r.cut || (r.method === method && r.path.test(path))));
    for (let r; (r = next()); seen.add(r)) { r.hits++; await r.until; if (r.status || r.cut) return r; } // looked up again each time: the rules can change while one waits
    return null;
  }

  // ---------- the server ----------
  let headers = {};
  const sites = new Map(); // port -> an address of its own, from s.site()
  const answer = async (req, res) => {
    const url = new URL(req.url, 'http://x'), site = sites.get(req.socket.localPort);
    if (site?.down || site?.lost?.test(url.pathname)) return req.socket.destroy();
    if (site?.gone?.test(url.pathname)) { res.writeHead(404); return res.end(); }
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] }); return res.end(); }
    const end = (status, body = null, extra = {}) => { res.writeHead(status, { ...(body === null ? {} : { 'content-type': 'application/json' }), 'access-control-allow-origin': '*', ...extra }); res.end(body === null || req.method === 'HEAD' ? undefined : JSON.stringify(body)); };
    try {
      if (/^\/(rest|auth|functions)\/v1\//.test(url.pathname)) {
        let text = ''; for await (const c of req) text += c;
        const body = text ? JSON.parse(text) : {}, full = decodeURIComponent(url.pathname + url.search);
        const by = whois(req.headers), entry = { method: req.method, path: full, role: by.role || 'expired', who: by.claims?.sub }; s.log.push(entry);
        // signing in and renewing a session carry no token yet
        if (url.pathname.endsWith('/token')) entry.who = body.refresh_token ? [...sessions.values()].find((x) => [x.refresh, x.parent].includes(body.refresh_token))?.user : [...people.values()].find((x) => x.email === body.email)?.id;
        const stop = await rule(entry.who, req.method, full, 'before');
        if (stop?.cut) return req.socket.destroy();
        let out;
        if (stop) out = [stop.status, stop.body];
        else if (url.pathname.startsWith('/functions/')) {
          const r = await handlers[url.pathname.split('/')[3]](new Request(`http://x${req.url}`, { method: req.method, headers: { 'cf-connecting-ip': '10.0.0.1', ...req.headers }, body: text || undefined }));
          // On the live site the functions are on another host, where the browser asks first whether it may send these.
          const allowed = r.headers.get('access-control-allow-headers'), odd = Object.keys(req.headers).filter((h) => !BROWSER.test(h) && !allowed.includes(h));
          if (odd.length) throw new Error(`the function doesn't allow the header ${odd}`);
          out = [r.status, await r.json().catch(() => null), { 'access-control-allow-origin': r.headers.get('access-control-allow-origin') }];
        } else out = url.pathname.startsWith('/auth/') ? await auth(req, url, body) : await rest(req, url, body);
        entry.status = out[0];
        if (req.method !== 'GET') await relay();
        await rule(entry.who, req.method, full, 'after');
        return end(...out);
      }
      if (url.pathname === '/config.js') { res.writeHead(200, { ...headers, 'content-type': TYPES.js }); return res.end(fs.readFileSync(path.join(site?.root ?? root, 'config.js'), 'utf8').replace(/https:\/\/\w+\.supabase\.co/, s.url).replace(/sb_publishable_\w+/, PUBLIC_KEY)); }
      const file = path.join(site?.root ?? root, url.pathname === '/' ? 'index.html' : url.pathname);
      if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { ...headers, 'content-type': TYPES[path.extname(file).slice(1)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch (e) { console.error('test server:', req.method, req.url, e); if (!res.headersSent) end(500, { message: String(e.message) }); }
  };
  const server = http.createServer(answer);
  const wss = new WebSocketServer({ server, path: '/realtime/v1/websocket' });
  wss.on('connection', socket);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const host = `127.0.0.1:${server.address().port}`;
  s.url = `http://${host}`;
  // the live site's own headers, with this server in the place of the Supabase project
  headers = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(REPO, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key, h.value.replace(/https:\/\/\w+\.supabase\.co/, s.url).replace(/wss:\/\/\w+\.supabase\.co/, `ws://${host}`)]));
  await loadFunctions(s.url);
  s.expireTokens = () => { expired = minted; };
  // The site at an address of its own, as on the live site. Its files can be replaced (root), get lost on the way or be gone (lost, gone: a pattern) or all stop coming (down).
  s.site = async (dir = root) => {
    const own = http.createServer(answer); await new Promise((ok) => own.listen(0, '127.0.0.1', ok));
    const { port } = own.address(), site = { root: dir, url: `http://127.0.0.1:${port}`, stop: () => { own.closeAllConnections(); own.close(); } };
    sites.set(port, site); return site;
  };
  s.stop = async () => { for (const x of sites.values()) x.stop(); for (const c of sockets) c.ws.terminate(); wss.close(); server.closeAllConnections(); server.close(); await db.close(); };
  return s;
}
