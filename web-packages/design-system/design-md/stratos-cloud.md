---
version: alpha
name: Stratos Cloud
description: A clean, airy design system for a SaaS collaboration platform
colors:
  primary: "#2563EB"
  on-primary: "#FFFFFF"
  secondary: "#7C3AED"
  on-secondary: "#FFFFFF"
  surface: "#FFFFFF"
  on-surface: "#111827"
  surface-variant: "#F3F4F6"
  outline: "#D1D5DB"
  error: "#DC2626"
  on-error: "#FFFFFF"
  success: "#059669"
  warning: "#D97706"
  info: "#2563EB"
  background: "#F9FAFB"
typography:
  headline-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  headline-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  headline-sm:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  body-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.55
  body-sm:
    fontFamily: "Inter, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  label-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.3
  label-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
  caption:
    fontFamily: "Inter, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  gutter: 16px
  page-margin: 20px
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#1D4ED8"
  button-secondary:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.md}"
    padding: "{spacing.sm}"
  card-collab:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  avatar-group:
    rounded: "{rounded.full}"
---

## Overview

Stratos Cloud is a clean, pragmatic design system for a SaaS collaboration platform. The personality is professional, friendly, and efficient — it's the digital workspace that teams actually enjoy using.

The system prioritizes clarity and flow over visual drama. Every element is designed to reduce friction in collaborative workflows. White space between elements creates a sense of openness, while semantic color coding provides instant status recognition.

## Colors

The palette provides clear semantic coding for collaboration states.

- **Primary (#2563EB):** Trust blue — the default action color. It's familiar and universally accessible, signaling reliability and safety for professional tools.
- **Secondary (#7C3AED):** Collaboration purple — used for shared items, team features, and collaborative states. Distinct enough from blue to create visual separation.
- **Surface (#FFFFFF):** Clean white for content areas, optimized for extended work sessions.
- **Semantic colors:** Green for success, orange for warning, red for error. These follow universal conventions to minimize learning.

## Typography

**Inter** across the entire type system — one family for consistency and simplicity.

- **Headlines:** Inter bold/semibold with slight negative tracking for compact headlines that don't waste vertical space.
- **Body:** Inter regular, optimized for UI text, descriptions, and form labels. 14px is the workhorse size.
- **Labels:** Inter medium, mixed case. Compact and functional.

## Layout & Spacing

The layout uses a **Flexible Sidebar + Content** model. The sidebar (240-280px) holds navigation; the content area fills the remaining space.

Spacing is moderate — 12px is the default for component internal spacing, 16px for section gaps. The goal is efficient use of space without feeling cramped. Page margins are tight (20px) to maximize content area.

## Elevation & Depth

Elevation uses **Standard Shadow Tiers** for clear layering:

- Level 0: Flat, no shadow (cards in a list)
- Level 1: Subtle shadow for dropdowns and tooltips (0 1px 2px rgba(0,0,0,0.05))
- Level 2: Modal overlays (0 4px 12px rgba(0,0,0,0.1))
- Level 3: Dialog with backdrop (0 8px 24px rgba(0,0,0,0.12))

## Shapes

Shapes are **Friendly Geometric** — moderate radii (6-12px). Buttons use 8px, cards use 12px. The shapes feel approachable without being playful.

Pill (full) radius is used for avatars, status badges, and notification indicators.

## Components

### Buttons
- **Primary:** Blue background, white text, 8px radius.
- **Secondary:** Surface-variant background, blue text.
- **Ghost:** Transparent, text only, surface-variant background on hover.

### Cards
- Collaboration cards: White surface, 12px radius, 16px padding, Level 0 elevation.
- Use borders for grouping when cards are adjacent.

### Input Fields
- White background, 8px radius, subtle border.
- Focus: Blue ring (2px outline).

### Avatars
- Circular (full radius). Overlap in avatar groups with -8px offset.

## Do's and Don'ts

- Do use semantic colors consistently across all status indicators
- Don't use more than two accent colors on any single screen
- Do keep spacing tight but not cramped — 12px internal, 16px external
- Don't add decorative elements to functional dashboards
- Do use Inter exclusively for typographic consistency
- Don't use heavy shadows — stick to standard elevation tiers