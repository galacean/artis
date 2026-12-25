# Artis Agent Studio Design Principles

This document describes the product interface of the workspace itself. It does not constrain canvas content created by users, generated HTML, or third-party work. Built-in design-system resources support the design workflow; they are not the configuration source for the workspace theme.

## Design Direction

Artis Agent Studio is a creative workspace organized around the canvas and conversation. The interface should be quiet, clear, and compact, keeping the work and current task at the visual center. Tools, settings, and status should be easy to find without competing with canvas content. Keep adjacent interfaces visually and behaviorally consistent, and do not introduce an isolated visual system for a single feature.

## Layout and Hierarchy

- Group related actions nearby and align repeated fields and tools. Use a compact density for toolbars and property panels that supports frequent operation.
- Distinguish the canvas, panels, and overlays with backgrounds, borders, spacing, and text hierarchy. Avoid unnecessary decoration or nested cards.
- Leave room for different screen sizes, longer translations, and RTL. Prevent overlays from being clipped by the viewport or scroll areas. Preserve the expected direction for coordinates, numbers, code, and user content.

## Visual Language

- Use neutral backgrounds and clear text hierarchy. Apply accent color to primary actions, selection, and meaningful states, and use the corresponding semantic colors for danger, warning, and success.
- Base colors, typography, radii, shadows, and dimensions on [product.config.ts](product.config.ts) and [base styles](src/styles/base.css), applied through theme variables. Account for both light and dark themes when adding semantic tokens. Artwork, brand assets, and user-selected colors are not constrained by the product UI theme.
- Maintain a compact, restrained visual scale: `14px` for base body text, `12px` for toolbars, property panels, and standard buttons; toolbar controls should primarily be `28px` tall, while standard buttons and form controls should primarily be `34px-36px` tall. Follow `--radius-sm` (`4px`), `--radius` (`8px`), and `--radius-lg` (`12px`) for radii. Build interface hierarchy primarily through `1px` borders and neutral background differences; reserve shadows (`--shadow-sm/md/lg`) for overlays and dialogs.
- Keep the size, spacing, and states of adjacent controls consistent. Use the project's native CSS and existing base style classes; do not rewrite unrelated legacy styles merely for visual uniformity.

## Interaction and Accessibility

- Choose controls that match the operation's semantics and clearly communicate applicable selected, hover, focus, disabled, error, and mixed-value states. Do not rely only on color or hover for information.
- Icons should accurately describe their actions and provide localized accessible names and tooltips. Keep keyboard focus visible, and ensure keyboard, pointer, and touch interactions match control semantics.
- Keep canvas operations predictable for preview, submission, and undo behavior. Preview or hover must not accidentally submit changes; overlays should support sensible dismissal and focus restoration.
- Use the project's localized resources for all user-visible copy and support long copy and RTL. Loading, empty, and error states should provide clear feedback.

See the [Apps Web UI Contract](../../.github/instructions/apps-web-ui.instructions.md) for component details, implementation constraints, and validation requirements.
