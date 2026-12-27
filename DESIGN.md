---
name: DSA Mates
description: Morning muggulu. The sheet as a rice-flour dot grid, green for you, pink for your friend, a drawn loop where you both solved.
colors:
  ground: "#f1f4f3"
  raised: "#ffffff"
  sunk: "#e6ebea"
  rule: "#d6dcdb"
  rule-soft: "#e3e8e7"
  dot: "#cdd4d3"
  pulli: "#7f8a89"
  ink: "#161a1a"
  ink-2: "#4f5857"
  ink-3: "#6c7676"
  parrot-green: "#178a4e"
  parrot-green-ink: "#13773f"
  rani-pink: "#c92d6c"
  rani-pink-ink: "#b0245c"
  turmeric: "#e2a015"
  turmeric-ink: "#8a5a00"
  on-turmeric: "#1b1915"
  second-friend-blue: "#2563d6"
  second-friend-blue-ink: "#1f55bb"
  sign-out-red: "#b3261e"
  ground-dark: "#13110e"
  raised-dark: "#1b1814"
  ink-dark: "#f1ece2"
typography:
  display:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "44px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  section:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.005em"
  caption:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  box: "7px"
  control: "10px"
  row: "12px"
  bar: "16px"
  dot: "50%"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  s8: "64px"
components:
  button-default:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-next:
    backgroundColor: "{colors.turmeric}"
    textColor: "{colors.on-turmeric}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    height: "44px"
  tabs:
    backgroundColor: "{colors.sunk}"
    textColor: "{colors.ink-2}"
    rounded: "12px"
    padding: "3px"
  input:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "48px"
  check-box:
    backgroundColor: "transparent"
    rounded: "{rounded.box}"
    size: "22px"
  check-box-checked:
    backgroundColor: "{colors.parrot-green}"
    textColor: "{colors.ground}"
  problem-row:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.row}"
    height: "56px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.label}"
    rounded: "14px"
    padding: "12px 18px"
  next-bar:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.bar}"
    padding: "8px 8px 8px 16px"
---

# Design System: DSA Mates

## Overview

**Creative North Star: "Morning Muggulu"**

The sheet is a rice-flour dot grid swept onto the ground at dawn. Every problem is one dot (pulli). You and a friend fill it in over months: parrot green is you, rani pink is your friend, and where you have both solved a problem a thin rice-white loop is drawn around the dot. Turmeric appears for one thing only, the problem that is Up next. The light theme is cool lime-washed stone (never cream); the dark theme is wet swept earth before dawn with rice-flour white as the only line colour.

The interface is quiet so the dots can carry meaning. Every neutral comes from one ramp tinted from the ground, there is no decorative colour, and hierarchy comes from size, weight and space rather than boxes. The page is a daily tool for you and a friend at a desk or on a phone: it opens on the next problem, with the whole sheet as a dot map beside it.

It refuses the category default of hero progress rings above a checkbox list, and it refuses any colour that is not one of the three powders.

**Key Characteristics:**
- Dot grid as the primary data display: one dot per problem, grouped in one cluster per section.
- Three powders only: green (you), pink (friend), turmeric (Up next).
- One tinted neutral ramp; light and dark are the same system, not two.
- Flat surfaces with hairline rules; shadows only on things that float (active tab, toast, phone bar).
- Springy, small motion on transform and opacity; two rare moments (a finished-section loop, a live friend tick).

## Colors

A tinted-neutral ground with three powder colours, each with exactly one meaning.

### Primary
- **Parrot Green** (#178a4e; dark #38bf78): you. Your count dot, your checked box, your solved dots, your today count. Ink variant (#13773f; dark #5bd493) for green text on the ground.

### Secondary
- **Rani Pink** (#c92d6c; dark #ee6aa0): your friend. Their count dot, their solved dots, the friend marker in each row, live-tick toasts. Ink variant (#b0245c; dark #f48ab5) for pink text. Also the border of a field with a wrong value.

### Tertiary
- **Turmeric** (#e2a015; dark #f0b230): Up next and nothing else. The Up next dot (beside the title, on the map and in its section's strip), the Up next action button. Ink variant (#8a5a00; dark #f5c15a) for the small "Up next" label text; text on a turmeric fill is #1b1915.

### Neutral
- **Lime-washed Stone** (#f1f4f3; dark #13110e): page ground.
- **Raised White** (#ffffff; dark #1b1814): inputs, active tab, phone bar.
- **Sunk** (#e6ebea; dark #0f0d0b): tab trough, hover wash, message wells.
- **Rule** (#d6dcdb) and **Rule Soft** (#e3e8e7): section dividers and row dividers. Dark: #2c2721 and #221e19.
- **Dot** (#cdd4d3; dark #36302a): empty scrollbar and unfilled friend marker.
- **Pulli** (#7f8a89; dark #a59c8d): the unsolved dot in the map.
- **Ink** (#161a1a; dark #f1ece2): text, primary button, toast, and the loop stroke. **Ink 2** (#4f5857) for secondary text, **Ink 3** (#6c7676) for tertiary and chevrons.

### Named Rules
**The Three Powders Rule.** Green means you, pink means your friend, turmeric means Up next. Three exceptions, and no more: blue for the second of exactly two friends, red (`--danger`) for Sign out, and pink ink as the border of a field with a wrong value. Everything else, such as difficulty, tiers, TUF badges and error messages, is neutral ink.

**One Pink Rule.** With one friend on the sheet, pink is that friend. With exactly two, the second gets blue (`--p2` #2563d6; dark #5b9dff) and a dot is cut into equal slices, one per person who solved it (Teja's call, 2026-12-23); blue has no other use. With three or more (up to 6, 4 on phones), friends share pink: pink says how many solved it, from 40% to full, and the ring waits for everyone; who solved it is told by initials in each row. On Friends, Discover and Settings people are listed in plain ink; the pink dot marks whoever is on your sheet.

**The Loop Is Ink Rule.** The "both solved" loop and the finished-section loop are drawn in the ink colour (rice-flour white in dark), never in green or pink, so the loop reads as shared and not as either person's.

**The One Ramp Rule.** Every neutral is a step on the single ramp tinted toward the ground. No pure grey, no cream.

## Typography

**Font:** Anek Latin (self-hosted variable woff2, weights 100 to 800, latin subset, 45 KB, `font-display: swap`), falling back to `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`. One family for everything. Numerals are tabular on the whole body so counts do not jitter as they roll.

### Hierarchy
- **Display** (600, 56px, 1, -0.035em; 44px on phones): the two solved counts. The signed-out home headline scales to 80px.
- **Headline** (600, 34px, 1.1, -0.02em): gate headings (sign in, name, failure).
- **Title** (600, 24px, 1.2, -0.015em; 21px on phones): the Up next problem, page parts, dialog and empty-state titles.
- **Section** (600, 18px, -0.01em): section names and the wordmark (700).
- **Body** (500, 16px, 1.5): problem names; 400 for ledes and form text.
- **Label** (600, 14px, +0.005em): buttons, tabs, field labels, person names, tallies.
- **Caption** (400 to 600, 12.5px): hints, meta (difficulty, tier), legend, LeetCode link line. Sub-step headings are 12.5px 600 in ink-2. Badges are 11px.

Body copy measure stays short (help text caps at 46ch, waiting text at 22ch).

## Layout

Page max width 1200px plus 40px gutters (20px on phones), 64px top bar (56px on phones). Spacing is a 4px scale (4 to 64).

**Sheet page:** top bar with the sheet switch on the left and Progress, Friends, Settings and search on the right. Then a hero of two columns (440px and the rest): both people's counts above Up next, beside the dot map with its legend. Counts, Up next, the filters and the first section fit one laptop screen (1366x768). Under it, the search box and filters; then every section as a row (name, tallies, its own strip of dots) that folds open in place under a sticky heading. Other pages are one 760px column. Up to 1080px the hero is one column.

**Phones (up to 760px):** the switch and search fill the top bar, the map becomes a sideways strip, filters sit two to a row. Pages move to a bar at the bottom; the Up next bar sits on top of it once Up next scrolls away. Rows become two lines and the whole row opens the problem. Dialogs rise from the bottom and drag down to close; search fills the screen.

Problem rows: 44px your check, 28px friend marker, name, 44px details button, then chip and difficulty flush with the section's right edge. Dividers start at the name.

## Elevation & Depth

Flat. Separation comes from hairline rules (`--rule`, `--rule-soft`), the sunk tone, and the raised white tone. Shadows exist only for things that lift off the page.

**Shadow Vocabulary**
- **Tab ink** (`0 1px 2px rgba(0,0,0,.08), 0 2px 8px -2px rgba(0,0,0,.1)`): the sliding active-tab plate.
- **Float large** (`0 2px 6px rgba(27,25,21,.08), 0 24px 48px -16px rgba(27,25,21,.28)`): toast and phone Up next bar. Dark values are heavier black.
- **Focus halo** (`0 0 0 3px` ink at 12%): focused inputs. Not a depth cue.

### Named Rules
**The Flat Until Floating Rule.** A surface that sits in the page has no shadow. Only dialogs, the toast, the question card and the switch plate cast one.

## Shapes

Soft but not pill-shaped. Controls 10px, rows and hover washes 12px, check boxes 7px (a square, not a circle: a circle belongs to dots), toast 14px, phone bar 16px, tab trough 12px with 9px plates. Dots, person markers and the Up next dot are true circles. The only outline shapes are the loops: a circle around a both-solved dot and a pill-shaped rounded rectangle around a finished section cluster.

## Components

### Buttons
Quiet, 44px tall, 10px radius, 600 weight at 14px. **Default** is raised white with a rule border. **Primary** is ink fill with ground text. **Next** is turmeric fill with near-black text and is used only for the Up next actions. **Quiet** is transparent with secondary ink and a sunk wash on hover. A wide variant is 48px at 16px. Hover (only on hover-capable devices) darkens the border or fill; press scales to 0.97 with the spring; disabled is 45% opacity; busy is 70%. Focus is a 2px ink outline offset 2px.

### Switch with sliding plate
Two or three choices in a sunk trough (3px padding, 12px radius). One raised plate slides to the chosen one with a 420 ms spring, `transform` only. Settings and Revisit use the same look on native radio buttons.

### Up next
A 12px turmeric dot hung in the left margin, the problem name at title size (itself a link), a meta line whose "Up next" is turmeric-ink, then Open problem (the one turmeric button), Mark solved and Skip.

### The map (muggulu)
One group per section: one dot per problem, five rows filled column by column (8px dots, 13px pitch; 10px and 16px from 1280px wide, where the map would otherwise leave half its column empty), and a short name under it (`SHORT` in core.js). On phones three rows of 5px dots at 8px pitch, in a strip that scrolls sideways. Unsolved dots are pulli at reduced scale; solved are full size in green, pink, or split when both, ringed by a thin ink loop. A section you both finished gets one loop around all its dots. Pointing at a dot names the problem.

### Section rows
Name, counts (or "12 problems" while nobody has started) and the section's own dots in two rows, at least 60px tall. A section you finished gets a small ringed green dot after its name.

### Problem rows and check box
60px minimum, 12px radius, sunk wash on hover. Your check is a 22px square in a 44px target; checked is a green fill with a drawn tick. The friend marker is a 10px ring that fills pink. Solved names dim to ink-2. Difficulty is ink-2; Hard is ink at 600. The details button shows on hover, always on phones, and stays visible when the problem has a note or Revisit date. A live friend tick carries a pink wash until seen. A finished group folds to one line, "All 6 solved".

### Home page (signed out)
It shows instead of telling: the hero, auto-tick and Revisit are working examples built from the app's own parts, with sample people, and nothing in them is saved. Pairs of text and example share one column grid (1fr and 1.35fr), the closing invitation mirrors the hero. No icon cards, no numbers about users.

### Dialogs, search, toast, question
Raised surface, 16 to 20px radius, large float shadow, 300 ms rise. Search is one input over a list; the selected row has a sunk wash. The toast is an ink pill with a green or pink dot and may hold one or two actions (Add a note, Undo). The "Did you solve it?" card sits where the toast does and pushes it up.

### Lists of people and Settings rows
Friends: what waits for you comes first (Requests), then the form to add somebody, then your friends, then the people who have not answered. One button per person in the row; everything rarer is behind "more".
Settings: a title and one line of explanation on the left, the control on the right. A row with a single button or switch keeps both side by side on phones; a row with fields puts them underneath. The password form stays behind its button until somebody asks for it. Keys are drawn as small raised caps.

### Dot calendar
Progress page: one dot per day, seven rows, one column per week, in the same green, pink and split-with-loop language. A day without a solve is a small pulli dot. No intensity scale: it shows whether, not how much.

### Inputs and filters
48px tall in forms, 44px for filters; 10px radius, raised white, rule border. A filter that is set gets an ink border and bold text. Focus turns the border ink with a 3px 12% ink halo. Invalid is a rani-pink-ink border. Selects are native with a drawn chevron.

## Do's and Don'ts

### Do:
- **Do** use green only for you, pink only for your friend, and turmeric only for Up next.
- **Do** update a tick in place: change the row, the dots, the counts and Up next without re-rendering the list, so keyboard focus survives.
- **Do** animate only `transform` and `opacity` (and stroke-dashoffset on loops). Use the spring (`linear()` curve) for arrivals and presses, `--out` (cubic-bezier(.16, 1, .3, 1)) for fades, `EXIT` in core.js (cubic-bezier(.4, 0, 1, 1)) for departures.
- **Do** honour `prefers-reduced-motion`: keep a 160 ms opacity fade, drop movement, FLIP, rolling counts and loop drawing.
- **Do** draw the loop in ink, 1.25 to 1.6px, at 55 to 70% opacity.
- **Do** gate hover styles behind `(hover: hover)` and keep every touch target at 44px.
- **Do** take every neutral from the one tinted ramp, in both themes.

### Don't:
- **Don't** colour difficulty, tiers, error messages or badges. Neutral ink and weight carry them.
- **Don't** use hero progress rings, gradient fills, or another accent hue.
- **Don't** cast shadows on resting surfaces; only dialogs, the toast, the question card and the switch plate float.
- **Don't** make check boxes round; circles are for dots.
- **Don't** truncate map cluster labels with an ellipsis or let two clusters share the same label; add a short name to `SHORT` instead.
- **Don't** re-render the whole list on a tick, and don't animate layout properties.
- **Don't** stage the two rare moments for ordinary events. The loop around a finished section and the live friend tick (pink wash, marker drop, toast) happen only on those events.
