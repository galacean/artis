---
version: alpha
name: Sakura Market
description: A warm, approachable design system for a Japanese-inspired artisan marketplace
colors:
  primary: "#D4627A"
  on-primary: "#FFFFFF"
  secondary: "#7A5C46"
  on-secondary: "#FFFFFF"
  tertiary: "#6B8F71"
  surface: "#FFFAF7"
  on-surface: "#3D2B1F"
  surface-variant: "#F5EBE4"
  outline: "#D4C4B6"
  error: "#C62828"
  on-error: "#FFFFFF"
  background: "#FFF5EE"
  on-background: "#3D2B1F"
typography:
  headline-lg:
    fontFamily: "Noto Serif JP, serif"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.02em
  headline-md:
    fontFamily: "Noto Serif JP, serif"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.4
  body-lg:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.8
  body-md:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.8
  body-sm:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.7
  label-lg:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.3
  label-md:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
  caption:
    fontFamily: "Noto Sans JP, sans-serif"
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.5
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  page-margin: 20px
  card-padding: 20px
rounded:
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#C05168"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.lg}"
    padding: "{spacing.md}"
  card-product:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "{spacing.lg}"
  chip-tag:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.full}"
    padding: "{spacing.sm}"
---

## Overview

Sakura Market evokes the warmth and craftsmanship of a Japanese artisan marketplace. The personality is gentle, inviting, and handcrafted — like a well-kept ceramics shop tucked along a kyoto side street. It prioritizes comfort and browsing over urgency and conversion.

The system favors organic shapes, generous breathing room, and a palette drawn from natural materials: cherry blossom pinks, unglazed clay, and mossy greens.

## Colors

The palette draws from Japanese natural materials and seasonal flowers.

- **Primary (#D4627A):** Cherry blossom pink — the brand anchor. Used for key actions, highlights, and brand moments. Never as a background fill for large areas.
- **Secondary (#7A5C46):** Unglazed clay — a grounding earthy brown for secondary elements, borders, and artisan-themed sections.
- **Tertiary (#6B8F71):** Moss green — used sparingly for success states and nature-related categories.
- **Surface (#FFFAF7):** A warm off-white reminiscent of handmade washi paper, softer than pure white.

## Typography

Two typefaces create the typographic voice: **Noto Serif JP** for character and **Noto Sans JP** for clarity.

- **Headlines:** Noto Serif JP brings warmth and cultural resonance. Headlines use slightly looser letter-spacing to give characters room to breathe.
- **Body:** Noto Sans JP provides excellent readability at smaller sizes, with generous line-height (1.8) reflecting Japanese vertical-text rhythm adapted to horizontal layout.
- **Labels:** Compact and functional in Noto Sans JP, never uppercase (Japanese doesn't have case).

## Layout & Spacing

The layout uses a **Relaxed Flow** model rather than a strict grid, reflecting the organic nature of artisan displays.

Spacing is generous — at least 24px between major sections — creating a feeling of unhurried browsing. Product cards float with comfortable margins, never touching or crowding. On mobile, reduce margins to 20px but maintain the generous internal padding of cards (20px).

## Elevation & Depth

Elevation is warm and soft. Use **Subtle Warm Shadows** with a slight pink/brown tint (#3D2B1F at 6-10% opacity), 2px offset, and 8px blur.

Cards rest gently on the surface — they should feel like items placed on a wooden display shelf, not floating in space. Avoid deep shadows entirely.

## Shapes

Shapes are **Organic and Soft**. The default corner radius is 16px for cards and 24px for larger containers. Buttons use 16px radius. This roundness evokes the hand-formed quality of artisan ceramics.

Circular elements (avatars, badges) are encouraged for seasonal decorations and seller profiles.

## Components

### Buttons
- **Primary:** Cherry blossom pink background with white text. Rounded (16px). Hover deepens the pink slightly.
- **Secondary:** Transparent with clay-brown border and text.
- **Ghost:** Text only, with subtle underline on hover.

### Cards
- Product cards: White surface, extra-rounded corners (24px), soft warm shadow. Generous internal padding.
- Category cards: Surface-variant background, same rounding.

### Input Fields
- Rounded corners (12px), subtle warm border.
- Focus: Primary pink border with gentle glow.

### Chips / Tags
- Pill-shaped (full radius). Surface-variant background with secondary text color.

## Do's and Don'ts

- Do use cherry blossom pink for brand-defining moments only
- Don't use more than one warm accent per section
- Do maintain generous line-height (1.8) in body text
- Don't use sharp corners — every element should feel handcrafted
- Do keep shadows warm and subtle
- Don't create urgency with red — use moss green for success, reserved pink for highlights