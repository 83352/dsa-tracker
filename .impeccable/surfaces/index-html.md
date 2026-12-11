---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["style.css","app.js"]
---

## Scope
The whole app (index.html): boot, sign-in/sign-up, name setup, load failure, top bar + sheet tabs, the two-person progress header, Up next, Today strip, the muggulu map, filters, section list, rows, toast, empty/error states. Mode: Operate. Two users (Teja + partner), daily, laptop at a desk while solving and phone to check on each other. Interview (2026-12-10): replace the reservation-chart look entirely; frustrations: flat/cheap, hard to scan, phone feels like shrunk desktop, motion not smooth; benchmark Apple (calm, spacious, physical motion); both themes follow system; first view = both people's progress; comfortable rows; add Up next + Today strip (from progress.done_at, read only); custom webfont ok; motion = quiet + rare moments; must keep partner-tick highlight + toast and difficulty/status filters; green/pink shades may be retuned.

## Direction contract
THESIS: Practice as a morning muggulu: the whole sheet is a rice-flour dot grid drawn one dot a day, your green and your partner's pink filling it in, and a looped line closing around every problem you have both solved. It refuses the category default of hero progress rings over a checkbox list.

OWN-WORLD: Swept-earth ground (dark: wet charcoal-brown before dawn; light: cool lime-washed stone, never cream), rice-flour white as the only line colour in dark, deep earth ink in light. Three powder colours and nothing else: parrot green = you, rani pink = partner, turmeric = Up next only. All neutrals from one ramp tinted from the ground. Anek Latin (Ek Type) for everything, tabular figures for counts. Hairline rules, no cards, no pills; dots are the only round shapes besides the checkbox.

STORY: Open the app and see at once how far each of you has come and what each did today; your next problem is waiting in one tap; tick it, watch your dot land in the grid, and see your partner's pink dot drop in live.

FIRST VIEWPORT: Top bar (wordmark of two powder dots, sheet tabs, account). Left column: two people side by side, large counts / total and "today" counts, then the Up next block (turmeric label, title, meta, Open + Mark solved). Right: the muggulu map, one cluster of dots per section, tap to jump. Below: Today strip, filters, then section rows. Phone: people + Up next first, map as a compact band, Up next mirrored in a bottom bar once scrolled past.

FORM: Grounded candidate 6 of 7 (Telugu muggulu / kolam dot grid). seed:ff02dd1352c04749. Raises: from the exposure record, all neutrals from one strict tonal ramp; from the vertical feed, the next item is always waiting one tap away; from the orienteering map, the partner's layer never alters yours (pink sits beside green); from the transit diagram, one colour reserved for exactly one job (turmeric = Up next).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Signature interaction
Ticking: your dot in the map fills with a spring (scale 0.4 to 1, 280 ms) in step with the row's check drawing in. Both solved: a thin rice-white loop draws around the dot (stroke-dashoffset, 420 ms). Rare moments: a section complete draws one loop around its whole cluster; a live partner tick drops its pink dot in and rolls their count. Motion grammar: 150 to 300 ms, spring for things you touch, exponential ease-out for things that arrive, transform/opacity (plus SVG stroke) only, interruptible, reduced-motion keeps short fades.

## Unresolved
None.
