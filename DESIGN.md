---
name: DSA Tracker
description: A two-passenger reservation chart for Striver's A2Z and NeetCode 250.
colors:
  chart-paper: "#f7f9f6"
  greenbar-band: "#edf2eb"
  raised-white: "#ffffff"
  hover-wash: "#e6ece4"
  ink: "#17201b"
  ink-secondary: "#4b5650"
  ink-tertiary: "#5d6862"
  rule: "#dde4dc"
  rule-strong: "#c2ccc3"
  stamp-green: "#16975a"
  stamp-green-text: "#0d7444"
  stamp-pink: "#d8387a"
  stamp-pink-text: "#b8245f"
  pink-wash: "#fbe7ef"
  signal-blue: "#2251c7"
  medium-amber: "#b26a00"
  hard-red: "#c0322b"
  night-coach: "#0d1424"
  night-band: "#111a2e"
  night-ink: "#e9eef6"
  night-stamp-green: "#35cf88"
  night-stamp-pink: "#ff6fa6"
typography:
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  title:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  figure:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    letterSpacing: "-0.02em"
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 650
    letterSpacing: "0.04em"
  caption:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 750
    letterSpacing: "0.06em"
  meta:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  secondary:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 500
  name:
    fontFamily: "system-ui, -apple-system, Segoe UI Variable Text, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 650
rounded:
  seat: "2px"
  berth: "5px"
  control: "8px"
  panel: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "44px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.chart-paper}"
    rounded: "{rounded.control}"
    height: "46px"
  button:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "40px"
  input:
    backgroundColor: "{colors.raised-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "40px"
  berth-mine:
    backgroundColor: "{colors.stamp-green}"
    rounded: "{rounded.berth}"
    size: "22px"
  berth-partner:
    backgroundColor: "{colors.stamp-pink}"
    rounded: "{rounded.berth}"
    size: "22px"
---

# Design System: DSA Tracker

## Overview

A two-passenger reservation chart. Every problem is one printed line with two berth cells, yours and your partner's, stamped as you solve. Light theme is continuous chart paper (cool white, a pale greenbar band on every other group of three lines); dark theme is the same chart read in a night coach (deep indigo-blue, paper-white ink). The theme follows the system. Operate mode: the world contributes palette, density and one signature move (the stamped berth and the seat map); controls stay standard web controls.

## Colors

- **Identity:** stamp green = you, stamp pink = partner. These two hues mean a person and nothing else. Text in them uses the `-text` variants (AA on paper).
- **Neutrals:** chart paper ground, greenbar band, hover wash, three ink levels, two rule weights. Every ink/ground pair is ≥ 4.5:1 in both themes.
- **Signal blue:** TUF marker and focus ring only.
- **Difficulty:** amber (Medium) and red (Hard) appear only in the difficulty notches and the manifest split dots; Easy is neutral, so green is never "easy".

**Named rule: two inks.** Green and pink are people, never status, success or decoration.

## Typography

One family: the platform UI sans, with tabular figures everywhere. Scale: 12 (labels, meta) · 13–14 (secondary) · 15 (body, rows, section names) · 16 (passenger names) · 24 (counts) · 26 (gate titles). Section codes (01, 02…) carry the sheet's real order.

## Layout

Single column, max 1040px, 24px gutter (14px under 720px). The manifest sits on top: passengers left, seat map right at ≥ 900px; stacked below that. Filter bar, then the coach list. Under 720px the tabs take a full-width second row in the sticky top bar, filters wrap (search full width, two selects, expand all), the tier label hides and difficulty shows notches only.

## Elevation & Depth

Flat chart: hairline rules, no cards in the app. Shadow appears only on things that float (gate panel, toast): `0 10px 30px -8px` plus a tight contact shadow.

## Shapes

Four radii: 2px (seats, notches, marks), 5px (berths, rows, tabs, small focus shapes), 8px (controls), 12px (gate panel, toast). Square-ish everywhere; no pills.

## Components

- **Berth (signature):** 22px square (24px on touch, 40px hit column). Empty = 1.5px rule border (partner's is dashed). Stamping drops the fill in from scale 1.45 / −8° with a spring and a short press-in on the cell; unticking fades out faster than it arrived. Partner berth shows their initial.
- **Seat map:** one 7×16px seat per problem (5×13 on phones), top half you, bottom half partner, grouped by section with a wider gap; each section group is a link that opens and scrolls to that section.
- **Coach (section):** disclosure button with chevron, two-digit code, name, green and pink tallies over the total, and a two-track extent bar (transform: scaleX). Open state persists per device; first visit opens the first section.
- **Line (row):** berths, problem link (external-arrow icon on hover/focus), fixed meta slots (TUF · tier · difficulty). Greenbar banding on lines 4–6 of every six. A partner tick that arrives live tints the row pink-wash until you hover, focus or look at it for 2.5s.
- **Tabs:** underline tabs with a sliding ink bar, arrow-key roving focus.
- **Toast:** inverted ink pill-free bar, bottom centre, announces partner solves and save failures.

## Motion

Spring (`linear()` approximation, ~4% overshoot) for arrivals; `cubic-bezier(0.16,1,0.3,1)` for fades; exits faster than entrances. Only transform and opacity animate. Section expand: rows stagger in (16ms steps, max 14) and later sections glide via FLIP; collapse fades rows, then FLIPs. All interruptible (Web Animations, cancelled on re-toggle). Reduced motion: no movement, short opacity fades kept.

## Do's and Don'ts

### Do:
- Keep every count in tabular figures.
- Update rows in place; never re-render the list for a tick (focus must survive).
- Keep touch targets ≥ 44px.

### Don't:
- Use gradients, glass, glows, pills or nested cards.
- Use green or pink for anything but the two people.
- Turn the chart into a costume: no dot-matrix fonts, ruled-paper images or ticket stubs.
