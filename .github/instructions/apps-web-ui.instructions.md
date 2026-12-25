---
description: "Follow the shared UI, theme, and accessibility contracts when creating or modifying interfaces, styles, forms, canvas toolbars, and interactions in apps/web."
applyTo: "apps/web/**"
---

# Apps Web UI Contract

Applies to the product UI in `apps/web`, not to user-generated HTML, canvas content, or third-party work. Perform the following reads and checks only for interface, style, or interaction changes (pure logic or non-UI changes do not require additional reads). Before adding or modifying an interface, read `apps/web/DESIGN.md` and inspect adjacent implementations, `apps/web/src/components/ui/index.ts`, `apps/web/src/styles/base.css`, and `apps/web/product.config.ts`. Do not modify unrelated legacy code merely to satisfy these guidelines.

## Control Selection

- Reuse `FieldSelect` for forms, `ToolbarSelect` for toolbars, or `PillSelect` for pills. If another variant is genuinely needed, extend `UISelect`. Do not use the browser-default `<select>` directly in product interfaces, and do not create a separate dropdown implementation.
- Use `Checkbox` for multiple selections or independent binary choices, and `Switch` for immediate toggles. Do not use the default `<input type="checkbox">` in product interfaces. Preserve `checked`, `disabled`, `indeterminate`, labels, and form semantics.
- Prefer existing segmented controls or semantic radio groups for mutually exclusive options. Use the project's styled `input[type="range"]` for continuous ranges. Native file, color, URL, search, and text inputs may be used for their corresponding platform capabilities; do not extend these restrictions to every native input.
- Use `ScrubInput` or `CommitNumberInput` for draggable numeric fields on the canvas. Configure step, rate, minimum/maximum, and Auto based on units and properties, and preserve keyboard editing, mixed values, cancellation, and existing submit/undo semantics. Prefer these components for other numeric fields unless dragging is unsuitable for the interaction.
- Prefer existing button style classes in `base.css` for standard text and icon actions (`.primary-button`, `.secondary-button`, `.danger-quiet-button`, `.icon-button`, `.square-button`, `.text-link`, `.modal-close-button`). Do not define a separate button appearance.
- Use `ToolbarButton` and `Icon` for toolbar icon buttons, and `ToolbarIconMenu` for toolbar menus with icon triggers. Prefer built-in `IconName` values from `apps/web/src/components/remix-icon-paths.ts`, extending that file in the same way if an icon is missing. Do not hand-write inline `<svg>` elements or introduce an external icon library. Icons must accurately describe the action and provide localized accessibility names and `data-tooltip`; reuse the global tooltip from `base.css` and use `data-tooltip-pos="inline-start" | "inline-end"` when direction matters instead of writing separate bubble styles.
- Reuse `SubToolMenu` for canvas submenus, `useUIContextMenu` for context menus, `Dialog`/`ConfirmDialog` for standard dialogs, and `useUIDismissible` for dismissal and overlay behavior.
- Use existing segmented icon-selection styles to represent selected, hover, focus, and disabled states. Hover previews must not submit canvas changes. Do not change option semantics or remove existing keyboard capabilities for visual consistency.
- These restrictions do not prohibit semantic native elements inside shared base components. If a platform API, accessibility requirement, or special interaction cannot be supported by existing components, first extend the shared component. Only when reuse is impossible, use a styled native control and explain the exception in the code or change description.

## Implementation Constraints

- Use native CSS, split by feature into separate style files, and CSS theme variables. **Do not use Tailwind** or introduce external UI or CSS frameworks.
- Do not hard-code product UI colors. CamelCase tokens in `apps/web/product.config.ts` are automatically converted to kebab-case CSS variables, with dark-theme overrides through `:root[data-theme='dark']`. Common layers include background `--bg`/`--panel`/`--subtle`/`--muted`, text `--text-strong`/`--text`/`--text-muted`/`--text-soft`, borders `--border`/`--border-strong`, and shadows `--shadow-sm/md/lg`. Use `--primary-action`/`--primary-action-text` for primary button backgrounds and text; do not use the decorative `--primary` accent as a light-theme button background. Update both light and dark themes whenever adding new semantic tokens.
- Prefer CSS logical properties for layout and positioning (`inset-inline-*`, `margin-inline`, `padding-inline`, `text-align: start`) to support RTL. Overlays must account for viewport boundaries, scroll clipping, stacking, outside clicks, and Escape, and restore focus sensibly when closed. Interactive controls must expose appropriate `aria-*` states and must not rely on the browser-native `title` to communicate important information.
- Preserve canvas input, selection, undo/redo, and existing data submission timing. Dragging or previewing must not cause repeated accidental submissions.
- Put new user-visible copy in `apps/web/src/shared/i18n` and follow `apps/web/src/shared/i18n/glossary.md`. Keep `locales/zh-CN.ts` synchronized with every target-language resource under `locales/*.json`.

## Completion Checks

- Inspect new or modified product JSX for native select/checkbox controls that bypass shared components. Exceptions should be internal to base components or have a clear platform requirement.
- Add or update adjacent Vitest coverage for value updates, disabled/mixed states, and keyboard/dismissal behavior. For canvas operations, verify preview, submit, and undo semantics. Run the relevant targeted tests and, when necessary, `pnpm --filter @galacean/artis-agent-web test` and `pnpm exec tsc -p apps/web/tsconfig.json --noEmit`.
- For layout, overlays, themes, or new interactions, inspect desktop and narrow-screen layouts in the browser, plus applicable dark, RTL, and long-copy scenarios. Confirm that there is no clipping, overlap, or default control appearance. Explicitly note any scenario that could not be verified.
