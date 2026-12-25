---
version: alpha
name: Neon Garage
description: A high-energy, electric design system for an esports and gaming platform
colors:
  primary: "#00FF87"
  on-primary: "#0A0A0F"
  secondary: "#7B2FFF"
  on-secondary: "#FFFFFF"
  tertiary: "#FF3366"
  surface: "#12121A"
  on-surface: "#E8E8F0"
  surface-variant: "#1C1C28"
  outline: "#2A2A3A"
  error: "#FF3366"
  on-error: "#FFFFFF"
  background: "#0A0A0F"
typography:
  display-lg:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 64px
    fontWeight: 700
    lineHeight: 1.0
    letterSpacing: "-0.02em"
  display-md:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 1.1
  headline-lg:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.2
  headline-md:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.3
  body-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0.1em
  label-md:
    fontFamily: "Chakra Petch, sans-serif"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0.12em
  caption:
    fontFamily: "Inter, sans-serif"
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.4
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 48px
  gutter: 16px
  page-margin: 16px
rounded:
  none: 0px
  sm: 4px
  md: 8px
  lg: 12px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#33FF9F"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  card-match:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  chip-live:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-error}"
    rounded: "{rounded.full}"
    padding: "{spacing.xs}"
---

## Overview

Neon Garage is built for the electric intensity of competitive gaming. The personality is bold, fast, and unapologetic — it speaks the language of esports arenas, neon-lit battle stations, and split-second decisions.

The system uses a near-black background as a digital arena floor, with vibrant neon green and purple as competing accent lights. Information density is high but structured; readability under pressure is the top priority.

## Colors

The palette operates like stage lighting on a dark arena.

- **Primary (#00FF87):** Neon green — the primary action color and brand signature. Used for CTAs, active states, and key data points. It must feel electric.
- **Secondary (#7B2FFF):** Electric purple — used for secondary actions, featured content highlights, and team/brand purple accents.
- **Tertiary (#FF3366):** Hot pink-red — reserved for live indicators, errors, and critical alerts. It demands immediate attention.
- **Background (#0A0A0F):** Near-black — the arena floor. Never pure black; retains a faint blue undertone for depth.

## Typography

Two typefaces: **Chakra Petch** for impact and **Inter** for endurance.

- **Display & Headlines:** Chakra Petch is angular and mechanically aggressive. Display sizes (48-64px) with tight leading create billboard-scale statements.
- **Body:** Inter provides the endurance needed for long gaming sessions, chat, and data tables. It stays crisp at small sizes on dark backgrounds.
- **Labels:** Chakra Petch uppercase with generous tracking (0.1em+) for caps-lock energy.

## Layout & Spacing

The layout uses a **Dense Grid** optimized for information-rich panels. Multi-column layouts are standard even on medium screens.

Spacing is compact — 16px gutters, 16px page margins. Elements sit close together to maximize visible data. The xl (48px) spacing is reserved for breathing room between major page sections only.

## Elevation & Depth

Elevation is expressed through **Neon Glow** and surface layering, not traditional shadows.

- Surface layers stack from #0A0A0F (deepest) through #12121A, #1C1C28, to #2A2A3A (shallowest).
- Active or focused elements may emit a subtle glow: `0 0 12px rgba(0,255,135,0.3)` for primary, `0 0 12px rgba(123,47,255,0.3)` for secondary.
- Borders are preferred over shadows. Use 1px outline (#2A2A3A) for inactive, #00FF87 for active.

## Shapes

Shapes use **Functional Angularity** — mostly small radii (4-8px). Buttons and cards have a slight bevel that feels machined rather than handcrafted.

The `none` (0px) radius is available for deliberate hard-edge moments like tournament brackets and stat bars.

## Components

### Buttons
- **Primary:** Neon green background with near-black text. Compact padding. Hover brightens the green.
- **Secondary:** Purple background with white text.
- **Ghost:** Transparent with neon green text and 1px border on hover.

### Cards
- Match cards: Surface-variant (#1C1C28) background, 12px radius, 24px internal padding.
- No shadows; rely on surface color differences and subtle borders.

### Input Fields
- Dark surface background (#12121A), 8px radius, subtle outline.
- Focus: Neon green outline with faint glow.

### Chips / Tags
- Live indicator: Pill-shaped, tertiary background, pulsing animation optional.
- Category tags: Surface-variant background, on-surface text.

## Do's and Don'ts

- Do use neon green as the single dominant accent per screen
- Don't place green and purple in equal visual weight — one leads
- Do keep body text in Inter for long-form readability
- Don't use glow effects on more than 2 elements simultaneously
- Do maintain compact spacing for data-dense layouts
- Don't use rounded-lg or higher on small interactive elements