---
version: alpha
name: Claude
description: Warm editorial AI interface with cream surfaces, coral actions, serif display type, and dark product cards.
colors:
  primary: "#cc785c"
  primary-active: "#a9583e"
  ink: "#141413"
  body: "#3d3d3a"
  muted: "#6c6a64"
  hairline: "#e6dfd8"
  canvas: "#faf9f5"
  surface-soft: "#f5f0e8"
  surface-card: "#efe9de"
  surface-dark: "#181715"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "Georgia, Tiempos Headline, serif"
    fontSize: 64px
    fontWeight: 400
    lineHeight: 1.05
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 16px
    lineHeight: 1.55
rounded:
  md: 8px
  lg: 12px
spacing:
  section: 96px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
  code-window:
    backgroundColor: "{colors.surface-dark}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.lg}"
---

# Claude DESIGN.md

## Overview

Use a warm, editorial interface language for AI workspaces. The page should feel calm, written, and human rather than glossy or dashboard-heavy.

## Core Principles

- Use cream as the default page floor instead of pure white.
- Reserve coral for primary CTAs and important focus moments.
- Pair a light serif display face with a readable sans body stack.
- Use dark product surfaces for code, agent traces, and terminal previews.
- Let generous spacing and restrained borders carry the tone.

## Surface Modes

| Mode | Use | Notes |
| --- | --- | --- |
| Cream canvas | Page structure | Default background |
| Soft card | Editorial explanations | Avoid heavy shadows |
| Dark product | Code and workflow previews | Keep contrast high |

## Do

- Keep radius modest and hierarchical.
- Make primary actions coral and textual actions ink.
- Prefer real product content over abstract decoration.

## Don't

- Do not introduce cool blue as the main brand accent.
- Do not use bold serif display weights.
- Do not repeat the same surface treatment across every section.
