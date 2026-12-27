// Auto-tick from LeetCode and GeeksforGeeks (Edge Function "leetcode", verify_jwt off).
// POST {action:"link", site?, username}  (member) check the user exists on that site, save it, sync now.
// POST {action:"unlink", site?}          (member) stop syncing that site.
// POST {action:"sync"}                   (member) sync the caller's own accounts, at most once a minute;
//                                        with the x-sync-secret header (pg_cron, every 5 min): a batch of the
//                                        longest-waiting accounts of people who used the app in the last 14 days.
//   site is "leetcode" (default) or "gfg".
// Sync reads public solves (LeetCode: last 20 accepted; GfG: every solved problem, no login on either) and ticks
// the ones on a sheet and newer than the stored watermark, so a problem you untick never comes back by itself.
// Code360 is not here: its solved list is private to the signed-in owner.
import { caller, limit, must, OURS, record, Refused, serve, SITE, text } from '../_shared/kit.ts';

const SITE_DATA = `${SITE}/data/problems.json`;
const BATCH = 25; // accounts per site per background run

type Site = 'leetcode' | 'gfg';
type Link = { user_id: string; username: string; watermark: number | null; checked_at: string | null };
type Solve = { slug: string; at: number }; // at = unix seconds

// Problem slug on each site -> sheet ids it ticks. A GfG problem can stand in for more than one row.
type Lookup = Record<Site, Map<string, string[]>>;
let lookup: Promise<Lookup> | null = null; // kept while this worker lives
const sheetLookup = () => (lookup ??= loadLookup().catch((e) => { lookup = null; throw e; }));
async function loadLookup() {
  const data = await fetch(SITE_DATA, { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!data?.sheets) throw new Error('the problem list did not load');
  const out: Lookup = { leetcode: new Map(), gfg: new Map() };
  const put = (m: Map<string, string[]>, slug: string, id: string) => {
    const ids = m.get(slug) ?? [];
    if (!ids.includes(id)) m.set(slug, [...ids, id]);
  };
  for (const s of data.sheets) for (const r of s.rows) {
    const id = String(r[0]);
    if (!id.startsWith('tuf-')) put(out.leetcode, id, id);
    const gfg = r[7]?.[0] === 'GfG' && String(r[7][1]).match(/\/problems\/([^/]+)/)?.[1];
    if (gfg) put(out.gfg, gfg, id);
    const renamed = r[7]?.[0] === 'LeetCode' && String(r[7][1]).match(/\/problems\/([^/]+)/)?.[1]; // LeetCode's new name for it
    if (renamed) put(out.leetcode, renamed, id);
  }
  return out;
}

// Why a check failed, for people to read. Our own errors are written for them, those of fetch or the JSON parser are not.
function reason(name: string, e: Error) {
  if (e.constructor === Error && e.message) return e.message;
  console.error(name, e);
  return `${name} didn't answer properly`;
}

async function leetcode(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com', 'User-Agent': 'Mozilla/5.0 (dsa-tracker sync)' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`LeetCode answered ${res.status}`);
  const body = await res.json();
  if (body.errors?.length) throw new Error(text(body.errors[0].message));
  return body.data;
}

// GfG usernames are case-insensitive and its times are IST without an offset.
async function gfgSolves(handle: string): Promise<Solve[] | null> {
  const res = await fetch('https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (dsa-tracker sync)' },
    body: JSON.stringify({ handle, requestType: '', year: '', month: '' }), signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 406) return null; // no such user
  if (!res.ok) throw new Error(`GeeksforGeeks answered ${res.status}`);
  const body = await res.json();
  if (body.status !== 'success') throw new Error(text(body.message));
  const groups = Object.values(body.result ?? {}) as Record<string, { slug: string; user_subtime: string }>[];
  return groups.flatMap((g) => Object.values(g))
    .map((s) => ({ slug: s.slug, at: Math.floor(Date.parse(`${String(s.user_subtime).replace(' ', 'T')}+05:30`) / 1000) }));
}

const SITES: Record<Site, {
  name: string; table: string; username: RegExp;
  find: (u: string) => Promise<string | null>; solves: (u: string) => Promise<Solve[]>;
}> = {
  leetcode: {
    name: 'LeetCode', table: 'leetcode_links', username: /^[A-Za-z0-9_-]{1,40}$/,
    find: async (u) => (await leetcode('query($u:String!){matchedUser(username:$u){username}}', { u })
      .catch((e) => { if (/does not exist/i.test(e.message)) return {}; throw e; })).matchedUser?.username ?? null,
    async solves(u) {
      const { recentAcSubmissionList: list } = await leetcode('query($u:String!,$n:Int!){recentAcSubmissionList(username:$u,limit:$n){titleSlug timestamp}}', { u, n: 20 });
      if (!list && !(await this.find(u))) throw new Error(`no LeetCode user called “${u}”`); // renamed or deleted there
      return (list ?? []).map((s: { titleSlug: string; timestamp: string }) => ({ slug: s.titleSlug, at: Number(s.timestamp) }));
    },
  },
  gfg: {
    name: 'GeeksforGeeks', table: 'gfg_links', username: /^[A-Za-z0-9_.-]{1,60}$/,
    find: async (u) => ((await gfgSolves(u)) ? u : null),
    solves: async (u) => {
      const list = await gfgSolves(u);
      if (!list) throw new Error(`no GeeksforGeeks user called “${u}”`);
      return list;
    },
  },
};

serve(async (c) => {
  const { req, body, reply, admin } = c;
  const action = text(body.action) || 'sync';
  const site = (text(body.site) || 'leetcode') as Site;
  if (!Object.hasOwn(SITES, site)) return reply(400, { error: 'Unknown site.' });
  const me = (await caller(c))?.id ?? null;

  async function syncOne(from: Site, link: Link, minGapMs: number) {
    const base = { user_id: link.user_id, site: from };
    if (link.checked_at && Date.now() - Date.parse(link.checked_at) < minGapMs) return { ...base, skipped: true, added: [] as string[] };
    const { name, table } = SITES[from];
    // Takes its turn first: of several checks at the same moment one goes on, and one that fails or hangs goes to the back of
    // the queue. Reads the watermark as it is now.
    const turn = admin.from(table).update({ checked_at: new Date().toISOString() }).eq('user_id', link.user_id).eq('username', link.username);
    const { data: now } = must(await (link.checked_at ? turn.eq('checked_at', link.checked_at) : turn.is('checked_at', null)).select('watermark').maybeSingle());
    if (!now) return { ...base, skipped: true, added: [] as string[] }; // taken, renamed or disconnected in the meantime
    const sent = await SITES[from].solves(link.username).catch((e) => { throw new Refused(502, reason(name, e)); });
    // A time that makes no sense, or lies in the future, must not move the watermark: nothing would tick after that.
    const list = sent.filter((s) => s.at < Date.now() / 1000 + 86_400);
    if (sent.length && !list.length) throw new Refused(502, `${name} sent times we can't read`);
    const ids = (await sheetLookup())[from];
    const mark = now.watermark ?? 0;
    const rows = new Map<string, string>();
    for (const s of list) {
      if (s.at <= mark) continue;
      for (const id of ids.get(s.slug) ?? []) if (!rows.has(id)) rows.set(id, new Date(Math.min(s.at * 1000, Date.now())).toISOString());
    }
    let added: string[] = [];
    if (rows.size) {
      const { data } = must(await admin.from('progress')
        .upsert([...rows].map(([problem_id, done_at]) => ({ user_id: link.user_id, problem_id, done_at })), { onConflict: 'user_id,problem_id', ignoreDuplicates: true })
        .select('problem_id'));
      added = data!.map((r) => r.problem_id);
    }
    const newest = list.reduce((m, s) => Math.max(m, s.at), mark);
    must(await admin.from(table).update({ watermark: newest || null }).eq('user_id', link.user_id).eq('username', link.username));
    return { ...base, skipped: false, added };
  }

  if (action === 'link') {
    if (!me) return reply(401, { error: 'Sign in first.' });
    await limit(c, 'link', me, 20, 3600, 'Too many tries. Wait an hour.');
    const { name, table, username: pattern, find } = SITES[site];
    const wanted = text(body.username).trim();
    if (!pattern.test(wanted)) return reply(400, { error: `That doesn’t look like a ${name} username.` });
    const username = await find(wanted).catch((e) => { throw new Refused(502, `Couldn't sync with ${name}: ${reason(name, e)}`, 'warn'); });
    if (!username) return reply(404, { error: `No ${name} user called “${wanted}”.` });
    // Saving the same name again keeps the watermark, so what was unticked stays unticked.
    const { data: old } = must(await admin.from(table).select('username, watermark').eq('user_id', me).maybeSingle());
    const link = { user_id: me, username, watermark: old?.username.toLowerCase() === username.toLowerCase() ? old.watermark : null, checked_at: null };
    must(await admin.from(table).upsert({ ...link, linked_at: new Date().toISOString() }));
    const first = await syncOne(site, link, 0).catch(async (e) => { await record(admin, [{ side: 'server', level: 'warn', place: `first sync:${site}`, message: e.message, user_id: me }]); return null; });
    return reply(200, { ok: true, username, added: first?.added ?? [], pending: !first });
  }

  if (action === 'unlink') {
    if (!me) return reply(401, { error: 'Sign in first.' });
    must(await admin.from(SITES[site].table).delete().eq('user_id', me));
    return reply(200, { ok: true });
  }

  if (action === 'sync') {
    const results: unknown[] = [];
    if (me) {
      await Promise.all((Object.keys(SITES) as Site[]).map(async (from) => {
        try {
          const { data } = must(await admin.from(SITES[from].table).select('user_id, username, watermark, checked_at').eq('user_id', me).maybeSingle());
          if (data) results.push(await syncOne(from, data as Link, 60_000));
        } catch (e) {
          const theirs = e instanceof Refused, message = (e as Error).message;
          results.push({ user_id: me, site: from, error: theirs ? message : OURS });
          await record(admin, [{ side: 'server', level: theirs ? 'warn' : 'error', place: `own sync:${from}`, message, user_id: me }]);
        }
      }));
      return reply(200, { ok: true, results });
    }

    const { data: secret } = must(await admin.from('app_config').select('value').eq('key', 'sync_secret').single());
    if (!secret?.value || req.headers.get('x-sync-secret') !== secret.value) return reply(401, { error: 'Sign in first.' });
    await Promise.all((Object.keys(SITES) as Site[]).map(async (from) => {
      const { data, error } = await admin.rpc('sync_due', { p_site: from, p_limit: BATCH });
      if (error) { results.push({ site: from, error: error.message }); await record(admin, [{ side: 'server', place: `background sync:${from}`, message: error.message }]); return; }
      let failed = 0;
      for (const link of (data ?? []) as Link[]) {
        try { await syncOne(from, link, 0); failed = 0; }
        catch (e) {
          console.error(from, (e as Error).message);
          if (++failed >= 3) { results.push({ site: from, stopped: 'three failures in a row' }); await record(admin, [{ side: 'server', place: `background sync:${from}`, message: (e as Error).message }]); break; } // the site is down or limiting us: wait for the next run
        }
        await new Promise((r) => setTimeout(r, 400));
      }
      results.push({ site: from, accounts: data?.length ?? 0 });
    }));
    return reply(200, { ok: true, results });
  }

  return reply(400, { error: 'Unknown action.' });
});
