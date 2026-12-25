---
name: Aotearoa Naturalist
colors:
  surface: '#f7faf3'
  surface-dim: '#d8dbd4'
  surface-bright: '#f7faf3'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f5ed'
  surface-container: '#ecefe7'
  surface-container-high: '#e6e9e2'
  surface-container-highest: '#e0e4dc'
  on-surface: '#191d18'
  on-surface-variant: '#42493e'
  inverse-surface: '#2d312c'
  inverse-on-surface: '#eff2ea'
  outline: '#72796e'
  outline-variant: '#c2c9bb'
  surface-tint: '#3e6835'
  primary: '#022c01'
  on-primary: '#ffffff'
  primary-container: '#1a4314'
  on-primary-container: '#82b175'
  inverse-primary: '#a3d394'
  secondary: '#1f6580'
  on-secondary: '#ffffff'
  secondary-container: '#a1e0ff'
  on-secondary-container: '#1d647f'
  tertiary: '#222528'
  on-tertiary: '#ffffff'
  tertiary-container: '#383b3e'
  on-tertiary-container: '#a2a5a8'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#bff0af'
  primary-fixed-dim: '#a3d394'
  on-primary-fixed: '#002200'
  on-primary-fixed-variant: '#27501f'
  secondary-fixed: '#bee9ff'
  secondary-fixed-dim: '#90cfed'
  on-secondary-fixed: '#001f2a'
  on-secondary-fixed-variant: '#004d65'
  tertiary-fixed: '#e0e3e6'
  tertiary-fixed-dim: '#c4c7ca'
  on-tertiary-fixed: '#191c1e'
  on-tertiary-fixed-variant: '#44474a'
  background: '#f7faf3'
  on-background: '#191d18'
  surface-variant: '#e0e4dc'
typography:
  display-lg:
    fontFamily: Playfair Display
    fontSize: 64px
    fontWeight: '700'
    lineHeight: 72px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Playfair Display
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Playfair Display
    fontSize: 40px
    fontWeight: '600'
    lineHeight: 48px
  headline-lg-mobile:
    fontFamily: Playfair Display
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
  headline-md:
    fontFamily: Playfair Display
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.05em
  caption:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 8px
  container-max: 1280px
  gutter: 24px
  margin-mobile: 20px
  margin-desktop: 48px
  stack-sm: 16px
  stack-md: 32px
  stack-lg: 64px
---

## Brand & Style
The design system is built upon the "100% Pure" philosophy, evoking the breathtaking and untamed beauty of New Zealand. The personality is inherently welcoming and authentic, prioritizing clarity and a deep connection to the natural world.

The design style is **Organic Minimalism**. It leverages heavy whitespace to simulate the expansive horizons of the Pacific, paired with sophisticated typography that feels both traditional and contemporary. Visual interest is generated through subtle topographical textures—fine-line elevation maps—rather than heavy digital effects. The emotional response is one of serenity and premium craftsmanship, positioning the interface as a quiet vessel for high-quality environmental and travel content.

## Colors
The palette is derived from the elemental landscapes of New Zealand.

- **Fern Green (#1A4314)**: The primary anchor, used for high-importance branding, primary actions, and deep structural elements. It represents the lush native bush.
- **Ocean Blue (#005670)**: The secondary accent, used for interactive elements, links, and coastal-themed content blocks.
- **Mountain Mist Gray (#F2F4F7)**: The primary surface color. This off-white provides a softer, more organic feel than pure white, reducing eye strain and mimicking the soft light of a clouded peaks.
- **Inky Basalt (#2D312C)**: A soft black used for primary typography to ensure high legibility while maintaining a natural, stone-like warmth.

## Typography
The typography strategy relies on the contrast between the evocative, editorial nature of **Playfair Display** and the modern, highly readable **Plus Jakarta Sans**.

Display and Headline roles use the serif face to convey heritage and premium quality. Body copy and labels use the sans-serif face for its friendly and open counters, ensuring accessibility across long-form content. Labels should frequently use sentence case or gentle all-caps with increased tracking for a modern, architectural feel.

## Layout & Spacing
The layout system follows a **Fluid Grid** with generous inner-container margins to ensure the content "breathes," mirroring the vast open spaces of the landscape.

- **Desktop**: A 12-column grid with 24px gutters. Content should be centered with a maximum width of 1280px.
- **Mobile**: A 4-column grid with 16px gutters and 20px side margins.
- **Rhythm**: Use an 8px base unit. Vertical stack spacing should be aggressive (64px+) between major sections to emphasize the "Pure" and "Airy" brand pillars.
- **Topographical Overlays**: Backgrounds should occasionally feature extremely low-opacity (2-3%) SVG line patterns representing elevation contours, fixed to the background to create a sense of geographical depth.

## Elevation & Depth
In this design system, depth is achieved through **Tonal Layers** rather than heavy shadows. The UI remains relatively flat to preserve its "pure" aesthetic.

- **Level 0 (Base)**: Mountain Mist Gray (#F2F4F7).
- **Level 1 (Cards/Floating UI)**: Pure White (#FFFFFF) with a very soft, "Ambient Shadow" (0px 4px 20px, 4% opacity Fern Green tint).
- **Interactive States**: Use subtle shifts in background saturation or 1px strokes rather than significant elevation increases.
- **Glassmorphism**: Limited use of high-blur (20px+) backdrops for navigation bars to maintain the feeling of mist or clear water, allowing the background colors to bleed through softly.

## Shapes
The shape language is "Soft and Organic." While the user requested a specific "Round 16" feel, this is translated into a consistent 0.5rem (8px) base for standard components, scaling up to 1.5rem (24px) for prominent cards and containers. This creates a "pebble-like" smoothness that feels natural and approachable, avoiding the harshness of sharp geometric corners while remaining more structured than a full-pill design.

## Components
- **Buttons**: Primary buttons are solid Fern Green with white text and 8px corners. Secondary buttons use a 1.5px Fern Green stroke with a transparent background.
- **Cards**: Large 24px corner radius. White background. Topographical textures may be clipped within image containers inside cards.
- **Inputs**: Field backgrounds are 4% darker than the surface color (#EBEEF2) with a 1px Mountain Mist border. Focus states use a 2px Ocean Blue ring.
- **Chips/Tags**: Small, 100px radius (pill), using low-saturation versions of Fern Green or Ocean Blue with dark text to indicate categories like "North Island" or "Coastal."
- **Lists**: Clean, borderless entries separated by 1px "Mountain Mist" lines. Use generous 20px vertical padding for each item.
- **Imagery**: All photography should use high-quality, natural-light images of New Zealand landscapes, featuring soft-focus backgrounds and deep green/blue tones to align with the palette.