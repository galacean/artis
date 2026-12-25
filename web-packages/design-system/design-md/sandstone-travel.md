---
version: alpha
name: Sandstone Travel
description: A sun-washed, adventurous design system for a travel booking platform
colors:
  primary: "#C2714F"
  on-primary: "#FFFFFF"
  secondary: "#2A6B5E"
  on-secondary: "#FFFFFF"
  tertiary: "#E5B94E"
  surface: "#FFFCF7"
  on-surface: "#332820"
  surface-variant: "#F5EDE3"
  outline: "#D4C5B4"
  error: "#C53030"
  on-error: "#FFFFFF"
  background: "#FBF7F1"
typography:
  display-lg:
    fontFamily: "Cormorant Garamond, serif"
    fontSize: 48px
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  headline-lg:
    fontFamily: "Cormorant Garamond, serif"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 1.15
  headline-md:
    fontFamily: "Cormorant Garamond, serif"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
  headline-sm:
    fontFamily: "Cormorant Garamond, serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.3
  body-lg:
    fontFamily: "Lato, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.65
  body-md:
    fontFamily: "Lato, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: "Lato, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.55
  label-lg:
    fontFamily: "Lato, sans-serif"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0.08em
  label-md:
    fontFamily: "Lato, sans-serif"
    fontSize: 11px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.1em
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  page-margin: 24px
  card-padding: 24px
rounded:
  sm: 6px
  md: 12px
  lg: 18px
  xl: 24px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#A85D3F"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  card-destination:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  chip-category:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.full}"
    padding: "{spacing.sm}"
---

## Overview

Sandstone Travel is a sun-washed, adventurous design system for a travel booking platform. The personality is warm, inspiring, and worldly — it should make destinations feel tangible and trips feel inevitable.

The system draws from the textures of travel: sandstone architecture at golden hour, sun-bleached signage, weathered maps. Typography references classic travel literature, while colors echo markets, coastlines, and desert canyons.

## Colors

The palette captures the warmth of sun-drenched destinations.

- **Primary (#C2714F):** Terracotta — the warmth of Mediterranean rooftops and desert canyon walls. Used for primary CTAs like "Book Now" and "Explore." It's inviting and action-oriented.
- **Secondary (#2A6B5E):** Ocean teal — used for secondary actions, nature destinations, and eco-travel categories. It cools and balances the primary warmth.
- **Tertiary (#E5B94E):** Desert gold — for ratings, price highlights, and seasonal badges. It evokes golden hour.
- **Surface (#FFFCF7):** Sun-bleached cream — like a well-worn passport page.

## Typography

**Cormorant Garamond** for wanderlust, **Lato** for clarity.

- **Display & Headlines:** Cormorant Garamond is an elegant, high-contrast serif that evokes the typography of classic travel literature and hotel stationery. Display sizes (48px) create aspirational moments.
- **Body:** Lato is clean and highly readable — essential for booking details, itineraries, and forms where accuracy matters.
- **Labels:** Lato bold, uppercase with tracking for section markers like "DEPARTURE" and "ACCOMMODATION."

## Layout & Spacing

The layout uses a **Hero + Grid** model — each destination gets a dramatic hero image, followed by structured booking grids below.

Spacing is generous (24px between cards, 40px between sections) to avoid the cramped feeling of booking forms. White space around imagery lets destinations breathe.

## Elevation & Depth

Elevation uses **Warm Ambient Shadows** — tinted with the background warmth (#332820 at 5-7%), moderate offset and blur (3px/10px).

Cards feel like physical travel brochures on a sunlit table — present but not floating. Abstract shadow colors are strictly forbidden; everything stays warm.

## Shapes

Shapes are **Softly Organic** — 12px for buttons, 18px for cards, 24px for featured containers. The rounding evokes the worn smoothness of river stones and weathered architecture.

Pill shapes for filter chips and destination tags.

## Components

### Buttons
- **Primary:** Terracotta background, white text, 12px radius.
- **Secondary:** Ocean teal background, white text.
- **Ghost:** Text only, terracotta underline on hover.

### Cards
- Destination cards: Cream surface, 18px radius, 24px padding. Large hero imagery.
- Booking cards: White surface, 12px radius, compact layout.

### Input Fields
- 12px radius, cream background, subtle warm border.
- Focus: Terracotta border.

### Chips / Tags
- Category filters: Pill-shaped, surface-variant background, teal text.

## Do's and Don'ts

- Do let destination photography dominate above the fold
- Don't use cool grays that feel clinical — everything is warm
- Do use Cormorant Garamond for aspirational headlines
- Don't let booking forms feel cramped — generous spacing reduces friction
- Do reserve gold for ratings and premium signals
- Don't use sharp corners — travel is about softness and discovery