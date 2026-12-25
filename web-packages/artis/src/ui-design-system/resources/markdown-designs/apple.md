---
version: alpha
name: Apple
description: Product-focused interface with refined neutral surfaces, large imagery slots, precise type, and restrained controls.
colors:
  primary: "#0071e3"
  primary-active: "#005bb5"
  ink: "#1d1d1f"
  body: "#424245"
  muted: "#6e6e73"
  hairline: "#d2d2d7"
  canvas: "#f5f5f7"
  surface-card: "#ffffff"
  surface-soft: "#fbfbfd"
  surface-dark: "#000000"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: 64px
    fontWeight: 600
    lineHeight: 1.03
  body:
    fontFamily: "SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: 17px
    lineHeight: 1.47
rounded:
  md: 12px
  lg: 18px
spacing:
  lg: 32px
  section: 88px
components:
  product-panel:
    backgroundColor: "{colors.surface-card}"
    rounded: "{rounded.lg}"
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "999px"
---

# Apple DESIGN.md

## Overview

Create a refined product presentation system. The interface should make the product itself the primary visual signal, with quiet navigation and precise type.

## Core Principles

- Use neutral surfaces and high-quality product imagery slots.
- Keep text direct, spacious, and centered when presenting hero content.
- Use blue sparingly for primary action and links.
- Prefer polished simplicity over visible system complexity.

## Layout Rules

| Area | Purpose | Rule |
| --- | --- | --- |
| Hero | Product signal | Large product media, short headline |
| Specs | Comparison | Tight tables and clear hierarchy |
| CTA | Purchase or learn more | Pill button, minimal copy |

## Do

- Make the product visible in the first viewport.
- Use generous vertical spacing.
- Keep controls visually quiet until needed.

## Don't

- Do not use busy decorative backgrounds.
- Do not crowd product imagery with badges.
- Do not overuse cards for page sections.
