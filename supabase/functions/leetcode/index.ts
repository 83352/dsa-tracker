// Auto-tick from LeetCode and GeeksforGeeks (Edge Function "leetcode", verify_jwt off).
// POST {action:"link", site?, username}  (member) check the user exists on that site, save it, sync now.
// POST {action:"unlink", site?}          (member) stop syncing that site.
// POST {action:"sync"}                   (member) sync the caller's own accounts, at most once a minute;
//                                        with the x-sync-secret header (pg_cron, every 15 min): a batch of the
//                                        longest-waiting accounts of people who used the app in the last 14 days.
//   site is "leetcode" (default) or "gfg".
// Sync reads public solves (LeetCode: last 20 accepted; GfG: every solved problem, no login on either) and ticks
// the ones on a sheet and newer than the stored watermark, so a problem you untick never comes back by itself.
// Code360 is not here: its solved list is private to the signed-in owner.
import { caller, limit, record, Refused, serve, SITE } from '../_shared/kit.ts';

const SITE_DATA = `${SITE}/data/problems.json`;
const BATCH = 25; // accounts per site per background run

type Site = 'leetcode' | 'gfg';
type Link = { user_id: string; username: string; watermark: number | null; checked_at: string | null };
type Solve = { slug: string; at: number }; // at = unix seconds

// Problem slug on each site -> sheet ids it ticks. A GfG problem can stand in for more than one row.
type Lookup = Record<Site, Map<string, string[]>>;
let lookup: Lookup | null = null;
async function sheetLookup(): Promise<Lookup> {
  if (lookup) return lookup;
  const data = await fetch(SITE_DATA).then((r) => (r.ok ? r.json() : null)).catch(() => null);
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
  }
  return (lookup = out);
}

async function leetcode(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com', 'User-Agent': 'Mozilla/5.0 (dsa-tracker sync)' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`LeetCode answered ${res.status}`);
  const body = await res.json();
  if (body.errors?.length) throw new Error(body.errors[0].message);
  return body.data;
}

// GfG usernames are case-insensitive and its times are IST without an offset.
async function gfgSolves(handle: string): Promise<Solve[] | null> {
  const res = await fetch('https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (dsa-tracker sync)' },
    body: JSON.stringify({ handle, requestType: '', year: '', month: '' }),
  });
  if (res.status === 406) return null; // no such user
  if (!res.ok) throw new Error(`GeeksforGeeks answered ${res.status}`);
  const body = await res.json();
  if (body.status !== 'success') throw new Error(body.message || 'unexpected answer from GeeksforGeeks');
  const groups = Object.values(body.result ?? {}) as Record<string, { slug: string; user_subtime: string }>[];
  return groups.flatMap((g) => Object.values(g))
    .map((s) => ({ slug: s.slug, at: Math.floor(Date.parse(`${String(s.user_subtime).replace(' ', 'T')}+05:30`) / 1000) }))
    .filter((s) => Number.isFinite(s.at));
}

const SITES: Record<Site, {
  name: string; table: string; username: RegExp;
  find: (u: string) => Promise<string | null>; solves: (u: string) => Promise<Solve[]>;
}> = {
  leetcode: {
    name: 'LeetCode', table: 'leetcode_links', username: /^[A-Za-z0-9_-]{1,40}$/,
    find: async (u) => (await leetcode('query($u:String!){matchedUser(username:$u){username}}', { u })
      .catch((e) => { if (/does not exist/i.test(e.message)) return {}; throw e; })).matchedUser?.username ?? null,
    solves: async (u) =>
      ((await leetcode('query($u:String!,$n:Int!){recentAcSubmissionList(username:$u,limit:$n){titleSlug timestamp}}', { u, n: 20 }))
        .recentAcSubmissionList ?? []).map((s: { titleSlug: string; timestamp: string }) => ({ slug: s.titleSlug, at: Number(s.timestamp) })),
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
  const action = String(body.action ?? 'sync');
  const site = String(body.site ?? 'leetcode') as Site;
  if (!Object.hasOwn(SITES, site)) return reply(400, { error: 'Unknown site.' });
  const me = (await caller(c))?.id ?? null;

  async function syncOne(from: Site, link: Link, minGapMs: number) {
    const base = { user_id: link.user_id, site: from };
    if (link.checked_at && Date.now() - Date.parse(link.checked_at) < minGapMs) return { ...base, skipped: true, added: [] as string[] };
    const { table, solves } = SITES[from];
    const list = await solves(link.username);
    const ids = (await sheetLookup())[from];
    const mark = link.watermark ?? 0;
    const rows = new Map<string, string>();
    for (const s of list) {
      if (s.at <= mark) continue;
      for (const id of ids.get(s.slug) ?? []) if (!rows.has(id)) rows.set(id, new Date(Math.min(s.at * 1000, Date.now())).toISOString());
    }
    let added: string[] = [];
    if (rows.size) {
      const { data, error } = await admin.from('progress')
        .upsert([...rows].map(([problem_id, done_at]) => ({ user_id: link.user_id, problem_id, done_at })), { onConflict: 'user_id,problem_id', ignoreDuplicates: true })
        .select('problem_id');
      if (error) throw new Error(error.message);
      added = (data ?? []).map((r) => r.problem_id);
    }
    const newest = list.reduce((m, s) => Math.max(m, s.at), mark);
    await admin.from(table).update({ watermark: newest || null, checked_at: new Date().toISOString() }).eq('user_id', link.user_id);
    return { ...base, skipped: false, added };
  }

  try {
    if (action === 'link') {
      if (!me) return reply(401, { error: 'Sign in first.' });
      await limit(c, 'link', me, 20, 3600, 'Too many tries. Wait an hour.');
      const { name, table, username: pattern, find } = SITES[site];
      const wanted = String(body.username ?? '').trim();
      if (!pattern.test(wanted)) return reply(400, { error: `That doesn’t look like a ${name} username.` });
      const username = await find(wanted);
      if (!username) return reply(404, { error: `No ${name} user called “${wanted}”.` });
      const link = { user_id: me, username, watermark: null, checked_at: null };
      const { error } = await admin.from(table).upsert({ ...link, linked_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      const result = await syncOne(site, link, 0);
      return reply(200, { ok: true, username, added: result.added });
    }

    if (action === 'unlink') {
      if (!me) return reply(401, { error: 'Sign in first.' });
      const { error } = await admin.from(SITES[site].table).delete().eq('user_id', me);
      if (error) throw new Error(error.message);
      return reply(200, { ok: true });
    }

    if (action === 'sync') {
      const results: unknown[] = [];
      if (me) {
        await admin.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', me);
        await Promise.all((Object.keys(SITES) as Site[]).map(async (from) => {
          const { data, error } = await admin.from(SITES[from].table).select('user_id, username, watermark, checked_at').eq('user_id', me).maybeSingle();
          if (error) { results.push({ site: from, user_id: me, error: error.message }); return; }
          if (!data) return;
          try { results.push(await syncOne(from, data as Link, 60_000)); }
          catch (e) { results.push({ user_id: me, site: from, error: (e as Error).message }); await record(admin, [{ side: 'server', place: `own sync:${from}`, message: (e as Error).message, user_id: me }]); }
        }));
        return reply(200, { ok: true, results });
      }

      const { data: secret } = await admin.from('app_config').select('value').eq('key', 'sync_secret').single();
      if (!secret?.value || req.headers.get('x-sync-secret') !== secret.value) return reply(401, { error: 'Sign in first.' });
      await Promise.all((Object.keys(SITES) as Site[]).map(async (from) => {
        const { data, error } = await admin.rpc('sync_due', { p_site: from, p_limit: BATCH });
        if (error) { results.push({ site: from, error: error.message }); await record(admin, [{ side: 'server', place: `background sync:${from}`, message: error.message }]); return; }
        let failed = 0;
        for (const link of (data ?? []) as Link[]) {
          try { await syncOne(from, link, 0); failed = 0; }
          catch (e) {
            console.error(from, (e as Error).message);
            // back of the queue, so one broken account can't hold up the rest
            await admin.from(SITES[from].table).update({ checked_at: new Date().toISOString() }).eq('user_id', link.user_id);
            if (++failed >= 3) { results.push({ site: from, stopped: 'three failures in a row' }); await record(admin, [{ side: 'server', place: `background sync:${from}`, message: (e as Error).message }]); break; } // the site is down or limiting us: wait for the next run
          }
          await new Promise((r) => setTimeout(r, 400));
        }
        results.push({ site: from, accounts: data?.length ?? 0 });
      }));
      return reply(200, { ok: true, results });
    }

    return reply(400, { error: 'Unknown action.' });
  } catch (e) {
    if (e instanceof Refused) throw e;
    return reply(502, { error: `Couldn't sync with ${SITES[site].name}: ${(e as Error).message}` });
  }
});
