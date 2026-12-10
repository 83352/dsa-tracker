// LeetCode auto-tick for the DSA tracker (deployed as Supabase Edge Function "leetcode", verify_jwt off).
// POST {action:"link", username}  (member JWT) verify the LeetCode user exists, save it, sync now.
// POST {action:"unlink"}           (member JWT) stop syncing.
// POST {action:"sync"}             (any caller; pg_cron calls this every 15 min) sync every linked member.
//   Each account is asked at most once a minute (signed-in caller) or every 5 minutes (anyone else).
// Sync reads the last 20 accepted submissions (public, no LeetCode login) and ticks the ones that are
// on a sheet and newer than the stored watermark, so a problem you untick never comes back by itself.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMAIN = 'dsa.tejam.tech';
const SITE_DATA = 'https://dsa.tejam.tech/data/problems.json';
const ORIGINS = ['https://dsa.tejam.tech', 'http://127.0.0.1:5500', 'http://localhost:5500'];

type Link = { user_id: string; username: string; watermark: number | null; checked_at: string | null };
type Sub = { titleSlug: string; timestamp: string };

let validIds: Set<string> | null = null;
async function sheetIds(): Promise<Set<string>> {
  if (validIds) return validIds;
  const data = await (await fetch(SITE_DATA)).json();
  const ids = new Set<string>();
  for (const s of data.sheets) for (const r of s.rows) if (!String(r[0]).startsWith('tuf-')) ids.add(r[0]);
  return (validIds = ids);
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

const findUser = async (username: string): Promise<string | null> =>
  (await leetcode('query($u:String!){matchedUser(username:$u){username}}', { u: username })).matchedUser?.username ?? null;

const recent = async (username: string): Promise<Sub[]> =>
  (await leetcode('query($u:String!,$n:Int!){recentAcSubmissionList(username:$u,limit:$n){titleSlug timestamp}}', { u: username, n: 20 }))
    .recentAcSubmissionList ?? [];

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  const headers = {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });

  let body: { action?: unknown; username?: unknown };
  try { body = await req.json(); } catch { body = {}; }
  const action = String(body.action ?? 'sync');

  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) return reply(500, { error: 'Server is not configured.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });

  // Who is calling (optional for sync, required for link/unlink).
  let me: string | null = null;
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (jwt) {
    const { data } = await admin.auth.getUser(jwt);
    if (data.user?.email?.endsWith(`@${DOMAIN}`)) me = data.user.id;
  }

  async function syncOne(link: Link, minGapMs: number) {
    if (link.checked_at && Date.now() - Date.parse(link.checked_at) < minGapMs) return { user_id: link.user_id, skipped: true, added: [] as string[] };
    const subs = await recent(link.username);
    const ids = await sheetIds();
    const mark = link.watermark ?? 0;
    const fresh = subs.filter((s) => Number(s.timestamp) > mark);
    const rows = new Map<string, string>();
    for (const s of fresh) if (ids.has(s.titleSlug) && !rows.has(s.titleSlug)) rows.set(s.titleSlug, new Date(Number(s.timestamp) * 1000).toISOString());
    let added: string[] = [];
    if (rows.size) {
      const { data, error } = await admin.from('progress')
        .upsert([...rows].map(([problem_id, done_at]) => ({ user_id: link.user_id, problem_id, done_at })), { onConflict: 'user_id,problem_id', ignoreDuplicates: true })
        .select('problem_id');
      if (error) throw new Error(error.message);
      added = (data ?? []).map((r) => r.problem_id);
    }
    const newest = Math.max(mark, ...subs.map((s) => Number(s.timestamp)));
    await admin.from('leetcode_links').update({ watermark: newest || null, checked_at: new Date().toISOString() }).eq('user_id', link.user_id);
    return { user_id: link.user_id, skipped: false, added };
  }

  try {
    if (action === 'link') {
      if (!me) return reply(401, { error: 'Sign in first.' });
      const wanted = String(body.username ?? '').trim();
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(wanted)) return reply(400, { error: 'That doesn’t look like a LeetCode username.' });
      const username = await findUser(wanted);
      if (!username) return reply(404, { error: `No LeetCode user called “${wanted}”.` });
      const link = { user_id: me, username, watermark: null, checked_at: null };
      const { error } = await admin.from('leetcode_links').upsert({ ...link, linked_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      const result = await syncOne(link, 0);
      return reply(200, { ok: true, username, added: result.added });
    }

    if (action === 'unlink') {
      if (!me) return reply(401, { error: 'Sign in first.' });
      await admin.from('leetcode_links').delete().eq('user_id', me);
      return reply(200, { ok: true });
    }

    if (action === 'sync') {
      const { data, error } = await admin.from('leetcode_links').select('user_id, username, watermark, checked_at').limit(5);
      if (error) throw new Error(error.message);
      const results = [];
      for (const link of (data ?? []) as Link[]) {
        try { results.push(await syncOne(link, me ? 60_000 : 5 * 60_000)); }
        catch (e) { results.push({ user_id: link.user_id, error: (e as Error).message }); }
      }
      return reply(200, { ok: true, results });
    }

    return reply(400, { error: 'Unknown action.' });
  } catch (e) {
    return reply(502, { error: `Couldn't reach LeetCode: ${(e as Error).message}` });
  }
});
