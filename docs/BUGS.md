# Finding bugs, reading reports, and when to let more people in

Errors from the app and the Edge Functions go to the private table `error_log` in Supabase. They are deleted after 30 days, and only the newest 5,000 are kept. No passwords, emails, notes or typed text: the app never records them, and both the app and the server remove anything that looks like one.

## Look at the bugs

Supabase → SQL Editor:

```sql
select * from private.bugs;
```

One row per bug: how often, how many people, the last app version that had it, and the steps just before. `error` = broken. `warn` = handled, but someone got stuck. After a fix is live, a bug is gone when `last_version` stays on an older version.

Last day only: `select at, level, place, message, trail from error_log where at > now() - interval '1 day' order by at desc;`

### Is auto-tick alive?

The function can't log that it was never called, so look at both sides: the last calls by the timer, and the last accounts checked.

```sql
select created, status_code, error_msg from net._http_response order by created desc limit 10; -- the last 6 hours
select max(checked_at) from (select checked_at from leetcode_links union all select checked_at from gfg_links) l;
```

### "login without a profile"

A sign-up broke in the middle and its clean-up too, so the username is taken but nobody can use it. Free it with the name in place of `<name>` (it only removes a login that is over an hour old and has no profile):

```sql
delete from auth.users u where u.email = '<name>@dsa.tejam.tech' and u.created_at < now() - interval '1 hour'
  and not exists (select 1 from public.profiles p where p.id = u.id) returning email;
```

## Reports

What people send with "Report" on someone's profile. Nobody is told about a new one, so look:

```sql
select r.id, r.created_at, a.username as by, b.username as about, b.display_name, r.reason
from public.reports r left join public.profiles a on a.id = r.reporter left join public.profiles b on b.id = r.reported order by r.id desc;
```

- Rude name: `update public.profiles set display_name = username where username = '...';`
- Remove an account: Authentication → Users → delete. It takes their ticks, notes and friends with it and can't be undone.
- Handled: `delete from public.reports where id = ...;`

## Before each stage

| | Friends → college | College → Reddit |
| --- | --- | --- |
| Watch for | 7 days | 14 days |
| `error` rows that hit someone in the last 3 days | 0 | 0 in the last 7 days |
| `warn` rows on sign-up | each one understood | under 5% of sign-ups |
| Real sign-up, password reset, delete account | each done once by a friend | again, on iPhone and Android |
| Reports | all read | all read |
| Security review and Supabase advisors | no new findings | run again |
| Sign-up cap | 100 | raise in steps: 300, then 1000 |
| Sign-ups from one network (`signup/index.ts`) | 60 a day | raise with the cap |
| Auto-tick: minutes between two checks = active accounts on one site / 5 (`BATCH` in `leetcode/index.ts`: 25 every 5 minutes) | fine, up to 75 stay within the 15 minutes we promise | raise `BATCH` with the cap; a run must stay under a minute |
| Faster "solved today", from 1,000 accounts | – | `create index progress_user_done on public.progress (user_id, done_at);` |

Before Reddit also check the free limits: 200 live connections at once (Supabase), 5 GB data transfer a month (Supabase), 100 emails a day (Resend; the app stops at 80, and at 55 for anything but password resets), and 500 MB of database. Supabase's own sign-in log grows in there without limit: `select pg_size_pretty(pg_total_relation_size('auth.audit_log_entries'));`. If it gets big, switch off Authentication → Audit Logs → "Write audit logs to the database".

The log itself takes 120 reports an hour from one network, and 3,000 rows a day each from the app and from the server, so a flood of errors is under-counted.
