<div align="center">

<img src="icons/icon-192.png" width="72" alt="">

# DSA Mates

**Striver's A2Z and NeetCode 250, ticked off with friends.**

A problem checklist for people preparing for coding interviews.<br>
Tick your own solves, add friends, and see theirs appear live.

**[dsamates.vercel.app](https://dsamates.vercel.app)** (sign-up opens soon) &nbsp;·&nbsp; [Architecture](docs/ARCHITECTURE.md) &nbsp;·&nbsp; [Deploying](docs/DEPLOY.md) &nbsp;·&nbsp; [Design](DESIGN.md)

![Vanilla JS](https://img.shields.io/badge/vanilla_JS-no_build_step-161a1a?style=flat-square)
![Supabase](https://img.shields.io/badge/backend-Supabase-178a4e?style=flat-square)
![PWA](https://img.shields.io/badge/installable-PWA-c92d6c?style=flat-square)

<br>

<img src="docs/screenshots/desktop-light.png" alt="DSA Mates home: your count and a friend's, the Up next card and the dot map of every section" width="900">

</div>

## What it does

Both sheets in one place: all **453** problems of Striver's A2Z and the **250** of NeetCode 250. The **134** problems that appear in both share a single tick: solve Two Sum once and it counts on both sheets.

- **You and a friend, side by side.** Green is you, pink is the friend you pick. Every row, section header and the overview map show both at once. A dot gets a ring when you've both solved it.
- **Friends.** Add up to 50 by username or invite link. Only friends you accept can see which problems you solved.
- **Discover.** Find people who chose to be listed. It shows their name and total solved, nothing else, and you are not listed unless you turn it on.
- **Up next.** The first unsolved problem in the section you last worked in, with *Open problem* and *Mark solved* one click away. On phones it docks to the bottom of the screen.
- **Live sync.** Ticks save instantly and show up on your friend's screen as they happen (Supabase Realtime).
- **Auto-tick from LeetCode and GeeksforGeeks.** Link your username on either site and solved problems tick themselves, every 15 minutes and whenever the app opens. Unticking something by hand sticks. Code360 keeps solved lists private, so its few problems are ticked by hand.
- **"Did you solve it?"** Open a problem and come back, and the app asks: Solved, Didn’t solve, or Visit and check. That covers the sites that can't auto-tick.
- **Today.** Your and your friend's solves since midnight, so a day's work is visible at a glance.
- **Find anything.** Search (press <kbd>/</kbd>), filter by difficulty, or by status: not done by me, done by me, friend done but not me, done by both. *Free links only* hides problems that need a paid subscription.
- **Installable.** Add it to your home screen; it caches itself to open without a connection and follows the system light/dark theme.

Problems open on LeetCode. A2Z problems with no LeetCode version open on GeeksforGeeks (**GfG**) where it has the same problem, because GfG solves can tick themselves; the 17 it lacks open on takeuforward (**TUF**). Problems that are paid-only on LeetCode, or that need TUF+ to submit on takeuforward, open a free copy instead: on GeeksforGeeks (**GfG**) or Code360 (**C360**). Six have no free copy anywhere and are marked **TUF+** (they need a TUF+ subscription); *Free links only* hides them.

<table>
  <tr>
    <td width="68%"><img src="docs/screenshots/friends.png" alt="Friends page: add by username, requests, and each friend's total solved"></td>
    <td width="32%"><img src="docs/screenshots/mobile-dark-list.png" alt="The same list on a phone in dark mode, with the Up next bar docked at the bottom"></td>
  </tr>
  <tr>
    <td width="68%"><img src="docs/screenshots/desktop-dark.png" alt="Home screen in dark mode"></td>
    <td width="32%"><img src="docs/screenshots/mobile-light.png" alt="Home screen on a phone in light mode"></td>
  </tr>
</table>

## Who it's for

Anyone preparing for interviews who would rather do it with friends. Sign-up needs a username and a password; an email is optional and only used to reset the password. The number of accounts is capped while the site is in beta.

## Run it locally

Needs Node.js for the helper scripts and any static file server (Python's is used below). There is no install step and no build step.

```bash
git clone https://github.com/83352/dsa-tracker.git
cd dsa-tracker
node test/make-dev.mjs          # writes dev.html, which swaps Supabase for an in-memory mock
python -m http.server 5500
```

Open <http://localhost:5500/dev.html?rich> for a populated demo with no backend, or `/index.html` for the real one.

`dev.html` accepts flags to reach each state of the app:

| Flag | Shows |
| --- | --- |
| `?rich` | Lots of progress for you and one friend, some of it today |
| `?full` | A finished A2Z sheet for both |
| `?many` | 50 friends (the limit) and 11 requests |
| `?auth` | The sign-in screen |
| `?solo` | No friends yet |
| `?slow` | Every request takes 1.5 s: loading states |
| `?fail` | Loading progress fails: the error screen |

In the browser console, `__partner('two-sum')` simulates a live tick from the friend on your sheet, and `__failNext = true` makes the next save fail.

## How it's built

Plain HTML, CSS and ES modules (`index.html`, `style.css`, `app.js`), served as static files. Supabase provides auth, the Postgres tables, row-level security and realtime; four small Edge Functions handle sign-up, auto-tick, password recovery and account deletion. supabase-js is self-hosted in `vendor/` because some networks block the CDN.

```
app.js, style.css, index.html   the client: sheet, sign-in, sync
social.js                       Friends, Discover and Settings
data/problems.json              both sheets, generated from raw/ by scripts/build-data.mjs
supabase/schema.sql             the original two-person tables
supabase/migrations/            what the public version changes on top
supabase/functions/             Edge Functions: signup, leetcode, recover, account
sw.js, manifest.json, icons/    installable app
test/                           mock Supabase, dev.html builder, database and function tests
scripts/build-site.mjs          copies the site to dist/ for Vercel (vercel.json)
```

More detail in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): data model, security, how auto-tick avoids re-ticking, and the caching rules.

## Updating the problem lists

The sheets come from scraped lists in `raw/`. After editing them:

```bash
node scripts/build-data.mjs     # rewrites data/problems.json
node scripts/problems-sql.mjs   # rewrites supabase/problems.sql; apply it before deploying, or new ids can't be ticked
```

A problem's id is its LeetCode slug, which is what lets the two sheets share ticks. Don't edit `data/problems.json` by hand.

## Credits

Problem lists: Striver's A2Z DSA Sheet by [takeuforward](https://takeuforward.org) and [NeetCode 250](https://neetcode.io/practice) by NeetCode. This project only links to their problems and is not affiliated with them, LeetCode, GeeksforGeeks or Code360. Font: [Anek Latin](https://fonts.google.com/specimen/Anek+Latin).
