# Product

<!-- impeccable:product-schema 1 -->

_Written from the redesign brief of 2026-12-10 (no interview round; facts below come from that brief and the code)._

## Platform

web

## Users

Exactly two people: Teja and his girlfriend, both students preparing for coding interviews. Each signs in to their own account and works through the same two problem sheets. They open it on laptops at a desk while solving problems (LeetCode / takeuforward in another tab) and on phones to check where the other one is.

## Product Purpose

A shared checklist for Striver's A2Z (438 problems) and NeetCode 250 (250 problems). Tick a problem when solved; the partner sees the tick live. Success: both keep a steady streak and always know what to do next and how the other is doing.

## Positioning

It is a two-person ledger, not a solo tracker or a social leaderboard: every row shows both people's state side by side ("me" green, "partner" pink), and the two sheets share ticks for the 134 problems they have in common.

## Operating Context

- Used daily alongside LeetCode and takeuforward.org; each row links out (TUF-only problems are marked TUF).
- Ticks are optimistic and sync through Supabase realtime; the tab catches up when it regains focus.
- Sections (A2Z steps, NeetCode topics) are long collapsible groups; open state persists per device.

## Capabilities and Constraints

- Username + password sign-in; sign-up through the `signup` Edge Function, capped at 2 accounts; display-name setup on first login.
- Filters: search, difficulty, status (todo / mine / partner-not-me / both), expand/collapse all.
- Plain static HTML/CSS/ES modules, no build step, no heavy dependencies; supabase-js from jsdelivr. `config.js` and `data/problems.json` are not edited by hand.
- ~450 rows can be on screen at once; must stay smooth.
- A2Z TUF-only problems have no difficulty, only a tier (Basic / Core / Pro).

## Brand Commitments

- Name: "DSA Tracker".
- Green = me, pink = partner (the two people's identity colours).
- Dark and light themes (follows the system).

## Evidence on Hand

Real problem data in `data/problems.json`. No logo, no imagery. No stats or claims beyond the users' own progress.

## Product Principles

1. The next unsolved problem is always one glance away.
2. Both people's progress is visible together, never one hidden behind the other.
3. Ticking is instant and feels good; nothing waits on the network.
4. Calm and dense: a working tool used daily, not a dashboard to admire.

## Accessibility & Inclusion

Keyboard operable, visible focus, WCAG AA contrast in both themes, touch targets ≥ 44px on phones, honours `prefers-reduced-motion`.
