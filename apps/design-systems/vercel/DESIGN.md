---
version: "1.0"
name: Vercel
description: Precision monochrome product UI with strong typography and measured use of blue.
colors:
  primary: "#111111"
  on-primary: "#FFFFFF"
  secondary: "#0070F3"
  on-secondary: "#FFFFFF"
  tertiary: "#067A46"
  on-tertiary: "#FFFFFF"
  error: "#D1242F"
  on-error: "#FFFFFF"
  background: "#FFFFFF"
  on-background: "#171717"
  surface: "#FFFFFF"
  on-surface: "#171717"
  surface-container: "#F5F5F5"
  on-surface-variant: "#525252"
  outline: "#737373"
  outline-variant: "#E5E5E5"
  ink: "#171717"
  body: "#525252"
  muted: "#525252"
  hairline: "#E5E5E5"
  canvas: "#FFFFFF"
typography:
  headline-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 42px
    fontWeight: 650
    lineHeight: 1.1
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

# Vercel

## Direction

Use a crisp monochrome base for developer-facing products. Let type, alignment, and code content provide the visual hierarchy.

## Layout

- Build on a consistent grid with compact navigation and generous page margins.
- Use borders instead of shadows to define most surfaces.
- Reserve blue for links, active navigation, and high-value actions.
