// Edge Function "log" (verify_jwt off): the app reports its errors here, signed in or not.
// {events: [{level, place, message, stack, trail, page, version}]}, at most 10 at a time. Everything is scrubbed
// again here, because the sender can't be trusted. The answer is always the same, so it tells a prober nothing.
import { caller, limit, netKey, record, Refused, serve } from '../_shared/kit.ts';

serve(async (c) => {
  const events = Array.isArray(c.body.events) ? c.body.events.slice(0, 10) : [];
  const good = events.filter((e) => e && typeof e === 'object' && typeof e.message === 'string' && e.message);
  if (good.length) {
    try {
      // A whole college can share one address, so the per-network limit is generous; the daily one protects the database.
      await limit(c, 'log', await netKey(c.req), 120, 3600, 'limit');
      await limit(c, 'log-all', 'all', 3000, 86400, 'limit');
    } catch (e) { if (e instanceof Refused) return c.reply(200, { ok: true }); throw e; }
    const user_id = (await caller(c).catch(() => null))?.id ?? null;
    await record(c.admin, good.map((e) => ({ ...e, side: 'app' as const, browser: c.req.headers.get('user-agent'), user_id })));
  }
  return c.reply(200, { ok: true });
});
