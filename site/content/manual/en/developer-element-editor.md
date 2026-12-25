# Integrate the Element Editor UI

`@galacean/design-system-ui` provides React forms and HTML previews. `@galacean/design-system/element-editor` provides framework-independent schemas, field bindings, and edit transactions. The host owns selection scope, global history, permissions, and document persistence.

## Select Business Elements

Define editable fields and selection scope with `ElementEditorSchema`; there is no need to change the package's built-in panel. Example for SVG elements:

```tsx
import { useEffect, useState } from 'react'
import { SchemaElementEditor } from '@galacean/design-system-ui'
import type { ElementEditorSchema } from '@galacean/design-system/element-editor'
import type { Artis } from '@galacean/artis'

const schema: ElementEditorSchema = {
  id: 'my-svg-editor',
  selection: { namespace: 'svg', excludeSelector: 'defs, clipPath, mask, symbol, metadata' },
  sections: [{ title: 'Appearance', fields: [
    { key: 'fill', label: 'Fill', control: 'color', binding: { kind: 'style', property: 'fill' } },
    { key: 'strokeWidth', label: 'Stroke width', control: 'number', min: 0,
      binding: { kind: 'attribute', name: 'stroke-width' } },
  ] }],
}

export function SvgEditor ({ artis, cardId }: { artis: Artis; cardId: string }) {
  const [element, setElement] = useState<Element | null>(null)
  useEffect(() => {
    const targeting = artis.htmlCard.elementTargeting
    const off = targeting.on('selectionchange', selection => setElement(selection?.element ?? null))
    const entered = targeting.enter(cardId, { ...schema.selection, selectableRoot: 'body' })
    if (!entered) off()
    return () => { off(); if (entered) targeting.exit() }
  }, [artis, cardId])
  return <SchemaElementEditor schema={schema} element={element} />
}
```

Selection rules apply consistently to iframe clicks/hover, host hit testing, programmatic `select()`, and returned-message validation. Updating a card's rules recreates its selection session. Give HTML and SVG business flows explicit namespaces and include/exclude selectors.

## Fields and Bindings

Fields can declare `key`, `label`, `control`, and `binding`, plus `options`, `min/max/step`, `defaultValue`, `validate`, and `visibleWhen`.

| Binding | Behavior |
| --- | --- |
| `{ kind: 'style', property }` | Reads/writes authored or computed CSS; can fall back to inline CSS when Tailwind cannot express a value |
| `{ kind: 'attribute', name }` | Reads/writes the exact attribute and preserves case; `null` or an empty string removes it |
| `{ kind: 'text' }` | Edits leaf text; rejects writes when child elements exist to preserve structure |
| `{ kind: 'handler', name }` | Delegates to a host-registered `ElementEditorFieldHandler` |

Use `number` for unitless values and `length` for CSS lengths. A `length` field can define units, presets, and a custom default; keywords such as `auto` are presets, not units. Preserve `calc()`, `var()`, and values that cannot be safely parsed instead of silently overwriting them.

Show a Token suggestion only for an exact match. Write a Token, fixed value, or detached value only after an explicit user choice. Pass edit intent such as `tailwindClassToken` and `detachToken` through the transaction; do not send only the final CSS value.

## History and Persistence

`SchemaElementEditor` provides local undo, redo, and reset by default. For host-wide history, pass `onMutation(mutation)` and let the host call `undo/redo`; set `showActions={false}` to hide local controls. Do not record a new history entry when `changed` is false.

For simple flows, pass a `schema` and `element`. To preserve a session across selection changes or panel unmounts, let the host create and cache `createElementEditorSession()`; do not create a new session on each render. Keep the schema stable during a session and change `schema.id` / `sessionKey` explicitly when fields or selection rules change.

Persistence belongs to the host. For HTML documents, serialize the complete canonical document rather than saving form values alone, which would lose the SVG/DOM tree. Include undo/redo operations returned from async font loading in the host transaction.

## Custom Controls and Fonts

Register `ElementEditorFieldHandler` for complex fields. Custom controls use `renderField()` and call `onInteractionEnd()` after continuous drag/input to close the history group.

On `HtmlElementQuickEditPanel`, `renderField` replaces the control in a standard style row, and `getFieldOptions` sets its placeholder, inline opacity read-only state, and cancel callback. On `ElementEditorFieldControl`, `dropdown` enables a dropdown for select fields, and `opacityInputReadOnly` makes the inline opacity input of a color field read-only.

Font choices come from host font libraries and system fonts. Use `prepareElementFont()` with the host's `resolveStylesheets` to load web fonts. Apply styles only after successful loading; on failure, remove newly added stylesheets and preserve the original value. The host configures font URLs, proxies, and persistence; the SDK does not embed business domains.

## Integration Checklist

- HTML/SVG selection scopes are isolated and pointer selection matches programmatic `select()`.
- Opening the form, reading defaults, and switching elements do not write to the DOM.
- Edits, batch transactions, undo/redo, and reset restore values and Token bindings.
- Unrelated attributes are preserved and text writes cannot replace elements with children.
- After saving and reopening the full document, the node tree, attributes, and styles remain intact.
