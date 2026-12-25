---
version: alpha
name: Notion
description: Document-first workspace with paper surfaces, soft grayscale hierarchy, block editing, and calm utility controls.
colors:
  primary: "#2f3437"
  primary-active: "#111315"
  ink: "#191919"
  body: "#37352f"
  muted: "#787774"
  hairline: "#e9e9e7"
  canvas: "#ffffff"
  surface-soft: "#f7f6f3"
  surface-card: "#ffffff"
  callout: "#f1f1ef"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 1.12
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 16px
    lineHeight: 1.6
rounded:
  sm: 4px
  md: 6px
spacing:
  block: 12px
  md: 16px
components:
  page-block:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.body}"
  callout:
    backgroundColor: "{colors.callout}"
    rounded: "{rounded.md}"
---

# Notion DESIGN.md

## Overview

Design a document-first workspace. The interface should feel like editable paper with lightweight controls that appear when they are needed.

## Core Principles

- Use a white paper canvas and soft grayscale hierarchy.
- Structure content as blocks with predictable rhythm.
- Keep controls compact, contextual, and quiet.
- Let text, tables, callouts, and checklists define the surface.

## Block Types

| Block | Use | Rule |
| --- | --- | --- |
| Heading | Page structure | Strong weight, modest size |
| Callout | Highlighted note | Pale gray fill, optional icon |
| Table | Structured content | Light borders, compact rows |

## Do

- Keep editing affordances near the active block.
- Use icons as small anchors, not decoration.
- Preserve generous document margins.

## Don't

- Do not turn every section into a card.
- Do not use saturated accent color as a theme.
- Do not make toolbar controls compete with page content.
