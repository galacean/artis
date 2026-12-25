---
name: Glacial Canyon
colors:
  surface: '#0f1419'
  surface-dim: '#0f1419'
  surface-bright: '#353a3f'
  surface-container-lowest: '#0a0f14'
  surface-container-low: '#171c21'
  surface-container: '#1b2025'
  surface-container-high: '#252a30'
  surface-container-highest: '#30353b'
  on-surface: '#dee3ea'
  on-surface-variant: '#bac9cc'
  inverse-surface: '#dee3ea'
  inverse-on-surface: '#2c3137'
  outline: '#849396'
  outline-variant: '#3b494c'
  surface-tint: '#00daf3'
  primary: '#c3f5ff'
  on-primary: '#00363d'
  primary-container: '#00e5ff'
  on-primary-container: '#00626e'
  inverse-primary: '#006875'
  secondary: '#a8caef'
  on-secondary: '#0b3351'
  secondary-container: '#274969'
  on-secondary-container: '#97b8dd'
  tertiary: '#daf1f4'
  on-tertiary: '#1f3436'
  tertiary-container: '#bed5d8'
  on-tertiary-container: '#485d5f'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#9cf0ff'
  primary-fixed-dim: '#00daf3'
  on-primary-fixed: '#001f24'
  on-primary-fixed-variant: '#004f58'
  secondary-fixed: '#cfe5ff'
  secondary-fixed-dim: '#a8caef'
  on-secondary-fixed: '#001d34'
  on-secondary-fixed-variant: '#274969'
  tertiary-fixed: '#d0e7ea'
  tertiary-fixed-dim: '#b4cbce'
  on-tertiary-fixed: '#091f21'
  on-tertiary-fixed-variant: '#364a4d'
  background: '#0f1419'
  on-background: '#dee3ea'
  surface-variant: '#30353b'
typography:
  headline-xl:
    fontFamily: Montserrat
    fontSize: 64px
    fontWeight: '700'
    lineHeight: '1.1'
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Montserrat
    fontSize: 40px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.01em
  headline-lg-mobile:
    fontFamily: Montserrat
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
  headline-md:
    fontFamily: Montserrat
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1'
    letterSpacing: 0.05em
spacing:
  unit: 8px
  container-max: 1440px
  gutter: 24px
  margin-desktop: 64px
  margin-mobile: 20px
---

## Brand & Style
The design system is inspired by the extreme contrasts of arctic landscapes: the razor-sharp edges of ice shelves and the infinite depth of glacial crevasses. It targets high-performance technology, scientific data visualization, and luxury adventure platforms.

The aesthetic is a hybrid of **Minimalism** and **Glassmorphism**, emphasizing "high-clarity" through translucent layers that mimic crystalline structures. The emotional response should be one of awe, precision, and absolute stillness. Visuals prioritize vast whitespace (the "tundra") punctuated by sharp, high-contrast elements (the "ice shards").

## Colors
The palette utilizes a "Deep Arctic" foundation. The primary color is a crystalline cyan, used sparingly for critical actions and data highlights. The secondary color represents the deep shadows of a canyon—a rich, desaturated navy.

**Color Roles:**
- **Primary (Crystalline Cyan):** Interactive states, progress indicators, and primary call-to-actions.
- **Secondary (Deep Blue):** Sub-surfaces and structural depth.
- **Neutral (Dark Slate/Frost White):** The background is a near-black slate (#0A0F14). Text uses varying grades of frost whites to ensure high legibility against the dark void.
- **Accent (Glacial White):** Pure white (#FFFFFF) is reserved for the highest points of "light" on the UI, mimicking sun hitting snow.

## Typography
The typography strategy pairs the geometric strength of **Montserrat** for headlines with the utilitarian precision of **Inter** for body text.

Headlines should feel "frozen"—tight tracking and bold weights mimic the density of ice. Body text is spaced generously to ensure clarity and breathability. Use uppercase labels for metadata to reinforce the technical, "instrument-panel" feel of the system.

## Layout & Spacing
The layout follows a **Fixed Grid** model on desktop to maintain "sculpted" compositions, transitioning to a fluid model on smaller screens.

**Structure:**
- **Desktop:** 12-column grid with 24px gutters. Use large 64px margins to create a sense of vast, uninhabited space.
- **Tablet:** 8-column grid with 24px gutters.
- **Mobile:** 4-column grid with 16px gutters and 20px margins.

Spacing should be aggressive. Content blocks should be separated by significant vertical gaps (e.g., 80px or 120px) to evoke the scale of a canyon.

## Elevation & Depth
Depth is achieved through **Glassmorphism** and layering rather than traditional shadows.

1.  **Base Layer:** The deepest slate (#0A0F14).
2.  **Mid Layer (Canyon Walls):** Semi-transparent dark blue overlays (Opacity: 40-60%) with a 20px backdrop blur.
3.  **Top Layer (Ice Shards):** Translucent frost-white surfaces (Opacity: 10-15%) with a heavy backdrop blur (40px) and a 1px solid "ice-edge" border (White @ 20% opacity).

Avoid soft shadows. If a shadow is necessary for accessibility, use a "Hard Shadow"—1px offset with 0 blur in a bright cyan to simulate light refracting through a crystal edge.

## Shapes
This design system utilizes **Sharp (0)** roundedness. Every element—buttons, cards, inputs, and images—must have 90-degree corners. This mimic the jagged, fractured nature of ice shards and reinforces the "cold precision" of the brand. No exceptions for UI containers; only circular icons or avatars may break this rule to provide a focal point.

## Components
- **Buttons:** Primary buttons are solid Crystalline Cyan with black text for maximum contrast. Secondary buttons use the "Ice Shard" glass effect with a 1px white border. Hover states should trigger a "glint" effect (a white gradient sweep).
- **Cards:** No background color—only a backdrop-blur filter and a 1px frost border. Content within should appear to float within the "ice."
- **Inputs:** Dark, recessed fields with a bottom-only 2px border that glows Cyan when focused.
- **Chips/Labels:** Small, rectangular tags with monochromatic fills and high-contrast text.
- **Progress Bars:** Thin, 2px neon cyan lines that "cut" through the dark background.
- **Navigation:** A fixed, glassmorphic top bar that blurs the content beneath it as the user scrolls, creating a sense of moving through a frozen mist.