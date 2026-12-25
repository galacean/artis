---
version: alpha
name: Terra Wellness
description: A calming, earthy design system for a health and mindfulness app
colors:
  primary: "#5B7F6A"
  on-primary: "#FFFFFF"
  secondary: "#C4A76C"
  on-secondary: "#3D3020"
  tertiary: "#8B6F5E"
  surface: "#FAF8F4"
  on-surface: "#2D2A26"
  surface-variant: "#F0EBE3"
  outline: "#D6CFC4"
  error: "#B33A3A"
  on-error: "#FFFFFF"
  background: "#F5F1EB"
typography:
  headline-lg:
    fontFamily: "DM Serif Display, serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 1.25
  headline-md:
    fontFamily: "DM Serif Display, serif"
    fontSize: 24px
    fontWeight: 400
    lineHeight: 1.3
  headline-sm:
    fontFamily: "DM Serif Display, serif"
    fontSize: 20px
    fontWeight: 400
    lineHeight: 1.35
  body-lg:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.7
  body-md:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.7
  body-sm:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.3
  label-md:
    fontFamily: "DM Sans, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.3
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 36px
  page-margin: 24px
  card-padding: 24px
rounded:
  sm: 8px
  md: 12px
  lg: 20px
  xl: 28px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#4E6E5C"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.full}"
    padding: "{spacing.md}"
  card-session:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "{spacing.lg}"
  chip-mood:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.tertiary}"
    rounded: "{rounded.full}"
    padding: "{spacing.sm}"
---

## Overview

Terra Wellness is a calming, grounding design system for health and mindfulness applications. The personality is nurturing, unhurried, and deeply connected to the natural world. It avoids clinical coldness and instead feels like a warm sanctuary.

Every design decision prioritizes reducing cognitive load and visual anxiety. The system uses soft color transitions, generous spacing, and organic shapes to create a sense of safe enclosure.

## Colors

The palette draws from forest floors, warm stones, and morning light.

- **Primary (#5B7F6A):** Sage green — the color of calm. Used for primary actions, progress indicators, and active states. It speaks of growth and restoration.
- **Secondary (#C4A76C):** Warm gold — used for achievements, highlights, and premium features. It brings warmth without excitement.
- **Tertiary (#8B6F5E):** Earthy taupe — supporting neutral for illustrations, secondary borders, and subtle accents.
- **Surface (#FAF8F4):** Warm cream — softer than white, reduces eye strain during extended meditation sessions.

## Typography

**DM Serif Display** for gravitas, **DM Sans** for comfort.

- **Headlines:** DM Serif Display has elegant, humanist serifs that feel timeless and trustworthy. Headlines are never all-caps — they maintain a gentle, approachable presence.
- **Body:** DM Sans is clean and warm with slightly rounded terminals. Line-height is always generous (1.7) for relaxed reading.
- **Labels:** DM Sans medium weight, mixed case. Never shout with uppercase.

## Layout & Spacing

The layout uses a **Centered Column** model — content is centered with generous side margins (24px) to create a focused, intimate reading experience.

Spacing is deliberately generous. Sections breathe with at least 36px between them. The overall feeling should be unhurried and spacious, like a well-designed therapy room.

## Elevation & Depth

Elevation is minimal and warm. Use **Warm Diffused Shadows** — larger blur radius (12-16px), very low opacity (#2D2A26 at 4-6%), with slight vertical offset.

Cards should feel like they're resting gently on a linen surface, not floating in space. Avoid hard-edged shadows entirely.

## Shapes

Shapes are **Organic and Flowing**. The default radius is 20px for cards and containers, creating pillowy, approachable forms. Buttons are fully rounded (pill shape) to feel soft and inviting.

Larger containers (modal, bottom sheet) use 28px radius to enhance the wrapping, protective feeling.

## Components

### Buttons
- **Primary:** Sage green pill button with white text. Rounded-full.
- **Secondary:** Transparent with warm gold text.
- **Ghost:** Text only, underline on hover.

### Cards
- Session cards: Warm cream surface, extra-rounded (28px), soft warm shadow.
- Progress cards: Slight surface-variant tint.

### Input Fields
- Rounded (12px), warm cream background, subtle outline.
- Focus: Primary green outline with peaceful transition.

### Chips / Tags
- Mood chips: Pill-shaped, surface-variant background, taupe text.
- Duration tags: Compact pills.

## Do's and Don'ts

- Do use sage green as the calm anchor throughout
- Don't use any color at full saturation — everything is slightly muted
- Do keep generous line-height and spacing everywhere
- Don't use sharp corners or geometric rigidity
- Do prioritize the user's visual comfort over information density
- Don't introduce red for errors — use a muted, warm error tone