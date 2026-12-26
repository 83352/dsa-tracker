// Edge Function "recover" (verify_jwt off): optional recovery email and password reset.
// Signed in:  {action:"set", email}  mails a 6-digit code   {action:"verify", code}   {action:"remove"}
// Anyone:     {action:"reset", username}  mails a one-time link if that account has a verified address.
//             The reply never says whether the account or address exists.
import { type Ctx, DOMAIN, limit, member, must, netKey, record, sendMail, serve, sha256, SITE, text } from '../_shared/kit.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const HOUR = 3600;

async function sendReset(c: Ctx, username: string) {
  const { admin } = c;
  const { data: who } = must(await admin.from('profiles').select('id').eq('username', username).maybeSingle());
  if (!who) return;
  const { data: rec } = must(await admin.from('recovery_emails').select('email').eq('user_id', who.id).maybeSingle());
  if (!rec?.email) return;
  await limit(c, 'reset-user', who.id, 3, HOUR, 'limit');
  await limit(c, 'reset-net-day', await netKey(c.req), 15, 24 * HOUR, 'limit'); // one network can't use up the day's mails
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: `${username}@${DOMAIN}` });
  if (error) throw error;
  await sendMail(c, rec.email, 'Reset your DSA Mates password',
    `Someone asked to reset the password for ${username} on DSA Mates.\n\nChoose a new password here (the link works once and expires within an hour):\n${SITE}/#reset=${data.properties.hashed_token}\n\nIf this wasn't you, ignore this email. Your password stays the same.`, true);
}

// Tells the old address. The change itself is done, so a mail that can't be sent doesn't matter.
const tellOldAddress = (c: Ctx, to: string, what: string) => sendMail(c, to, `Your DSA Mates recovery email was ${what}`,
  `The recovery email on your DSA Mates account was ${what}. If this wasn't you, sign in and change your password.`).catch(() => {});

serve(async (c) => {
  const { req, body, reply, admin } = c;

  if (body.action === 'reset') {
    const username = text(body.username).trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return reply(400, { error: 'Enter your username.' });
    await limit(c, 'reset-net', await netKey(req), 20, HOUR, 'Too many tries. Wait an hour.');
    // In the background, so the answer takes the same time whether or not the account exists.
    const work = sendReset(c, username).catch((e) => { console.error('reset', e?.message); return e?.message === 'limit' ? undefined : record(admin, [{ side: 'server', place: 'recover:reset', message: e?.message }]); });
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); else await work;
    return reply(200, { ok: true });
  }

  const user = await member(c);
  if (body.action === 'set') {
    const email = text(body.email).trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/.test(email)) return reply(400, { error: 'That doesn’t look like an email address.' });
    await limit(c, 'code', user.id, 5, HOUR, 'Too many codes. Wait an hour.');
    await limit(c, 'code-day', user.id, 8, 24 * HOUR, 'Too many codes today. Try again tomorrow.');
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    await sendMail(c, email, `${code} is your DSA Mates code`, `Your code is ${code}. It works for 15 minutes.\n\nIf you didn't add this address on DSA Mates, ignore this email.`);
    const { error } = await admin.from('recovery_emails').upsert({
      user_id: user.id, pending_email: email, code_hash: await sha256(`${user.id}:${code}`),
      code_expires: new Date(Date.now() + 15 * 60_000).toISOString(), code_tries: 0,
    });
    if (error) throw error;
    return reply(200, { ok: true });
  }
  if (body.action === 'verify') {
    await limit(c, 'verify', user.id, 20, HOUR, 'Too many tries. Wait an hour.');
    const { data: row, error } = await admin.from('recovery_emails').select('*').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (!row?.code_hash || Date.parse(row.code_expires) < Date.now() || row.code_tries >= 5) return reply(400, { error: 'That code has expired. Send a new one.' });
    if (row.code_hash !== await sha256(`${user.id}:${text(body.code).trim()}`)) {
      must(await admin.from('recovery_emails').update({ code_tries: row.code_tries + 1 }).eq('user_id', user.id));
      return reply(400, { error: 'Wrong code.' });
    }
    const done = await admin.from('recovery_emails').update({ email: row.pending_email, pending_email: null, code_hash: null, code_expires: null, code_tries: 0 }).eq('user_id', user.id);
    if (done.error) throw done.error;
    if (row.email && row.email !== row.pending_email) await tellOldAddress(c, row.email, 'changed to another address');
    return reply(200, { ok: true, email: row.pending_email });
  }
  if (body.action === 'remove') {
    const { data: had } = must(await admin.from('recovery_emails').select('email').eq('user_id', user.id).maybeSingle());
    must(await admin.from('recovery_emails').delete().eq('user_id', user.id));
    if (had?.email) await tellOldAddress(c, had.email, 'removed');
    return reply(200, { ok: true });
  }
  return reply(400, { error: 'Unknown action.' });
});
