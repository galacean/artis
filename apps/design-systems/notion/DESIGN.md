---
version: "1.0"
name: Notion
description: Warm document workspace with quiet rules, flexible content blocks, and legible editorial typography.
colors:
  primary: "#37352F"
  on-primary: "#FFFFFF"
  secondary: "#6B5D4D"
  on-secondary: "#FFFFFF"
  tertiary: "#167A5A"
  on-tertiary: "#FFFFFF"
  error: "#C0392B"
  on-error: "#FFFFFF"
  background: "#FBFAF8"
  on-background: "#25241F"
  surface: "#FFFFFF"
  on-surface: "#25241F"
  surface-container: "#F2F0EC"
  on-surface-variant: "#59564F"
  outline: "#77736B"
  outline-variant: "#E5E2DC"
  ink: "#25241F"
  body: "#59564F"
  muted: "#59564F"
  hairline: "#E5E2DC"
  canvas: "#FBFAF8"
typography:
  headline-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 38px
    fontWeight: 620
    lineHeight: 1.2
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  label-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 8px
  lg: 12px
  full: 9999px
spacing:
  unit: 8px
  gutter: 24px
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.DEFAULT}"
  surface-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    borderColor: "{colors.outline-variant}"
---

# Notion

## Direction

Treat the page as a flexible writing surface. Use typographic rhythm, whitespace, and subtle rules to make mixed content easy to follow.

## Layout

- Keep navigation quiet and let the document remain the primary surface.
- Prefer inline structure and reusable blocks over nested decorative cards.
- Use warm neutrals and restrained color for metadata and state.
