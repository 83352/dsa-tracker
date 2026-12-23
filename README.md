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

<img src="docs/screenshots/sheet-light.png" alt="The sheet: both people's counts and the next problem beside the dot map, today's solves, then every section as a list that unfolds" width="900">

</div>

## What it does

Both sheets in one place: all **453** problems of Striver's A2Z and the **250** of NeetCode 250. The **134** problems that appear in both share a single tick: solve Two Sum once and it counts on both sheets.

**Working through the sheet**
- **Up next.** The first unsolved problem in the section you last worked in sits at the top, with *Open problem*, *Mark solved* and *Skip*.
- **The dot map.** One dot per problem. Pick a group to jump to that section, or a dot to go to that problem. A dot gets a ring when you've both solved it.
- **Search.** <kbd>/</kbd> or <kbd>Ctrl K</kbd> finds any problem, friend or page. <kbd>j</kbd> <kbd>k</kbd> move, <kbd>x</kbd> ticks, <kbd>o</kbd> opens, <kbd>e</kbd> shows details, <kbd>[</kbd> <kbd>]</kbd> change section.
- **"Did you solve it?"** Open a problem and come back, and the app asks: Solved, Solved with help, or Not yet.
- **Auto-tick.** Link your LeetCode or GeeksforGeeks username and solved problems tick themselves, every 15 minutes and whenever the app opens. Unticking by hand sticks.

**Remembering it**
- **Notes and Revisit.** Write a private note on any problem and pick when it should come back: 3 days, a week, 3 weeks or 2 months. Each time you still remember it, the gap grows.
- **Progress.** A calendar of the last weeks for you and your friend, what you solved each day, and roughly when you'd finish.

**With friends**
- **Side by side.** Green is you, pink is the friend you pick. Compare several at once (up to 6 on a computer, 4 on a phone): the brighter the pink, the more of them solved it, and each row shows who. Their ticks appear live. A line under the map shows which other friends solved something today.
- **Private by default.** Add up to 50 friends by username or invite link. Only friends you accept see which problems you solved; notes are never shared. *Discover* shows others your name, username and total solved; you can turn it off.

**Anywhere**
- **Works offline.** The sheet opens from a saved copy, and ticks made offline are sent when the connection returns.
- **Installable**, with light, dark or system theme.

Problems open on LeetCode. A2Z problems with no LeetCode version open on GeeksforGeeks (**GfG**) where it has the same problem, because GfG solves can tick themselves; the 17 it lacks open on takeuforward (**TUF**). Problems that are paid-only on LeetCode, or that need TUF+ to submit on takeuforward, open a free copy instead: on GeeksforGeeks (**GfG**) or Code360 (**C360**). Six have no free copy anywhere and are marked **TUF+** (they need a TUF+ subscription); *Free links only* hides them.

<table>
  <tr>
    <td width="68%"><img src="docs/screenshots/progress.png" alt="Progress page: problems due to revisit and a dot calendar for both people"></td>
    <td width="32%"><img src="docs/screenshots/phone.png" alt="The sheet on a phone, with pages in a bar at the bottom"></td>
  </tr>
  <tr>
    <td width="68%"><img src="docs/screenshots/sheet-dark.png" alt="The sheet in dark mode"></td>
    <td width="32%"><img src="docs/screenshots/friends.png" alt="Friends page: requests, friends and invite link"></td>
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
| `?offline` | Nothing loads or saves; opens from the saved copy |
| `?nomarks` | The notes table is missing: notes and Revisit are hidden |

In the browser console, `__partner('two-sum')` simulates a live tick from the friend on your sheet, and `__failNext = true` makes the next save fail.

## How it's built

Plain HTML, CSS and ES modules (no framework, no bundler), served as static files. Supabase provides auth, the Postgres tables, row-level security and realtime; four small Edge Functions handle sign-up, auto-tick, password recovery and account deletion. supabase-js is self-hosted in `vendor/` because some networks block the CDN.

```
index.html, style.css           markup and styles
app.js                          sign-in, page routing, start-up
core.js, data.js                shared state and helpers; loading, saving, offline queue, live ticks
sheet.js, details.js            the sheet page; one problem up close (note, Revisit)
palette.js, progress.js         search; the Progress page
social.js, links.js             Friends, Discover, Settings; auto-tick connections
home.js, theme.js, boot.js      signed-out home; light/dark; what to show if the app fails to load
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
