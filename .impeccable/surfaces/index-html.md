---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["style.css","app.js"]
---

## Scope
The whole app (index.html): sign-in/sign-up, name setup, tabs, scoreboard, filters, sections list, rows, toast, loading/empty/error states. Mode: Operate. Two users (Teja + partner), daily, desk + phone.

## Direction contract
THESIS: The tracker is a two-passenger reservation chart. Every problem is one printed line with two berth cells, yours and your partner's, stamped as you solve. It refuses the category default of one checkbox per row under a pair of hero progress cards.

OWN-WORLD: Continuous-feed chart paper: light theme is cool white stock with pale greenbar bands every third line; dark theme is the same chart read in a night coach, deep indigo-blue ground with paper-white ink. One workhorse sans (system UI stack); tabular figures for every count. Ink green = you, ink pink = partner, stamped as solid square cells; a single signal amber for TUF/links. Hairline rules, no cards, no pills: a row is a line, a section is a coach.

STORY: Open the app, see at once how far each of you has travelled through the whole sheet, jump to a coach (section), stamp the next berth, and watch the partner's stamp land live.

FIRST VIEWPORT: Top bar: wordmark, sheet tabs, sign-out. Below, the seat map: the whole sheet as two tracks of tiny berth cells (one per problem, gaps between coaches), you above, partner below, each with name, count and percentage at the left. Then a one-line filter bar (search grows, two selects, expand all). Then the coach list; each coach header shows its number, name, both counts and a split extent bar.

FORM: Grounded candidate 4 of 7 (Indian Railways reservation chart). seed:646f37b68307dafa. Raises: from the gate board, a partner's new stamp stays marked (tinted) until you've seen it; from the split-flap board, columns never move, only cells change state; from the acetate manual, the seat map draws each coach's extent in proportion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Signature interaction
Stamping a berth: the cell drops in like a rubber stamp (scale 1.25 to 1, opacity in, 220ms spring-like ease), and the matching cell in the seat map fills in sync. Motion grammar: 150-250ms state changes, coach expand/collapse animated with transform/opacity, staggered row entrance capped at ~12 rows, all reduced under prefers-reduced-motion.

## Unresolved
None.
