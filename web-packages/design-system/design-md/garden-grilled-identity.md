---
name: Garden-Grilled Identity
colors:
  surface: '#fcf9f8'
  surface-dim: '#dcd9d9'
  surface-bright: '#fcf9f8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f6f3f2'
  surface-container: '#f0eded'
  surface-container-high: '#eae7e7'
  surface-container-highest: '#e4e2e1'
  on-surface: '#1b1c1c'
  on-surface-variant: '#5d403a'
  inverse-surface: '#303030'
  inverse-on-surface: '#f3f0f0'
  outline: '#926f68'
  outline-variant: '#e7bdb5'
  surface-tint: '#b91d00'
  primary: '#a91a00'
  on-primary: '#ffffff'
  primary-container: '#d62300'
  on-primary-container: '#ffeeea'
  inverse-primary: '#ffb4a5'
  secondary: '#835337'
  on-secondary: '#ffffff'
  secondary-container: '#febe9b'
  on-secondary-container: '#794b2f'
  tertiary: '#8c4000'
  on-tertiary: '#ffffff'
  tertiary-container: '#b15300'
  on-tertiary-container: '#ffeee7'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdad3'
  primary-fixed-dim: '#ffb4a5'
  on-primary-fixed: '#3e0400'
  on-primary-fixed-variant: '#8e1400'
  secondary-fixed: '#ffdbc9'
  secondary-fixed-dim: '#f8b996'
  on-secondary-fixed: '#331200'
  on-secondary-fixed-variant: '#673c21'
  tertiary-fixed: '#ffdbc8'
  tertiary-fixed-dim: '#ffb68b'
  on-tertiary-fixed: '#321200'
  on-tertiary-fixed-variant: '#753400'
  background: '#fcf9f8'
  on-background: '#1b1c1c'
  surface-variant: '#e4e2e1'
typography:
  display-lg:
    fontFamily: Epilogue
    fontSize: 56px
    fontWeight: '800'
    lineHeight: 64px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Epilogue
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
  headline-lg-mobile:
    fontFamily: Epilogue
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
  title-md:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  gutter: 16px
  margin-mobile: 16px
  margin-desktop: 64px
  stack-gap-sm: 8px
  stack-gap-md: 16px
  stack-gap-lg: 32px
---

## Brand & Style

The design system is a warm, tactile, and appetizing framework inspired by the "flame-grilled" heritage. It targets a broad, diverse audience seeking comfort and speed without sacrificing a sense of quality. The emotional response is one of "satisfying hunger" through a visual language that feels organic, bold, and approachable.

The style is **Tactile / Skeuomorphic** mixed with **Modern Minimalism**. It avoids clinical coldness by using "squishy" interaction states, soft organic curves, and a rich, saturated palette that mimics fresh ingredients and toasted buns. High-quality food photography is treated as a primary UI element, often breaking the grid to create a sense of abundance and energy.

## Colors

The palette is rooted in the "Garden-Grilled" philosophy, utilizing high-contrast tones that evoke heat, freshness, and earthy reliability.

- **Primary & Primary Container**: The core "Flame Red" (`#D62300`) is used for critical actions and brand emphasis. It is paired with its **Primary Container** (`#FBEAE7`), a soft, warm tint used for background surfaces of alert banners or active navigation states to ensure the primary red remains legible and vibrant.
- **Secondary & Secondary Container**: "Deep Flame Brown" (`#502910`) provides grounding and authority. Its **Secondary Container** (`#F2EBE6`) acts as a warm neutral base for content cards and grouping, replacing harsh grays with a tone reminiscent of parchment or flour.
- **Tertiary**: "Zesty Orange" (`#FF8732`) is reserved for highlights, promotional badges, and secondary call-to-actions.
- **Neutral**: A charcoal "Char" (`#2B2B2B`) is used for maximum legibility in typography and iconography.

All background surfaces should lean towards off-white/cream rather than pure white to maintain the organic, grilled aesthetic.

## Typography

This design system utilizes **Epilogue** for display and headline roles to provide a distinctive, editorial, and geometric feel that mirrors bold brand messaging. For body text and functional labels, **Be Vietnam Pro** is used for its friendly, contemporary, and highly legible characteristics.

Headlines should use heavy weights (700+) to simulate the "boldness" of the brand. Body text maintains generous line height to ensure readability against warm, tinted backgrounds. Letter spacing is slightly tightened on display text for a punchy, impactful appearance.

## Layout & Spacing

The layout follows a **Fluid Grid** model with a base unit of 4px. This ensures all elements scale proportionately across devices while maintaining a tight, professional rhythm.

- **Mobile**: 4-column grid, 16px margins, 16px gutters.
- **Desktop**: 12-column grid, max-width 1280px, 64px margins, 24px gutters.

Spacing between components (Stack Gaps) should be generous to avoid visual clutter, favoring the `stack-gap-lg` (32px) for major section breaks to emphasize a premium, spacious feel.

## Elevation & Depth

Hierarchy is achieved through **Tonal Layers** and **Ambient Shadows**. Surfaces do not "float" in a void; they sit on top of each other like layers of a burger.

1.  **Level 0 (Base)**: The primary background color.
2.  **Level 1 (Cards/Containers)**: Uses the `secondary_container_hex` with a very soft, diffused shadow (15% opacity of the secondary color) to suggest a physical presence.
3.  **Level 2 (Interactive/Floating)**: Used for buttons and active states. These feature a "tactile" 2px bottom border (inner shadow) to make them look pressable and physical.

Avoid high-contrast black shadows. Instead, use "Tinted Shadows"—shadows that inherit a small percentage of the primary or secondary brand colors to maintain warmth.

## Shapes

The shape language is **Rounded**, reflecting the soft, organic nature of food products.

- **Standard Elements**: Buttons and input fields use a 0.5rem (8px) radius.
- **Large Containers**: Product cards and modal overlays use `rounded-lg` (16px) to appear friendly and non-threatening.
- **Promotional Elements**: Use `rounded-xl` (24px) for featured banners to create a distinct visual "softness" that draws the eye.

## Components

- **Buttons**: Primary buttons are solid `primary_color_hex` with white text. They should have a "squishy" active state (slight scale down to 0.98) to enhance the tactile feel.
- **Cards**: Cards should use `secondary_container_hex` as their base fill. Images within cards should have a subtle inner-glow to feel integrated into the surface.
- **Chips**: Used for categories (e.g., "Flame-Grilled", "Sides"). Chips use the `secondary_container_hex` with `secondary_color_hex` text.
- **Input Fields**: Borders are 1px solid `secondary_color_hex` at 20% opacity. Upon focus, the border thickens to 2px using the `primary_color_hex`.
- **Lists**: Items are separated by subtle `secondary_color_hex` dividers at 10% opacity, with generous vertical padding (16px) to maintain the airy layout.
- **Selection Controls**: Checkboxes and radio buttons use the `primary_color_hex` for the selected state, featuring the same rounded corner logic as other UI elements.