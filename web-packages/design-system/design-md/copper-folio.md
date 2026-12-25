---
version: alpha
name: Copper Folio
description: A luxurious, editorial design system for a high-end creative portfolio platform
colors:
  primary: "#8B6F47"
  on-primary: "#FFFFFF"
  secondary: "#2C2420"
  on-secondary: "#F5EDE4"
  tertiary: "#C7A96E"
  surface: "#FDFAF5"
  on-surface: "#2C2420"
  surface-variant: "#F5EDE4"
  outline: "#D4C8B8"
  error: "#9B3030"
  on-error: "#FFFFFF"
  background: "#FAF6F0"
typography:
  display-lg:
    fontFamily: "Playfair Display, serif"
    fontSize: 72px
    fontWeight: 400
    lineHeight: 0.95
    letterSpacing: "-0.03em"
  display-md:
    fontFamily: "Playfair Display, serif"
    fontSize: 56px
    fontWeight: 400
    lineHeight: 1.0
    letterSpacing: "-0.02em"
  headline-lg:
    fontFamily: "Playfair Display, serif"
    fontSize: 36px
    fontWeight: 400
    lineHeight: 1.15
  headline-md:
    fontFamily: "Playfair Display, serif"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.25
  body-lg:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: 18px
    fontWeight: 300
    lineHeight: 1.7
  body-md:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: 16px
    fontWeight: 300
    lineHeight: 1.65
  body-sm:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0.1em
  label-md:
    fontFamily: "Source Sans 3, sans-serif"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0.14em
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
  xl: 56px
  page-margin: 40px
  card-padding: 32px
rounded:
  none: 0px
  sm: 2px
  md: 4px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
  card-project:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.none}"
    padding: "{spacing.card-padding}"
  divider:
    backgroundColor: "{colors.outline}"
    height: "1px"
---

## Overview

Copper Folio is a luxurious, editorial design system for a high-end creative portfolio platform. The personality is discerning, cultured, and quietly opulent — like a private gallery viewed by appointment only.

The system draws from print editorial traditions: dramatic typographic contrast between serif display faces and light sans-serifs, generous margins, and a muted palette finished with warm metallic accents. Every element should feel like it belongs in a curated exhibition catalog.

## Colors

The palette evokes the warmth of aged materials and precious metals.

- **Primary (#8B6F47):** Burnished copper — the signature metallic tone. Used for brand marks, primary actions, and featured highlights. It carries the warmth of artisan craftsmanship.
- **Secondary (#2C2420):** Rich espresso — the text and heading color. Deep, warm, and never pure black. It provides weight without harshness.
- **Tertiary (#C7A96E):** Light gold — used for hover states, subtle accents, and premium indicators. A complementary metallic that pairs naturally with copper.
- **Surface (#FDFAF5):** Parchment cream — evokes fine art paper. Softer and warmer than white, it reduces the clinical feel of digital displays.

## Typography

**Playfair Display** for impact, **Source Sans 3** for reading.

- **Display:** Playfair Display at 56-72px with negative tracking creates editorial headlines with dramatic presence. The high contrast between thick and thin strokes must be preserved.
- **Body:** Source Sans 3 in light weight (300) provides elegant counterpoint to the heavy serifs. Line-height is generous (1.65-1.7) for comfortable reading.
- **Labels:** Source Sans 3 semibold with wide tracking (0.1em+) in ALL CAPS for department headings and categories.

## Layout & Spacing

The layout follows **Editorial Column** principles with generous margins (40px on desktop) and a centered content area. White space is a design element, not an afterthought.

Spacing is deliberately expansive. Major sections are separated by 56px or more. Cards have 32px internal padding. The rhythm should feel like turning pages in a beautiful book — unhurried and considered.

## Elevation & Depth

Elevation is practically non-existent — **Flat Surface Layering** through background color differences is preferred. Cards sit directly on the surface, separated by hairline borders or spacing alone.

When elevation is needed for overlays, use a single subtle shadow with warm tint (#2C2420 at 8%), 4px offset, 12px blur.

## Shapes

Shapes are **Editorially Sharp** — 0-2px corner radius is the default. This references the crisp edges of printed materials and gallery frames. The 4px option exists for interactive elements that need slight softening.

Pill shapes are only for avatar indicators and status dots.

## Components

### Buttons
- **Primary:** Copper background, white text, 2px radius. Minimal padding.
- **Secondary:** Transparent with espresso border and text.
- **Ghost:** Text only, gold underline on hover.

### Cards
- Project cards: Parchment surface, 0px radius, generous padding (32px), no shadow.
- Separated by spacing or hairline dividers.

### Input Fields
- Underline style or full rectangle with subtle bottom border.
- Focus: Copper underline with smooth transition.

### Dividers
- 1px hairline in outline color — used between cards and sections for subtle separation.

## Do's and Don'ts

- Do let whitespace do the work of visual hierarchy
- Don't use more than two type sizes in a single composition
- Do preserve the high contrast of Playfair Display's thicks and thins
- Don't add shadows to flat content cards
- Do use warm metallics (copper, gold) as accent only
- Don't use rounded corners beyond 4px — print doesn't curve