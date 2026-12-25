---
version: alpha
name: Meridian AI
description: A precise, technical design system for machine learning infrastructure
colors:
  primary: "#1537E8"
  on-primary: "#FFFFFF"
  secondary: "#6B33E8"
  on-secondary: "#FFFFFF"
  tertiary: "#E87833"
  surface: "#FFFFFF"
  on-surface: "#1A1D23"
  surface-variant: "#F4F5F7"
  outline: "#D1D5DB"
  error: "#DC2626"
  on-error: "#FFFFFF"
  background: "#F9FAFB"
  success: "#16A34A"
  warning: "#CA8A04"
typography:
  headline-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Inter, sans-serif"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  headline-sm:
    fontFamily: "Inter, sans-serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.35
  body-lg:
    fontFamily: "Inter, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.65
  body-sm:
    fontFamily: "Inter, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.55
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
  mono-md:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 20px
  page-margin: 24px
rounded:
  none: 0px
  sm: 4px
  md: 6px
  lg: 8px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#1240C9"
  button-secondary:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  card-metric:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  badge-status:
    rounded: "{rounded.full}"
    padding: "{spacing.xs}"
---

## Overview

Meridian AI is a precise, no-nonsense design system for machine learning infrastructure platforms. The personality is technical, efficient, and trustworthy — it speaks the language of engineers who build production systems. Visual flourishes are wasted; every pixel serves information delivery.

The system uses Inter for human readability and JetBrains Mono for machine-output display. The color palette provides clear semantic coding: blue for primary actions, purple for model-specific elements, orange for warnings and queue states.

## Colors

The palette provides clear semantic differentiation for infrastructure states.

- **Primary (#1537E8):** Engineering blue — the standard for primary actions and active states. Conveys reliability and precision.
- **Secondary (#6B33E8):** Model purple — used for model artifacts, training runs, and ML-specific features. Visually distinct from infrastructure/UI blue.
- **Tertiary (#E87833):** Alert orange — for queue states, warnings, and items needing attention. Never used for primary CTAs.
- **Surface (#FFFFFF):** Clean white, optimized for long work sessions with data tables and code.

## Typography

Two typefaces: **Inter** for interface text and **JetBrains Mono** for data.

- **Headlines:** Inter with tight tracking at large sizes. Headlines are factual, not decorative.
- **Body:** Body-md defaults to JetBrains Mono for inline metrics and log output. Body-lg uses Inter for navigational and descriptive text.
- **Labels:** Inter medium, mixed case. Compact and scannable.

## Layout & Spacing

The layout uses a **Dense Data Grid** with collapsible sidebar navigation. Content areas prioritize table and log views over whitespace.

Spacing follows a tight 4px increment scale. Gaps are minimal between related data points; larger gaps (24-32px) separate functional sections. Information density is valued — a dashboard should show as much relevant data as possible without scrolling.

## Elevation & Depth

Elevation is minimal and functional. Use **Hairline Borders** (#D1D5DB) for grouping and separation. Shadows are restricted to modal overlays and dropdown menus — a subtle 2px/4px shadow (#1A1D23 at 8%).

Cards and panels use background color differences rather than shadows for visual hierarchy.

## Shapes

Shapes are **Strictly Geometric** — small radii only (4-8px). This is an engineering tool, not a consumer app. Buttons use 6px radius. The 0px option exists for code blocks and terminal outputs.

Full-radius (pill) is only used for status badges and tags.

## Components

### Buttons
- **Primary:** Blue background, white text, 6px radius.
- **Secondary:** Surface-variant background, blue text.
- **Tertiary:** Transparent, orange text for destructive or caution actions.

### Cards
- Metric cards: White surface, 8px radius, 24px padding, hairline border.
- Model cards: Slight purple tint in border to indicate ML context.

### Input Fields
- White background, 6px radius, subtle border.
- Focus: Blue outline, 2px ring.

### Status Badges
- Pill-shaped with semantic color: green for success, orange for pending, red for failed, purple for training.

## Do's and Don'ts

- Do keep information density high within data panels
- Don't add decorative elements that don't convey state or data
- Do use JetBrains Mono for all numeric and code output
- Don't mix primary blue and model purple in the same CTA context
- Do use orange for attention without panic
- Don't use pill buttons — 6px radius maintains engineering rigor