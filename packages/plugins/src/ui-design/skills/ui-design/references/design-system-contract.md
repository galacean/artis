# Design system contract

Return a JSON object with a `definition` property for the `define_design_system` action.

`definition` fields:

- `name`: short human-readable system name.
- `description`: the intended product personality and use.
- `colors`: `strategy` plus `primary` and any of `secondary`, `tertiary`, `accent`, `background`, `surface`, `onBackground`, `onSurface`, `outline`, `success`, `warning`, and `error`. Color values must be six-digit hexadecimal colors.
- `typography`: `tone`, `expression`, and `reading`; optionally `familyPreference`.
- `cornerRadius`: `sharp`, `subtle`, `rounded`, or `soft`.
- `density`: `compact`, `comfortable`, or `spacious`.
- `productSurface`: `dashboard`, `marketing`, `ecommerce`, `documentation`, `content`, `webapp`, or `mobile-app`.
- `visualDirection`: `tone`, `material`, `imagery`, `keywords`, and `avoid`.
- `coreModules`: a short list of key interface modules.

Color strategy is one of `fidelity`, `tonalSpot`, `vibrant`, `expressive`, or `content`. Typography tone is one of `neutral`, `professional`, `warm`, `playful`, `bold`, `vintage`, or `futuristic`; expression is `restrained`, `balanced`, or `distinctive`; reading is `interface`, `long-form`, or `display`; family preference is `auto`, `sans`, `serif`, `display`, `mono`, or `handwriting`. Visual tone is `professional`, `playful`, `premium`, `editorial`, `technical`, `warm`, or `bold`.

The host generates Markdown from the definition, runs the design-system linter and contrast repair, assigns a project revision, and publishes an immutable artifact. Do not generate the Markdown yourself or state that a draft definition is already a saved design system.
