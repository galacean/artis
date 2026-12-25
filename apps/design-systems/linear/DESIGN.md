---
version: "1.0"
name: Linear
description: Dense product workspace with graphite surfaces, violet focus accents, and crisp typography.
colors:
  primary: "#B3A4FF"
  on-primary: "#17151F"
  secondary: "#A9B4C2"
  on-secondary: "#171B22"
  tertiary: "#63D6AE"
  on-tertiary: "#10231D"
  error: "#FF8A83"
  on-error: "#2A1110"
  background: "#0F1115"
  on-background: "#F4F5F7"
  surface: "#171A21"
  on-surface: "#F4F5F7"
  surface-container: "#1F232B"
  on-surface-variant: "#B6BBC5"
  outline: "#686F7B"
  outline-variant: "#343943"
  ink: "#F4F5F7"
  body: "#B6BBC5"
  muted: "#B6BBC5"
  hairline: "#343943"
  canvas: "#0F1115"
typography:
  headline-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 36px
    fontWeight: 650
    lineHeight: 1.12
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.35
rounded:
  sm: 5px
  DEFAULT: 8px
  md: 8px
  lg: 12px
  full: 9999px
spacing:
  unit: 6px
  gutter: 20px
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

# Linear

## Direction

Build a focused operational workspace. Prioritize scanning, state, ownership, and fast repeated action over decoration.

## Layout

- Prefer aligned rows, side panels, and compact grouped navigation.
- Keep density high while preserving clear focus and selection states.
- Use graphite surfaces and a single violet action accent.
