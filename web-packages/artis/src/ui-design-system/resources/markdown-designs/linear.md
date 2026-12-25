---
version: alpha
name: Linear
description: Dense product workspace with graphite surfaces, violet focus accents, crisp typography, and compact operational controls.
colors:
  primary: "#6e56cf"
  primary-active: "#5b46b3"
  ink: "#f7f8f8"
  body: "#c6c8cc"
  muted: "#8a8f98"
  hairline: "#2b2f36"
  canvas: "#0f1115"
  surface-soft: "#171a21"
  surface-card: "#1f232b"
  surface-raised: "#272c35"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 48px
    fontWeight: 650
    lineHeight: 1.05
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 14px
    lineHeight: 1.45
rounded:
  sm: 6px
  md: 8px
spacing:
  compact: 8px
  md: 16px
components:
  issue-row:
    backgroundColor: "{colors.surface-soft}"
    borderColor: "{colors.hairline}"
    rounded: "{rounded.sm}"
  command-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
---

# Linear DESIGN.md

## Overview

Build a focused, keyboard-friendly product workspace. The UI should prioritize scanning, issue state, ownership, and fast repeated action.

## Core Principles

- Keep density high without losing alignment.
- Use graphite surfaces with one violet accent for focus.
- Prefer rows, lists, and side panels over decorative cards.
- Make state legible through labels, icons, and subtle contrast.

## Component Rules

| Component | Behavior | Visual rule |
| --- | --- | --- |
| Issue row | Repeated work item | 40-48px tall, clear status and owner |
| Command menu | Fast navigation | Dark raised panel, violet selection |
| Sidebar | Persistent context | Compact groups, muted labels |

## Do

- Use exact alignment and small spacing increments.
- Make hover and selected states visible but quiet.
- Keep copy terse and operational.

## Don't

- Do not use marketing-scale hero sections inside the app.
- Do not add decorative gradients behind dense controls.
- Do not make cards larger than the information requires.
