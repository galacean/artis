---
version: alpha
name: Orbit Finance
description: A sophisticated, data-forward design system for a personal finance and banking app
colors:
  primary: "#1B4D3E"
  on-primary: "#FFFFFF"
  secondary: "#C9A84C"
  on-secondary: "#1B1B1B"
  surface: "#FFFFFF"
  on-surface: "#1A1A1A"
  surface-variant: "#F4F2EE"
  outline: "#C8C2B8"
  error: "#C53030"
  on-error: "#FFFFFF"
  success: "#2F855A"
  background: "#FAFAF7"
typography:
  headline-lg:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
  headline-sm:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  body-lg:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "SF Mono, Menlo, monospace"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  label-lg:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0.04em
  label-md:
    fontFamily: "Plus Jakarta Sans, sans-serif"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0.06em
  figure-lg:
    fontFamily: "SF Mono, Menlo, monospace"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 1.1
  figure-md:
    fontFamily: "SF Mono, Menlo, monospace"
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1.2
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 20px
  xl: 32px
  page-margin: 20px
  card-padding: 20px
rounded:
  sm: 6px
  md: 10px
  lg: 14px
  xl: 20px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#153D31"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  card-account:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.xl}"
    padding: "{spacing.lg}"
  card-transaction:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  badge-positive:
    backgroundColor: "#E6F4EA"
    textColor: "{colors.success}"
    rounded: "{rounded.full}"
    padding: "{spacing.xs}"
---

## Overview

Orbit Finance is a sophisticated, data-forward design system for personal finance and banking. The personality is calm, secure, and subtly premium — it makes people feel their money is in good hands without being cold or institutional.

The system balances data density (transaction lists, balance figures) with visual calm (generous spacing, muted palette, restrained typography). The primary green evokes traditional banking trust, while the gold accent adds a contemporary premium feel.

## Colors

The palette balances trust signals with premium warmth.

- **Primary (#1B4D3E):** Heritage green — the cornerstone of financial trust. Used for primary actions, account cards, and brand identity. It's calm and established.
- **Secondary (#C9A84C):** Minted gold — used sparingly for premium features, achievements, and savings goals. A single gold accent elevates the entire interface.
- **Surface (#FFFFFF):** Clean white optimized for reading financial data. Never cream or off-white — precision matters in finance.
- **Semantic:** Green for gains, red for losses. These are non-negotiable conventions in financial interfaces.

## Typography

**Plus Jakarta Sans** for voice, **SF Mono** for numbers.

- **Headlines:** Plus Jakarta Sans bold with slight negative tracking. Compact and confident.
- **Body:** Plus Jakarta Sans regular for descriptive text. SF Mono for amounts, rates, and account numbers — figures must be tabular and monospaced for scanning.
- **Figure sizes:** SF Mono at 32px (large balance) and 20px (sub-amounts) provides financial gravitas.

## Layout & Spacing

The layout uses a **Card Stack** model on mobile and a **Dashboard Grid** on desktop. Account balance is always the primary visual anchor.

Spacing is tight for transaction lists (12px between items) but generous around primary balance displays (32px). This creates visual hierarchy — your money gets the most space, line items get efficient density.

## Elevation & Depth

Elevation is **Restrained and Purposeful**:

- Account cards: Slight shadow (0 2px 8px rgba(0,0,0,0.06)) to lift them above the surface.
- Transaction items: Flat, separated by hairline dividers.
- Modals and sheets: Standard shadow (0 4px 16px rgba(0,0,0,0.1)).

## Shapes

Shapes are **Calmly Rounded** — 10px for buttons, 14px for cards, 20px for featured account cards. Not overly round (which feels playful) or sharp (which feels aggressive). The middle ground communicates approachable professionalism.

Pill badges for positive/negative indicators on transaction items.

## Components

### Buttons
- **Primary:** Heritage green background, white text, 10px radius.
- **Secondary:** Transparent, gold text for premium actions.
- **Ghost:** Subtle text buttons for navigation.

### Cards
- Account cards: Green background, white text, 20px radius — the hero element.
- Transaction cards: White surface, 14px radius, compact padding.

### Input Fields
- White background, 10px radius, subtle border.
- Focus: Green outline.

### Status Badges
- Gain: Green pill, thin border.
- Loss: Red pill, thin border.

## Do's and Don'ts

- Do use SF Mono for all monetary amounts and account numbers
- Don't use playful colors or decorative elements — this is money
- Do give the primary balance maximum visual prominence
- Don't use green for anything other than positive financial signals
- Do use gold sparingly — it's premium, not default
- Don't crowd transaction lists — hairline dividers are enough separation