# Product

<!-- impeccable:product-schema 1 -->

_Written from the redesign brief of 2026-12-10; confirmed in an interview round the same day. Public version (friends, Discover) decided 2026-12-22._

## Platform

web

## Users

Students preparing for coding interviews, in small groups of friends. It began as a private tracker for two people, who still use it. Each person has their own account and works through the same two sheets. They open it on laptops at a desk while solving problems (LeetCode / takeuforward in another tab) and on phones to check where a friend is.

## Product Purpose

A shared checklist for Striver's A2Z (453 problems) and NeetCode 250 (250 problems). Tick a problem when solved; the friend looking at your sheet sees the tick live. Success is daily consistency, not a deadline or finishing first: each solves something most days, and seeing a friend's progress keeps both going.

## Positioning

It is a side-by-side ledger, not a social leaderboard: every row shows you and the friend you chose ("me" green, "friend" pink; up to six friends at once), and the two sheets share ticks for the 134 problems they have in common. Friends go at their own pace, usually in different sections; the friend side is for glancing at where the other is and being nudged by it, not for racing or comparing scores.

## Operating Context

- Used daily alongside LeetCode, GeeksforGeeks and takeuforward.org; each row links out (TUF-only problems are marked TUF; problems that are paid-only on LeetCode or TUF+ only open a free copy on GeeksforGeeks or Code360, marked GfG / C360; the 6 with no free copy are marked TUF+).
- Ticks are optimistic and sync through Supabase realtime; the tab catches up when it regains focus.
- Sections (A2Z steps or NeetCode topics) fold open in place, any number at once; the dot map jumps to one. Every visit starts folded.
- Notes and Revisit dates are private to each person. The sheet works offline and sends changes later.
- Auto-tick: each person can link their LeetCode and GeeksforGeeks usernames; accepted submissions tick matching problems (usually within 15 min, and when the app opens or regains focus). Manual unticks stick; problems that open on TUF or Code360 are never auto-ticked; for those, the app asks "Did you solve it?" when you come back.
- Installable app (PWA) at https://dsamates.vercel.app (the private version ran at dsa.tejam.tech); used from the home screen on phones.

## Capabilities and Constraints

- Username + password sign-in; optional recovery email; sign-up through the `signup` Edge Function with a human check and an account cap.
- Up to 50 friends. Progress is visible to accepted friends only. Discover lists new accounts by default (changed from opt-in 2026-12-23, Teja's call), shows only name, username and total solved, and can be turned off in Settings; sign-up says so. Block and report exist everywhere a stranger can appear.
- Search across problems, friends and pages. Filters: difficulty, status (todo / mine / friend-not-me / both / with a note).
- Progress page: Revisit list, dot calendar, day-by-day list, finish estimate from your own pace.
- Plain static HTML/CSS/ES modules, no framework or bundler, no heavy dependencies; supabase-js self-hosted in `vendor/` (some networks block jsdelivr). `data/problems.json` is not edited by hand.
- Filtering can put ~450 rows on screen at once; must stay smooth.
- A2Z TUF-only problems have no difficulty, only a tier (Basic / Core / Pro).

## Brand Commitments

- Name: "DSA Mates" (was "DSA Tracker").
- Green = me, pink = the friend being compared. Up to 6 friends at once (4 on phones): a second friend is blue; with three or more, pink gets brighter with how many solved it, and rows show their initials.
- Dark and light themes (follows the system unless changed in Settings).

## Evidence on Hand

Real problem data in `data/problems.json`. No logo, no imagery. No stats or claims beyond the users' own progress.

## Product Principles

1. The next unsolved problem is always one glance away.
2. You and the chosen friend are visible together, never one hidden behind the other.
3. Ticking is instant and feels good; nothing waits on the network.
4. Calm and dense: a working tool used daily, not a dashboard to admire.
5. Encourage, don't rank: a friend's progress motivates; no leaderboards, "ahead/behind" framing or competitive scoring.

## Accessibility & Inclusion

Keyboard operable, visible focus, WCAG AA contrast in both themes, touch targets ≥ 44px on phones, honours `prefers-reduced-motion`.
