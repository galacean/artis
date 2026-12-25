---
version: alpha
name: Ember Kitchen
description: A warm, appetizing design system for a recipe and cooking platform
colors:
  primary: "#C44536"
  on-primary: "#FFFFFF"
  secondary: "#5B3A29"
  on-secondary: "#F5F0E8"
  tertiary: "#E8A838"
  surface: "#FFFBF5"
  on-surface: "#2E1F15"
  surface-variant: "#F5EDE3"
  outline: "#D6C5B4"
  error: "#B82020"
  on-error: "#FFFFFF"
  background: "#FAF5ED"
  success: "#4A7C59"
typography:
  headline-lg:
    fontFamily: "Fraunces, serif"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  headline-md:
    fontFamily: "Fraunces, serif"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 1.2
  headline-sm:
    fontFamily: "Fraunces, serif"
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1.3
  body-lg:
    fontFamily: "Nunito, sans-serif"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.7
  body-md:
    fontFamily: "Nunito, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.65
  body-sm:
    fontFamily: "Nunito, sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  label-lg:
    fontFamily: "Nunito, sans-serif"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 1.3
  label-md:
    fontFamily: "Nunito, sans-serif"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.3
  label-caps:
    fontFamily: "Nunito, sans-serif"
    fontSize: 11px
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: 0.12em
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
  md: 14px
  lg: 20px
  xl: 28px
  full: 9999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  button-primary-hover:
    backgroundColor: "#A83828"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  card-recipe:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.card-padding}"
  chip-cuisine:
    backgroundColor: "{colors.surface-variant}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.full}"
    padding: "{spacing.sm}"
---

## Overview

Ember Kitchen is a warm, appetizing design system for a recipe and cooking platform. The personality is homey, enthusiastic, and sensory — it should make you want to step into the kitchen and start cooking.

The system draws from the warmth of a lived-in kitchen: the glow of an oven light, the richness of wooden cutting boards, the vibrancy of fresh ingredients. Colors, shapes, and typography all work together to stimulate appetite and confidence.

## Colors

The palette mirrors the sensory experience of cooking.

- **Primary (#C44536):** Terracotta red — the color of brick ovens and sun-dried tomatoes. It's warm, appetizing, and action-oriented. Used for primary CTAs like "Start Cooking."
- **Secondary (#5B3A29):** Chestnut brown — the grounding earth tone for text, borders, and structural elements. It's the color of wooden spoons and cutting boards.
- **Tertiary (#E8A838):** Honey gold — used for ratings, cooking times, and achievement badges. It brings warmth and reward.
- **Surface (#FFFBF5):** Warm cream — like flour-dusted parchment paper.

## Typography

**Fraunces** for appetite, **Nunito** for comfort.

- **Headlines:** Fraunces is a variable serif with soft, curvy shapes that recall hand-drawn recipe cards. It's friendly and slightly nostalgic without being childish.
- **Body:** Nunito has rounded terminals that feel approachable and easy to read — perfect for recipe instructions that need to be followed step by step in the kitchen.
- **Labels:** Nunito bold in ALL CAPS with tracking for section headers like "INGREDIENTS" and "INSTRUCTIONS."

## Layout & Spacing

The layout uses a **Photo-Forward** model — recipe cards lead with imagery, text follows. On mobile, a single-column stack with generous image-to-text ratios.

Spacing is moderate and warm. 16px between elements inside a card, 24px between cards. Section separations use 40px to create pauses between courses, so to speak.

## Elevation & Depth

Elevation uses **Warm Layered Shadows** — slight pink/brown tint in shadow color (#2E1F15 at 5-8%), moderate offset (2px) and blur (8px).

Recipe cards should feel like they're sitting on a wooden countertop — grounded but with a subtle lift. Modal sheets use larger shadows for emphasis.

## Shapes

Shapes are **Generously Rounded** — 14px for buttons, 20px for cards, 28px for featured containers. The roundness evokes the organic, handmade quality of food. No sharp corners in the kitchen.

Pill shapes for tags, filter chips, and timer buttons.

## Components

### Buttons
- **Primary:** Terracotta background, white text, 14px radius. Warm and inviting.
- **Secondary:** Transparent with chestnut brown text.
- **Ghost:** Text only, honey underline on hover.

### Cards
- Recipe cards: Cream surface, 20px radius, 20px padding. Lead with photo.
- Category cards: Surface-variant background, same rounding.

### Input Fields
- 14px radius, cream background.
- Focus: Terracotta border.

### Chips / Tags
- Cuisine tags: Pill-shaped, surface-variant background, chestnut text.

## Do's and Don'ts

- Do let photography dominate recipe cards
- Don't use cool or clinical colors that suppress appetite
- Do use rounded shapes everywhere to feel handcrafted
- Don't crowd recipe steps — generous line-height is essential
- Do use honey gold for positive signals (ratings, done states)
- Don't use high-contrast black text — chestnut brown is warmer