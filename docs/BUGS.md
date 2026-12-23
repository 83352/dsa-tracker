# Finding bugs, and when to let more people in

Errors from the app and the Edge Functions go to the private table `error_log` in Supabase. They are deleted after 30 days. No passwords, emails, notes or typed text: the app never records them, and both the app and the server remove anything that looks like one.

## Look at the bugs

Supabase → SQL Editor:

```sql
select * from private.bugs;
```

One row per bug: how often, how many people, the last app version that had it, and the steps just before. `error` = broken. `warn` = handled, but someone got stuck. After a fix is live, a bug is gone when `last_version` stays on an older version.

Last day only: `select at, level, place, message, trail from error_log where at > now() - interval '1 day' order by at desc;`

## Before each stage

| | Friends → college | College → Reddit |
| --- | --- | --- |
| Watch for | 7 days | 14 days |
| `error` rows that hit someone in the last 3 days | 0 | 0 in the last 7 days |
| `warn` rows on sign-up | each one understood | under 5% of sign-ups |
| Real sign-up, password reset, delete account | each done once by a friend | again, on iPhone and Android |
| Security review and Supabase advisors | no new findings | run again |
| Sign-up cap | 100 | raise in steps: 300, then 1,000 |

Before Reddit also check the free limits: 200 live connections at once (Supabase), 5 GB data transfer a month (Supabase), 100 emails a day (Resend; the app stops at 80).

The log itself stops at 120 reports an hour from one network and 3,000 a day in total, so a flood of errors is under-counted.
