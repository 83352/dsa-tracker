// Username + password sign-up for the DSA tracker (deployed as Supabase Edge Function "signup").
// Creates a confirmed account <username>@dsa.tejam.tech. Closed once MAX_USERS member accounts exist,
// so only the two of you can ever join. {"dryRun": true} validates without creating anything.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMAIN = 'dsa.tejam.tech';
const MAX_USERS = 2;
const ORIGINS = ['https://dsa.tejam.tech', 'http://127.0.0.1:5500', 'http://localhost:5500'];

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

  let body: { username?: unknown; password?: unknown; dryRun?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Bad request.' });
  }
  const username = String(body.username ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return reply(400, { error: 'Username must be 3–20 letters, numbers or _.' });
  }
  if (password.length < 6 || password.length > 72) {
    return reply(400, { error: 'Password must be 6–72 characters.' });
  }

  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) return reply(500, { error: 'Server is not configured.' });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });

  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) return reply(500, { error: 'Could not check accounts.' });
  const email = `${username}@${DOMAIN}`;
  const members = data.users.filter((u) => u.email?.endsWith(`@${DOMAIN}`));
  if (members.some((u) => u.email === email)) return reply(409, { error: 'That username is taken.' });
  if (members.length >= MAX_USERS) return reply(403, { error: 'Sign-up is closed: both accounts already exist.' });
  if (body.dryRun === true) return reply(200, { ok: true, dryRun: true, slotsLeft: MAX_USERS - members.length });

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: username[0].toUpperCase() + username.slice(1) },
  });
  if (created.error) return reply(400, { error: created.error.message });
  return reply(200, { ok: true });
});
