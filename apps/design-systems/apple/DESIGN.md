---
version: "1.0"
name: Apple
description: Product-led interface with precise typography, quiet surfaces, and measured blue emphasis.
colors:
  primary: "#0066CC"
  on-primary: "#FFFFFF"
  secondary: "#365E8D"
  on-secondary: "#FFFFFF"
  tertiary: "#26734D"
  on-tertiary: "#FFFFFF"
  error: "#B42318"
  on-error: "#FFFFFF"
  background: "#F5F5F7"
  on-background: "#1D1D1F"
  surface: "#FFFFFF"
  on-surface: "#1D1D1F"
  surface-container: "#E9E9ED"
  on-surface-variant: "#535357"
  outline: "#77777D"
  outline-variant: "#D2D2D7"
  ink: "#1D1D1F"
  body: "#535357"
  muted: "#535357"
  hairline: "#D2D2D7"
  canvas: "#F5F5F7"
typography:
  headline-lg:
    fontFamily: "SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: 48px
    fontWeight: 620
    lineHeight: 1.08
  body-md:
    fontFamily: "SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.5
  label-md:
    fontFamily: "SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.35
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 18px
  full: 9999px
spacing:
  unit: 8px
  gutter: 28px
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
  surface-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    borderColor: "{colors.outline-variant}"
---

# Apple

## Direction

Make the product or task the strongest visual signal. Pair generous breathing room with concise copy and carefully aligned controls.

## Layout

- Let product imagery or a clear headline lead the first viewport.
- Use restrained blue for primary actions and links.
- Keep secondary controls quiet and visually consistent with the platform.
