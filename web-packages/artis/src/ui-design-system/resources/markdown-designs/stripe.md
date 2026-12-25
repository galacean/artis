---
version: alpha
name: Stripe
description: Financial product system with crisp data surfaces, confident color accents, and layered technical content.
colors:
  primary: "#635bff"
  primary-active: "#4f46e5"
  ink: "#0a2540"
  body: "#425466"
  muted: "#6b7c93"
  hairline: "#e6ebf1"
  canvas: "#f6f9fc"
  surface-card: "#ffffff"
  surface-soft: "#edf2f7"
  success: "#00d924"
  warning: "#ffb020"
  on-primary: "#ffffff"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 58px
    fontWeight: 700
    lineHeight: 1.05
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: 16px
    lineHeight: 1.55
rounded:
  md: 8px
  lg: 12px
spacing:
  md: 16px
  xl: 40px
components:
  payment-card:
    backgroundColor: "{colors.surface-card}"
    borderColor: "{colors.hairline}"
    rounded: "{rounded.lg}"
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
---

# Stripe DESIGN.md

## Overview

Use a clean financial product language that balances trust, technical clarity, and momentum. Interfaces should make payments, risk, and developer workflows feel precise.

## Core Principles

- Use deep navy text with a restrained indigo primary accent.
- Put financial data in crisp white surfaces on a pale canvas.
- Pair product explanation with code or dashboard evidence.
- Use motion and color accents only to clarify state.

## Data Surfaces

| Surface | Content | Guidance |
| --- | --- | --- |
| Payment card | Amounts and status | Keep numbers dominant |
| Risk panel | Signals and alerts | Use warning color sparingly |
| API sample | Integration steps | Use compact code and clear labels |

## Do

- Make trust signals visible near payment actions.
- Keep forms orderly and predictable.
- Use clear status language for money movement.

## Don't

- Do not over-decorate financial tables.
- Do not bury fees or status changes.
- Do not use low-contrast body text.
