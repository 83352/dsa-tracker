// Shared by every Edge Function: CORS, JSON replies, the admin client, who is calling, limits and email.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'; // the version in vendor/

export const DOMAIN = 'dsa.tejam.tech';              // internal: accounts are <username>@DOMAIN, no mail is ever sent there
export const SITE = 'https://dsamates.vercel.app';
const ORIGINS = [SITE, 'http://127.0.0.1:5500', 'http://localhost:5500'];

// New-style keys first. The old ones stop working in early 2027: a warning in the function's log means they are still in use.
const pick = (fresh: string, legacy: string) => {
  try { const k = JSON.parse(Deno.env.get(fresh) ?? '')?.default; if (k) return k as string; } catch { /* not set */ }
  console.warn(`${fresh} has no default key, using ${legacy}`);
  return Deno.env.get(legacy) ?? '';
};
const SERVER_KEY = pick('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const PUBLIC_KEY = pick('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const make = (key: string) => createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
export const adminClient = () => make(SERVER_KEY);
export const publicClient = () => make(PUBLIC_KEY);

export type Reply = (status: number, body: unknown) => Response;
export type Ctx = { req: Request; body: Record<string, unknown>; reply: Reply; admin: SupabaseClient };
// A no with a reason to show; from 500 up it is also logged, at this level. Any other error is ours: it goes to the log, and
// the person gets OURS.
export class Refused extends Error { constructor(public status: number, message: string, public level = 'error') { super(message); } }
export const OURS = 'Something went wrong on our side. Try again in a minute.';

// People can send anything; only text counts as text.
export const text = (v: unknown) => (typeof v === 'string' ? v : '');
// Database answers carry their error along; this throws it.
export const must = <T extends { error: unknown }>(r: T) => { if (r.error) throw r.error; return r; };
// Auth didn't answer (down, unreachable, too busy). Everything else is a real no.
export const noAnswer = (e: { name?: string; status?: number } | null) => e?.name === 'AuthRetryableFetchError' || e?.status === 429 || e?.status! >= 500;

// ---------- error log ----------
// Takes out anything that could identify or let in a person before it is stored.
// Cut first, as the patterns are slow on long text, and drop the word that was cut in half: it may be half an email address.
const cut = (t: string, max: number) => (t.length > max ? t.slice(0, max).replace(/\S{1,200}$/, '') : t);
export const scrub = (v: unknown, max: number) => cut(String(v ?? ''), max + 200)
  .replace(/[^\s@<>"',;:(]+@[^\s@<>"',;)]+\.[a-z]{2,}/gi, '[email]')
  .replace(/eyJ[\w-]+(\.[\w-]+)*/g, '[token]').replace(/\b(sb|re)_[\w-]{8,}/g, '[key]')
  .replace(/\b(reset|token|password|access_token|refresh_token|code|add)=[^\s&"']+/gi, '$1=[hidden]')
  .replace(/(https?:\/\/[^\s?#"')]+)\?(?!v=)[^\s"')]*/g, '$1').replace(/[“"][^”"]{1,80}[”"]/g, '“…”')
  .slice(0, max).replace(/[\0\p{Cs}]/gu, ''); // Postgres takes neither a zero byte nor half an emoji
type Entry = { side: 'app' | 'server'; level?: unknown; place?: unknown; message?: unknown; stack?: unknown; trail?: unknown; page?: unknown; version?: unknown; browser?: unknown; user_id?: string | null };
// Never throws: a broken log must not break the thing being logged.
export async function record(admin: SupabaseClient, entries: Entry[]) {
  try {
    const { error } = await admin.from('error_log').insert(entries.map((e) => ({
      side: e.side, level: e.level === 'warn' ? 'warn' : 'error', place: scrub(e.place, 120) || 'unknown', message: scrub(e.message, 500) || 'no message',
      stack: scrub(e.stack, 3000) || null, trail: Array.isArray(e.trail) ? e.trail.slice(-25).map((t) => scrub(t, 160)) : [],
      page: scrub(e.page, 40) || null, version: scrub(e.version, 40) || null, browser: scrub(e.browser, 300) || null, user_id: e.user_id ?? null,
    })));
    if (error) console.error('error log', error.message);
  } catch (e) { console.error('error log', (e as Error)?.message); }
}

// Handles CORS, POST only, JSON body and errors, so each function is just its own logic.
export function serve(handler: (c: Ctx) => Promise<Response>) {
  Deno.serve(async (req) => {
    const origin = req.headers.get('origin') ?? '';
    const headers = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Vary': 'Origin',
      'Content-Type': 'application/json',
    };
    const reply: Reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return reply(405, { error: 'POST only' });
    let body: Record<string, unknown> = {};
    try { const b = await req.json(); if (b && typeof b === 'object') body = b; } catch { /* empty body */ }
    const admin = adminClient();
    const place = `${new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? 'function'}${typeof body.action === 'string' ? `:${body.action}` : ''}`;
    const note = (message: unknown, stack?: unknown, level?: string) => record(admin, [{ side: 'server', level, place, message, stack, browser: req.headers.get('user-agent') }]);
    try {
      const res = await handler({ req, body, reply, admin });
      if (res.status >= 500) await note((await res.clone().json().catch(() => ({}))).error ?? `answered ${res.status}`);
      return res;
    } catch (e) {
      if (e instanceof Refused) { if (e.status >= 500) await note(e.message, undefined, e.level); return reply(e.status, { error: e.message }); }
      console.error(e);
      await note((e as Error)?.message ?? e, (e as Error)?.stack);
      return reply(500, { error: OURS });
    }
  });
}

export async function caller({ req, admin }: Ctx) {
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt || jwt.startsWith('sb_')) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (noAnswer(error)) throw new Error(`the sign-in check answered ${error!.status}`);
  return data.user?.email?.endsWith(`@${DOMAIN}`) ? data.user : null;
}
export async function member(c: Ctx) {
  const user = await caller(c);
  if (!user) throw new Refused(401, 'Sign in first.');
  return user;
}

export async function sha256(value: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// One home, phone or campus. An IPv6 connection comes with a whole block of addresses, so only its first half counts.
const network = (ip: string) => {
  if (ip.includes('.') || !ip.includes(':')) return ip.split(':').at(-1)!; // IPv4, also when written as IPv6
  const [left, right] = ip.toLowerCase().split('::').map((x) => x.split(':').filter(Boolean));
  const all = right ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
};
// Hashed with a key only the server has: enough to count uses, never stored readable. Cloudflare sets the first header.
export const netKey = (req: Request) =>
  sha256(`net:${network(req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown')}:${SERVER_KEY}`);

export async function limit({ admin }: Ctx, kind: string, key: string, max: number, seconds: number, message: string) {
  const { data } = must(await admin.rpc('take_hit', { p_kind: kind, p_key: key, p_max: max, p_seconds: seconds }));
  if (!data) throw new Refused(429, message);
}

// The free mail plan sends 100 a day. The last 25 of our 80 are kept for password resets.
export async function sendMail(c: Ctx, to: string, subject: string, content: string, reset = false) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Refused(503, 'Recovery emails are not switched on yet.');
  if (!reset) await limit(c, 'mail-other', 'all', 55, 86400, 'Too many emails today. Try again tomorrow.');
  await limit(c, 'mail', 'all', 80, 86400, 'Too many emails today. Try again tomorrow.');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: Deno.env.get('MAIL_FROM') ?? 'DSA Mates <dsamates@tejam.tech>', to: [to], subject, text: content }), signal: AbortSignal.timeout(10_000),
  }).catch((e) => { console.error('mail', e.message); return null; });
  if (!res?.ok) { console.error('mail', res?.status, await res?.text()); throw new Refused(502, "Couldn't send the email. Check the address and try again."); }
}
