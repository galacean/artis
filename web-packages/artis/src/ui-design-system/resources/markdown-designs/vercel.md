---
version: alpha
name: Vercel
description: Minimal deployment product language with monochrome surfaces, sharp hierarchy, and precise technical affordances.
colors:
  primary: "#000000"
  primary-active: "#333333"
  ink: "#111111"
  body: "#3f3f46"
  muted: "#71717a"
  hairline: "#e4e4e7"
  canvas: "#ffffff"
  surface-soft: "#fafafa"
  surface-card: "#ffffff"
  surface-dark: "#09090b"
  success: "#0070f3"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "Geist, Inter, system-ui, sans-serif"
    fontSize: 56px
    fontWeight: 600
    lineHeight: 1
  body:
    fontFamily: "Geist, Inter, system-ui, sans-serif"
    fontSize: 15px
    lineHeight: 1.5
rounded:
  sm: 6px
  md: 8px
spacing:
  md: 16px
  lg: 24px
components:
  deployment-card:
    backgroundColor: "{colors.surface-card}"
    borderColor: "{colors.hairline}"
    rounded: "{rounded.md}"
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
---

# Vercel DESIGN.md

## Overview

Create a precise developer product interface. The visual system should feel fast, technical, and minimal, with typography and spacing doing most of the work.

## Core Principles

- Start from black, white, and fine hairline borders.
- Use blue only for technical success, links, and deployment feedback.
- Keep layout modular with clear status surfaces.
- Make performance and build information easy to scan.

## Patterns

| Pattern | Use | Rule |
| --- | --- | --- |
| Deployment status | Build output | Use concise labels and timestamp metadata |
| Code block | Technical evidence | Dark surface, monospace text |
| Metric tile | Performance | One dominant number, one muted caption |

## Do

- Keep buttons compact and direct.
- Use high contrast for primary actions.
- Let product data be the visual centerpiece.

## Don't

- Do not use ornamental color fields.
- Do not soften the interface with oversized rounded cards.
- Do not hide operational state in long prose.
