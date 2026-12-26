// Edge Function "account" (verify_jwt off; checks the member JWT itself).
// {action: "delete", password}: deletes the caller's account. Every table hangs off auth.users with
// "on delete cascade", so ticks, friends, requests, links and the recovery email go with it.
import { limit, member, publicClient, serve, text } from '../_shared/kit.ts';

serve(async (c) => {
  const { body, reply, admin } = c;
  const user = await member(c);
  if (body.action !== 'delete') return reply(400, { error: 'Unknown action.' });
  await limit(c, 'delete', user.id, 5, 3600, 'Too many tries. Wait an hour.');
  const check = await publicClient().auth.signInWithPassword({ email: user.email!, password: text(body.password) });
  if (check.error?.code === 'invalid_credentials') return reply(403, { error: 'Wrong password.' });
  if (check.error) throw new Error(`the password check answered ${check.error.status} ${check.error.code ?? ''}`);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw error;
  return reply(200, { ok: true });
});
