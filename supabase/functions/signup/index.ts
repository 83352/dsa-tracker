// Username + password sign-up (Edge Function "signup", verify_jwt off).
// Creates a confirmed account <username>@DOMAIN and its profile. Open while there are fewer profiles
// than app_config.signup_cap. {"dryRun": true} runs every check except Turnstile and creates nothing.
import { DOMAIN, limit, must, netKey, noAnswer, record, Refused, serve, text } from '../_shared/kit.ts';

async function human(token: unknown, req: Request) {
  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) throw new Refused(503, "Sign-up isn't open yet.");
  const form = new URLSearchParams({ secret, response: text(token), remoteip: req.headers.get('cf-connecting-ip') ?? '' });
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) }).then((x) => x.json()).catch(() => null);
  if (!r?.success) throw new Refused(400, "The “are you human” check didn't pass. Try it again.");
}

serve(async (c) => {
  const { req, body, reply, admin } = c;
  const username = text(body.username).trim().toLowerCase();
  const password = text(body.password);
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return reply(400, { error: 'Usernames are 3–20 characters: lowercase letters, numbers or _.' });
  if (password.length < 8 || password.length > 72) return reply(400, { error: 'Use a password of 8 to 72 characters.', field: 'password' });
  if (password.toLowerCase().includes(username)) return reply(400, { error: "Your password can't contain your username.", field: 'password' });

  const [{ data: cap }, { count }] = await Promise.all([
    admin.from('app_config').select('value').eq('key', 'signup_cap').single().then(must),
    admin.from('profiles').select('id', { count: 'exact', head: true }).then(must),
  ]);
  // Asked this way round, a cap that isn't a number ("1,000", "closed") closes sign-up.
  if (!(count! < Number(cap!.value))) return reply(403, { error: 'Sign-up is full right now. Try again later.' });

  const taken = () => reply(409, { error: 'That username is taken.' });
  // Generous on purpose: a whole hostel or college can share one address. Raise both together with the cap.
  const net = await netKey(req);
  await limit(c, 'signup-try', net, 200, 3600, 'Too many tries from this network. Wait an hour.');
  if (body.dryRun === true) return reply(200, { ok: true, dryRun: true });
  await human(body.captcha, req); // before the name is looked up, or anyone could list who has an account
  const { data: same } = must(await admin.from('profiles').select('id').eq('username', username).maybeSingle());
  if (same) return taken();
  await limit(c, 'signup', net, 60, 86400, 'Too many new accounts from this network today. Try again tomorrow.');

  const display_name = username[0].toUpperCase() + username.slice(1);
  const made = await admin.auth.admin.createUser({ email: `${username}@${DOMAIN}`, password, email_confirm: true, user_metadata: { display_name } });
  if (noAnswer(made.error)) throw new Error(`creating the login answered ${made.error!.status}`);
  if (made.error) return made.error.code === 'email_exists' ? taken() : reply(400, { error: made.error.message });
  const { error } = await admin.from('profiles').insert({ id: made.data.user.id, username, display_name });
  if (error) {
    const undo = await admin.auth.admin.deleteUser(made.data.user.id);
    if (undo.error) await record(admin, [{ side: 'server', place: 'signup', message: `login without a profile: ${made.data.user.id}` }]); // repair: docs/BUGS.md
    if (error.code === '23514') return reply(400, { error: "That username isn't allowed." });
    if (error.code === '23505') return taken();
    throw error;
  }
  return reply(200, { ok: true });
});
