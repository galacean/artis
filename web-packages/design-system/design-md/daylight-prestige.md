---
version: alpha
name: Daylight Prestige
colors:
  primary: "#1A1C1E"
  secondary: "#6C7278"
  tertiary: "#B8422E"
  neutral: "#F7F5F2"
  surface: "#FFFFFF"
  on-surface: "#1A1C1E"
  error: "#B8422E"
  on-error: "#FFFFFF"
  outline: "#C8C4BF"
typography:
  headline-display:
    fontFamily: Public Sans
    fontSize: 56px
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline-lg:
    fontFamily: Public Sans
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: Public Sans
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  body-lg:
    fontFamily: Public Sans
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: Public Sans
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: Public Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  label-lg:
    fontFamily: Space Grotesk
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: 0.06em
  label-md:
    fontFamily: Space Grotesk
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: 0.08em
  label-caps:
    fontFamily: Space Grotesk
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1
    letterSpacing: 0.12em
spacing:
  base: 8px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  gutter: 24px
  margin: 32px
rounded:
  sm: 4px
  md: 8px
  lg: 12px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    rounded: "{rounded.sm}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "{colors.secondary}"
---

## Overview

Daylight Prestige is a refined, institutionally confident design system for premium financial and legal services. The personality is serious, precise, and quietly authoritative — never flashy, never casual. It targets professionals who value clarity and substance over decoration.

The system relies on extreme typographic contrast, a restrained two-accent palette, and generous whitespace to communicate trust and competence. Every element earns its place; nothing is ornamental.

## Colors

The palette is rooted in high-contrast neutrals and a single, evocative accent color.

- **Primary (#1A1C1E):** A deep ink used for headlines and core text to provide maximum readability and a sense of permanence.
- **Secondary (#6C7278):** A sophisticated slate used primarily for utilitarian elements like borders, captions, and metadata.
- **Tertiary (#B8422E):** A vibrant earthy red as the sole driver for interaction, used exclusively for primary actions and critical highlights.
- **Neutral (#F7F5F2):** A warm limestone that serves as the foundation for all pages, providing a softer, more organic feel than pure white.

## Typography

The typography strategy leverages two distinct weights of **Public Sans** for the narrative and **Space Grotesk** for technical data.

- **Headlines:** Set in Public Sans Semi-Bold to establish an institutional and trustworthy voice.
- **Body:** Public Sans Regular at 16px ensures contemporary professionalism and long-form readability.
- **Labels:** Space Grotesk is used for all technical data, timestamps, and metadata. Its geometric construction evokes the precision of a digital stopwatch. Labels are strictly uppercase with generous letter spacing.

## Layout & Spacing

The layout follows a **Fluid Grid** model for mobile devices and a **Fixed-Max-Width Grid** for desktop (max 1200px).

A strict 8px spacing scale with a 4px half-step for micro-adjustments maintains a consistent rhythm. Components are grouped using "containment" principles, where related items are housed in cards with generous internal padding (24px) to emphasize the soft, approachable nature of the brand.

## Elevation & Depth

Depth is achieved through **Tonal Layers** rather than heavy shadows. The background uses a soft off-white or very light green, while primary content sits on pure white cards.

When shadows are needed, use a single, subtle drop shadow with zero horizontal offset, 2px vertical, and 4px blur in the primary color at 8% opacity.

## Shapes

The shape language is defined by **Architectural Sharpness**. All interactive elements, containers, and inputs utilize a minimal **4px corner radius**. This provides just enough softness to feel modern while maintaining a rigid, engineered aesthetic.

## Components

### Buttons
- **Primary:** Solid Primary (#1A1C1E) background with Neutral (#F7F5F2) text. Minimal 4px radius.
- **Secondary:** Transparent background with 1px Primary border.
- **Hover states:** Subtle background shift; no dramatic transitions.

### Cards
- Surface: Pure white on Neutral background.
- Border: 1px outline (#C8C4BF) when needed for grouping.
- No heavy shadows.

### Input Fields
- Full rectangle with subtle bottom border.
- Focus: Border becomes Primary (#1A1C1E) with gentle label float.

### Chips / Tags
- Rounded-sm (4px). Primary background for active, neutral for inactive.

## Do's and Don'ts

- Do use the tertiary color only for the single most important action per screen
- Don't mix rounded and sharp corners in the same view
- Do maintain WCAG AA contrast ratios (4.5:1 for normal text)
- Don't use more than two font weights on a single screen
- Do keep labels in Space Grotesk uppercase
- Don't use italics for emphasis — use weight instead