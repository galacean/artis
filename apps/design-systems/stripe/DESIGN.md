---
version: "1.0"
name: Stripe
description: Refined financial product UI with vivid indigo, cool neutral surfaces, and legible data hierarchy.
colors:
  primary: "#635BFF"
  on-primary: "#FFFFFF"
  secondary: "#365E8D"
  on-secondary: "#FFFFFF"
  tertiary: "#0B755E"
  on-tertiary: "#FFFFFF"
  error: "#B42318"
  on-error: "#FFFFFF"
  background: "#F6F9FC"
  on-background: "#1A1F36"
  surface: "#FFFFFF"
  on-surface: "#1A1F36"
  surface-container: "#EEF2F8"
  on-surface-variant: "#4F566B"
  outline: "#7E879A"
  outline-variant: "#D9E0EA"
  ink: "#1A1F36"
  body: "#4F566B"
  muted: "#4F566B"
  hairline: "#D9E0EA"
  canvas: "#F6F9FC"
typography:
  headline-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 40px
    fontWeight: 650
    lineHeight: 1.15
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  label-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.35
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

# Stripe

## Direction

Present financial activity with clarity and confidence. Establish hierarchy between balances, trends, controls, and supporting details.

## Layout

- Use cool, quiet surfaces so data and important actions remain prominent.
- Align numeric columns and label units consistently.
- Use indigo as a focused action color, not as decoration across every surface.
