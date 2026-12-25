---
version: "1.0"
name: Artis Standard
description: Balanced product UI with clear hierarchy, accessible contrast, and a calm blue action color.
colors:
  primary: "#345DFF"
  on-primary: "#FFFFFF"
  secondary: "#6B5CE7"
  on-secondary: "#FFFFFF"
  tertiary: "#087E5B"
  on-tertiary: "#FFFFFF"
  error: "#B42318"
  on-error: "#FFFFFF"
  background: "#F6F8FF"
  on-background: "#19182A"
  surface: "#FFFFFF"
  on-surface: "#19182A"
  surface-container: "#EDF2FF"
  on-surface-variant: "#555C70"
  outline: "#8791A8"
  outline-variant: "#D5DDF2"
  ink: "#19182A"
  body: "#555C70"
  muted: "#555C70"
  hairline: "#D5DDF2"
  canvas: "#F6F8FF"
typography:
  headline-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 40px
    fontWeight: 650
    lineHeight: 1.15
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 10px
  lg: 16px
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

# Artis Standard

## Direction

Use a calm, neutral foundation with one confident action color. Prioritize readable hierarchy and predictable interaction states.

## Layout

- Keep related controls together and align repeated rows precisely.
- Use compact spacing for tools and generous spacing for major sections.
- Reserve strong color for primary actions, selection, and meaningful status.

## Accessibility

- Keep text contrast at WCAG AA levels.
- Make focus, hover, disabled, and error states distinguishable without color alone.
