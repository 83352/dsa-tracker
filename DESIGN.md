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
  ground-dark: "#13110e"
  raised-dark: "#1b1814"
  ink-dark: "#f1ece2"
typography:
  display:
    fontFamily: "Anek Latin, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "56px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.035em"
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
    height: "60px"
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

The interface is quiet so the dots can carry meaning. Every neutral comes from one ramp tinted from the ground, there is no decorative colour, and hierarchy comes from size, weight and space rather than boxes. The page is a daily tool for you and a friend at a desk or on a phone: it opens on how far each of you has come, what each did today, and the next problem one tap away.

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
- **Rani Pink** (#c92d6c; dark #ee6aa0): your friend. Their count dot, their solved dots, the friend marker in each row, live-tick toasts. Ink variant (#b0245c; dark #f48ab5) for pink text. Also used as the invalid-field border and the link-error message.

### Tertiary
- **Turmeric** (#e2a015; dark #f0b230): Up next and nothing else. The Up next dot, the Up next action button. Ink variant (#8a5a00; dark #f5c15a) for the small "Up next" label text; text on a turmeric fill is #1b1915.

### Neutral
- **Lime-washed Stone** (#f1f4f3; dark #13110e): page ground.
- **Raised White** (#ffffff; dark #1b1814): inputs, active tab, phone bar.
- **Sunk** (#e6ebea; dark #0f0d0b): tab trough, hover wash, message wells.
- **Rule** (#d6dcdb) and **Rule Soft** (#e3e8e7): section dividers and row dividers. Dark: #2c2721 and #221e19.
- **Dot** (#cdd4d3; dark #36302a): empty scrollbar and unfilled friend marker.
- **Pulli** (#7f8a89; dark #a59c8d): the unsolved dot in the map.
- **Ink** (#161a1a; dark #f1ece2): text, primary button, toast, and the loop stroke. **Ink 2** (#4f5857) for secondary text, **Ink 3** (#6c7676) for tertiary and chevrons.

### Named Rules
**The Three Powders Rule.** Green means you, pink means your friend, turmeric means Up next. No other meaning may use these hues, and nothing else is coloured. Difficulty, tiers, TUF badges and errors are neutral ink, not colour.

**One Pink Rule.** Only one friend is ever pink: the one chosen in the picker next to their name. On Friends, Discover and Settings people are listed in plain ink; the pink dot appears once, on the friend who is on your sheet.

**The Loop Is Ink Rule.** The "both solved" loop and the finished-section loop are drawn in the ink colour (rice-flour white in dark), never in green or pink, so the loop reads as shared and not as either person's.

**The One Ramp Rule.** Every neutral is a step on the single ramp tinted toward the ground. No pure grey, no cream.

## Typography

**Font:** Anek Latin (self-hosted variable woff2, weights 100 to 800, latin subset, 45 KB, `font-display: swap`), falling back to `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`. One family for everything. Numerals are tabular on the whole body so counts do not jitter as they roll.

### Hierarchy
- **Display** (600, 56px, line-height 1, -0.035em; 44px on phones): the two solved counts only.
- **Headline** (600, 34px, 1.1, -0.02em): gate headings (sign in, name, failure).
- **Title** (600, 24px, 1.2, -0.015em; 21px on phones): the Up next problem title and the empty-state title.
- **Section** (600, 18px, -0.01em): section names and the wordmark (700).
- **Body** (500, 16px, 1.5): problem names; 400 for ledes and form text.
- **Label** (600, 14px, +0.005em): buttons, tabs, field labels, person names, tallies.
- **Caption** (400 to 600, 12.5px): hints, meta (difficulty, tier), legend, LeetCode link line. Sub-step headings are 12.5px, 600, +0.04em tracking, sentence case. Map cluster names are 11.5px 600; TUF badge and kbd hint 11px.

Body copy measure stays short (help text caps at 46ch, waiting text at 22ch).

## Layout

A single centred column: page max width 1180px plus 48px gutters (20px on phones), 64px top bar. Spacing is a 4px scale (4, 8, 12, 16, 24, 32, 48, 64); gaps between groups are 24 to 64, within groups 6 to 12.

The first viewport is a two-column hero (left up to 440px, gap 64px): the two people side by side with counts, then Up next below a hairline; the right column is the muggulu map; a Today strip spans both below a hairline. Below the hero: a filter row, then the section list. At 1040px the hero stacks; at 760px it becomes phone layout: wordmark text and sign-out label hide, tabs fill the bar, the map becomes a horizontal snap-scrolling strip, rows become two lines with meta underneath, and a fixed Up next bar appears at the bottom. At 380px tab text drops to 13px.

Problem rows use a four-column grid: 44px your check, 28px friend marker, flexible name, auto meta. Row dividers are inset to start at the name (72px). Section headers stick under the top bar while their section is open.

## Elevation & Depth

Flat. Separation comes from hairline rules (`--rule`, `--rule-soft`), the sunk tone, and the raised white tone. Shadows exist only for things that lift off the page.

**Shadow Vocabulary**
- **Tab ink** (`0 1px 2px rgba(0,0,0,.08), 0 2px 8px -2px rgba(0,0,0,.1)`): the sliding active-tab plate.
- **Float** (`0 1px 2px rgba(27,25,21,.06), 0 8px 24px -8px rgba(27,25,21,.14)`): defined as `--shadow`; reserved for lifted surfaces.
- **Float large** (`0 2px 6px rgba(27,25,21,.08), 0 24px 48px -16px rgba(27,25,21,.28)`): toast and phone Up next bar. Dark values are heavier black.
- **Focus halo** (`0 0 0 3px` ink at 12%): focused inputs. Not a depth cue.

### Named Rules
**The Flat Until Floating Rule.** A surface that sits in the page has no shadow. Only the toast, the phone bar and the active tab plate cast one.

## Shapes

Soft but not pill-shaped. Controls 10px, rows and hover washes 12px, check boxes 7px (a square, not a circle: a circle belongs to dots), toast 14px, phone bar 16px, tab trough 12px with 9px plates. Dots, person markers and the Up next dot are true circles. The only outline shapes are the loops: a circle around a both-solved dot and a pill-shaped rounded rectangle around a finished section cluster.

## Components

### Buttons
Quiet, 44px tall, 10px radius, 600 weight at 14px. **Default** is raised white with a rule border. **Primary** is ink fill with ground text. **Next** is turmeric fill with near-black text and is used only for the Up next actions. **Quiet** is transparent with secondary ink and a sunk wash on hover. A wide variant is 48px at 16px. Hover (only on hover-capable devices) darkens the border or fill; press scales to 0.97 with the spring; disabled is 45% opacity; busy is 70%. Focus is a 2px ink outline offset 2px.

### Tabs with sliding ink
Two or three sheet tabs in a sunk trough (3px padding, 12px radius). One raised-white plate (`.tab-ink`) slides to the selected tab with a transform spring (420 ms); selected text is ink, others ink-2. The plate is positioned by JS and moves with `transform` only.

### Hero people
Two columns. Each has a 10px colour dot and name (you get a muted "you"), a 56px count with a muted "of N", and a small "today" line whose number takes the person's ink colour only when above zero. Counts roll vertically when they change. A friend who has not joined shows a waiting line instead of a count. The LeetCode link line is caption-sized with a small text button.

### Up next
A hairline above, a 12px turmeric dot, the problem title at 24px, a meta line whose "Up next" key is turmeric-ink, and two buttons: Open (default) and Mark solved (next). The title swaps with a small fade and rise. When everything is solved it becomes a plain sentence. On phones this block is replaced in the viewport by the fixed Up next bar once it scrolls away.

### The map (muggulu)
One cluster per section, flex-wrapped, name below in 11.5px. Cluster labels use short names from the `SHORT` table in app.js (for example "Strings I", "Strings II", "BST", "1-D DP"); the full section name stays in the section header, the link title and the aria-label. Labels wrap to two lines (overflow-wrap) and never truncate, never widen their cluster, and no two labels may read the same. Dots are 8px on a 13px pitch, five rows (3 rows, 5px dots, 8px pitch on phones). Unsolved dots are pulli at 55% scale; solved dots are full size in green, pink, or green with a pink right half when both solved, ringed by a thin ink loop at 55% opacity. A cluster is a link that jumps to its section and washes sunk on hover. Legend below in caption size.

### Today
Two columns, each a colour dot with the person's name and a two-line clamped list of what they solved since local midnight. Problem links are ink with an underline on hover.

### Section header with dot strip
A full-width toggle, 68px minimum: a chevron that rotates 90 degrees with the spring, the section name at 18px, and a tally. The tally shows your count in green-ink and your friend's in pink-ink (both muted when zero), a match count, and a 2-row strip of 6px dots (9px pitch, 30 columns) that mirrors the section so a tick lands visibly. A section you have fully solved gets a small green dot ringed with the loop colour after its name. The header sticks under the top bar while open. On phones the strip drops to a second line.

### Problem rows and check box
A row is 60px minimum, 12px radius, hover wash sunk. Your check is a 22px square with a 1.5px ink-3 border in a 44px touch target (a visually hidden native checkbox sits over it). Checked: green fill and a white tick that draws via stroke-dashoffset; the box springs on press. The friend marker is a 10px ring that fills pink when they solved. The name is 16px 500 with an external-link glyph that fades in on hover or focus; rows you solved dim the name to ink-2. Meta shows a TUF badge (11px, bordered), difficulty and tier in ink-2; Hard is ink at 600, not coloured. A row whose friend tick just arrived live carries a pink wash until seen.

### Toast
A dark pill (ink fill, ground text, 14px radius, large float shadow) centred above the bottom edge with an 8px dot in green or pink to say whose event it is. Springs in from 16px below, fades out at 180 ms. It rises to clear the phone bar when that is visible.

### Phone Up next bar
Fixed 12px from the edges on screens up to 760px: raised white, rule border, 16px radius, large shadow; a 10px turmeric dot, the problem title (600, truncated), and a Next button. Hidden when the in-page Up next is in view.

### Inputs and filters
48px tall in forms, 44px in the filter row, 10px radius, raised white, rule border. Focus turns the border ink with a 3px 12% ink halo. Invalid is a rani-pink-ink border. The search field shows a "/" kbd hint that fades on focus. Selects are native with a drawn chevron.

## Do's and Don'ts

### Do:
- **Do** use green only for you, pink only for your friend, and turmeric only for Up next.
- **Do** update a tick in place: change the row, the dots, the counts and Up next without re-rendering the list, so keyboard focus survives.
- **Do** animate only `transform` and `opacity` (and stroke-dashoffset on loops). Use the spring (`linear()` curve) for arrivals and presses, `--out` (cubic-bezier(.16, 1, .3, 1)) for fades, `--exit` (cubic-bezier(.4, 0, 1, 1)) for departures.
- **Do** honour `prefers-reduced-motion`: keep a 160 ms opacity fade, drop movement, FLIP, rolling counts and loop drawing.
- **Do** draw the loop in ink, 1.25 to 1.6px, at 55 to 70% opacity.
- **Do** gate hover styles behind `(hover: hover)` and keep every touch target at 44px.
- **Do** take every neutral from the one tinted ramp, in both themes.

### Don't:
- **Don't** colour difficulty, tiers, errors or badges. Neutral ink and weight carry them.
- **Don't** use hero progress rings, gradient fills, or a second accent hue.
- **Don't** cast shadows on resting surfaces; only the toast, phone bar and active tab plate float.
- **Don't** make check boxes round; circles are for dots.
- **Don't** truncate map cluster labels with an ellipsis or let two clusters share the same label; add a short name to `SHORT` instead.
- **Don't** re-render the whole list on a tick, and don't animate layout properties.
- **Don't** stage the two rare moments for ordinary events. The loop around a finished section and the live friend tick (pink wash, marker drop, toast) happen only on those events.
