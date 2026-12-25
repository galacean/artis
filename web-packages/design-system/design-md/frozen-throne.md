---
name: Frozen Throne
colors:
  surface: '#0a141d'
  surface-dim: '#0a141d'
  surface-bright: '#303a44'
  surface-container-lowest: '#050f18'
  surface-container-low: '#131d25'
  surface-container: '#17212a'
  surface-container-high: '#212b34'
  surface-container-highest: '#2c363f'
  on-surface: '#d9e4f0'
  on-surface-variant: '#bac9cc'
  inverse-surface: '#d9e4f0'
  inverse-on-surface: '#27313b'
  outline: '#849396'
  outline-variant: '#3b494c'
  surface-tint: '#00daf3'
  primary: '#c3f5ff'
  on-primary: '#00363d'
  primary-container: '#00e5ff'
  on-primary-container: '#00626e'
  inverse-primary: '#006875'
  secondary: '#c2c7ce'
  on-secondary: '#2c3137'
  secondary-container: '#42474d'
  on-secondary-container: '#b1b5bc'
  tertiary: '#e4eef3'
  on-tertiary: '#283236'
  tertiary-container: '#c8d2d7'
  on-tertiary-container: '#515a5f'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#9cf0ff'
  primary-fixed-dim: '#00daf3'
  on-primary-fixed: '#001f24'
  on-primary-fixed-variant: '#004f58'
  secondary-fixed: '#dee3ea'
  secondary-fixed-dim: '#c2c7ce'
  on-secondary-fixed: '#171c21'
  on-secondary-fixed-variant: '#42474d'
  tertiary-fixed: '#dae4e9'
  tertiary-fixed-dim: '#bec8cd'
  on-tertiary-fixed: '#141d21'
  on-tertiary-fixed-variant: '#3f484c'
  background: '#0a141d'
  on-background: '#d9e4f0'
  surface-variant: '#2c363f'
typography:
  display-lg:
    fontFamily: Montserrat
    fontSize: 48px
    fontWeight: '800'
    lineHeight: '1.1'
    letterSpacing: 0.1em
  display-sm:
    fontFamily: Montserrat
    fontSize: 32px
    fontWeight: '800'
    lineHeight: '1.2'
    letterSpacing: 0.08em
  headline-lg:
    fontFamily: Montserrat
    fontSize: 24px
    fontWeight: '700'
    lineHeight: '1.3'
    letterSpacing: 0.05em
  headline-sm:
    fontFamily: Montserrat
    fontSize: 18px
    fontWeight: '700'
    lineHeight: '1.4'
    letterSpacing: 0.05em
  body-lg:
    fontFamily: Montserrat
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
    letterSpacing: 0.02em
  body-sm:
    fontFamily: Montserrat
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.6'
    letterSpacing: 0.01em
  label-caps:
    fontFamily: Montserrat
    fontSize: 12px
    fontWeight: '700'
    lineHeight: '1'
    letterSpacing: 0.15em
  display-lg-mobile:
    fontFamily: Montserrat
    fontSize: 32px
    fontWeight: '800'
    lineHeight: '1.1'
    letterSpacing: 0.08em
spacing:
  unit: 4px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 48px
  container-max: 1440px
---

## Brand & Style
The design system embodies a "High-Contrast Brutalist-Cinematic" aesthetic. It is tailored for high-stakes environments where precision meets an epic, dark fantasy narrative. The atmosphere is deliberately cold, evoking the stillness of a glacier and the sharpness of shattered ice.

The interface should feel powerful and immovable. We avoid soft gradients and "friendly" organic shapes in favor of raw, crystalline structures and aggressive clarity. The emotional response is one of awe, focus, and cold authority.

## Colors
The palette is built on the contrast between absolute abyssal depth and the piercing radiance of enchanted ice.

- **Primary (Icy Cyan):** Used for critical actions, interactive states, and "soul-glow" effects. It represents the magical energy of the throne.
- **Secondary (Abyssal Blue):** The foundational surface color. It is nearly black but retains a hint of cold depth to prevent the UI from feeling "hollow."
- **Frost White:** Reserved for high-priority text and iconography to ensure maximum legibility against dark backgrounds.
- **Surface Tiers:** Use deep, desaturated blues to create hierarchical separation between containers without breaking the dark atmosphere.

## Typography
We utilize **Montserrat** exclusively to achieve a runic, geometric feel.

Headings must use wide letter-spacing and uppercase styling to evoke the sensation of inscriptions carved into stone. Body text remains legible but maintains a slightly wider tracking than standard to preserve the "cold" and "airy" spirit of the design system.

Avoid italics; the system relies on weight and case-transformations for emphasis to maintain a rigid, architectural structure.

## Layout & Spacing
The layout follows a **Fixed Grid** model on desktop to create a sense of focused, cinematic composition.

- **Desktop:** 12-column grid with generous 24px gutters. Content is centered with wide margins to emphasize the "Throne" (the central data or action).
- **Mobile:** 4-column grid.
- **Rhythm:** Spacing is strictly linear, based on a 4px increment. Use larger spacing values (64px+) between sections to create "voids" that simulate the vastness of a frozen landscape.

## Elevation & Depth
In this design system, depth is communicated through **Crystalline Glow** and **High-Contrast Borders** rather than shadows.

- **Base Layer:** Abyssal Blue (#0a0f14).
- **Interactive Layer:** 1px solid borders using Icy Cyan or Frost White at varying opacities (20% for inactive, 100% for active).
- **Glow Effects:** Use `box-shadow` or `drop-shadow` with 0 blur and a specific spread, or a very tight, high-intensity glow (`0 0 10px #00e5ff`) to simulate light emitting from within an ice crystal.
- **Glassmorphism:** Use sparingly for overlays. Apply high-intensity backdrop-blur (20px+) with a 10% white tint to simulate frost on glass.

## Shapes
Sharpness is a core pillar. All UI elements—buttons, cards, inputs, and modals—must have **0px border radius**.

The only exception to the "rectangle" rule is 45-degree chamfered corners for decorative elements or primary action buttons to reinforce the "carved stone/ice" aesthetic. Circular elements are strictly prohibited unless used for user avatars.

## Components

### Buttons
- **Primary:** Solid Icy Cyan background with Abyssal Blue text. No rounded corners. On hover, add a 1px white inner border and a cyan outer glow.
- **Secondary:** Transparent background with a 1px Frost White border. Text in Frost White.
- **Ghost:** Uppercase text only with 0.15em letter spacing.

### Cards
- Background: A slightly lighter shade of Abyssal Blue.
- Border: 1px solid border at 10% opacity Frost White.
- Header: Separated by a 1px horizontal rule.

### Input Fields
- Underline style only, or a full rectangle with a very dark background.
- Focus state: The bottom border transitions to 100% Icy Cyan with a faint vertical glow climbing the sides of the input.

### Chips / Tags
- Small rectangular boxes. High contrast. Use Icy Cyan for "Active" states and Abyssal Blue with White borders for "Neutral" states.

### Checkboxes & Radios
- Checkboxes: Perfect squares. Active state is a solid Icy Cyan fill.
- Radios: Diamonds (45-degree rotated squares) instead of circles to maintain the sharp aesthetic.