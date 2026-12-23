// Shared by every Edge Function: CORS, JSON replies, the admin client, who is calling, limits and email.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const DOMAIN = 'dsa.tejam.tech';              // internal: accounts are <username>@DOMAIN, no mail is ever sent there
export const SITE = 'https://dsamates.vercel.app';
const ORIGINS = [SITE, 'http://127.0.0.1:5500', 'http://localhost:5500'];

// New-style keys first; the legacy variables stop working at the end of 2026.
const pick = (fresh: string, legacy: string) => {
  try { const k = JSON.parse(Deno.env.get(fresh) ?? '')?.default; if (k) return k as string; } catch { /* not set */ }
  return Deno.env.get(legacy) ?? '';
};
const make = (key: string) => createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } });
export const adminClient = () => make(pick('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'));
export const publicClient = () => make(pick('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'));

export type Reply = (status: number, body: unknown) => Response;
export type Ctx = { req: Request; body: Record<string, unknown>; reply: Reply; admin: SupabaseClient };
export class Refused extends Error { constructor(public status: number, message: string) { super(message); } }

// ---------- error log ----------
// Takes out anything that could identify or let in a person before it is stored.
export const scrub = (v: unknown, max: number) => String(v ?? '')
  .replace(/[^\s@<>"',;:(]+@[^\s@<>"',;)]+\.[a-z]{2,}/gi, '[email]')
  .replace(/eyJ[\w-]+(\.[\w-]+)*/g, '[token]').replace(/\b(sb|re)_[\w-]{8,}/g, '[key]')
  .replace(/\b(reset|token|password|access_token|refresh_token|code|add)=[^\s&"']+/gi, '$1=[hidden]')
  .replace(/(https?:\/\/[^\s?#"')]+)\?(?!v=)[^\s"')]*/g, '$1').replace(/[“"][^”"]{1,80}[”"]/g, '“…”')
  .replace(/\0/g, '').slice(0, max);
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
    const note = (message: unknown, stack?: unknown) => record(admin, [{ side: 'server', place, message, stack, browser: req.headers.get('user-agent') }]);
    try {
      const res = await handler({ req, body, reply, admin });
      if (res.status >= 500) await note((await res.clone().json().catch(() => ({}))).error ?? `answered ${res.status}`);
      return res;
    } catch (e) {
      if (e instanceof Refused) { if (e.status >= 500) await note(e.message); return reply(e.status, { error: e.message }); }
      console.error(e);
      await note((e as Error)?.message ?? e, (e as Error)?.stack);
      return reply(500, { error: 'Something went wrong on our side. Try again in a minute.' });
    }
  });
}

export async function caller({ req, admin }: Ctx) {
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt || jwt.startsWith('sb_')) return null;
  const { data } = await admin.auth.getUser(jwt);
  return data.user?.email?.endsWith(`@${DOMAIN}`) ? data.user : null;
}
export async function member(c: Ctx) {
  const user = await caller(c);
  if (!user) throw new Refused(401, 'Sign in first.');
  return user;
}

export async function sha256(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// The network address, hashed: enough to count uses, never stored readable. Cloudflare sets the first header.
export const netKey = (req: Request) =>
  sha256(`net:${req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'}:${Deno.env.get('SUPABASE_URL')}`);

export async function limit({ admin }: Ctx, kind: string, key: string, max: number, seconds: number, message: string) {
  const { data, error } = await admin.rpc('take_hit', { p_kind: kind, p_key: key, p_max: max, p_seconds: seconds });
  if (error) throw error;
  if (!data) throw new Refused(429, message);
}

export async function sendMail(c: Ctx, to: string, subject: string, text: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Refused(503, 'Recovery emails are not switched on yet.');
  await limit(c, 'mail', 'all', 80, 86400, 'Too many emails today. Try again tomorrow.');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: Deno.env.get('MAIL_FROM') ?? 'DSA Mates <dsamates@tejam.tech>', to: [to], subject, text }),
  });
  if (!res.ok) { console.error('mail', res.status, await res.text()); throw new Refused(502, "Couldn't send the email. Check the address and try again."); }
}
