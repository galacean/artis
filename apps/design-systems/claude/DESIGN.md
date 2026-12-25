---
version: "1.0"
name: Claude
description: Thoughtful assistant workspace with warm paper tones, deep ink, and a restrained terracotta accent.
colors:
  primary: "#A4472D"
  on-primary: "#FFFFFF"
  secondary: "#66584E"
  on-secondary: "#FFFFFF"
  tertiary: "#426B54"
  on-tertiary: "#FFFFFF"
  error: "#B42318"
  on-error: "#FFFFFF"
  background: "#F8F5F0"
  on-background: "#28231F"
  surface: "#FFFCF7"
  on-surface: "#28231F"
  surface-container: "#EEE9E1"
  on-surface-variant: "#5C554E"
  outline: "#7A7168"
  outline-variant: "#DED7CD"
  ink: "#28231F"
  body: "#5C554E"
  muted: "#5C554E"
  hairline: "#DED7CD"
  canvas: "#F8F5F0"
typography:
  headline-lg:
    fontFamily: "Charter, Georgia, serif"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.18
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

# Claude

## Direction

Create a calm, attentive workspace. Make long-form responses comfortable to read and keep actions supportive rather than demanding.

## Layout

- Use warm off-white surfaces and a restrained terracotta action color.
- Give long text a comfortable measure and generous line height.
- Separate assistant content from controls with subtle spacing and rules.
