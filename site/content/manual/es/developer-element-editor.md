# Integrar la interfaz del editor de elementos

`@galacean/design-system-ui` proporciona formularios React y vistas previas HTML. `@galacean/design-system/element-editor` proporciona esquemas independientes del framework, vinculaciones de campos y transacciones de edición. El host es responsable del alcance de selección, el historial global, los permisos y la persistencia del documento.

## Seleccionar elementos de negocio

Defina los campos editables y el alcance de selección con `ElementEditorSchema`; no es necesario modificar el panel integrado del paquete. Ejemplo para elementos SVG:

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

Las reglas de selección se aplican de forma consistente a los clics/hover en el iframe, la prueba de impacto del host, `select()` programático y la validación de mensajes devueltos. Actualizar las reglas de una tarjeta recrea su sesión de selección. Asigne espacios de nombres explícitos a los flujos de negocio HTML y SVG e incluya selectores de inclusión/exclusión.

## Campos y vinculaciones

Los campos pueden declarar `key`, `label`, `control` y `binding`, además de `options`, `min/max/step`, `defaultValue`, `validate` y `visibleWhen`.

| Vinculación | Comportamiento |
| --- | --- |
| `{ kind: 'style', property }` | Lee/escribe CSS autorado o calculado; puede recurrir a CSS en línea cuando Tailwind no puede expresar un valor |
| `{ kind: 'attribute', name }` | Lee/escribe el atributo exacto y preserva las mayúsculas y minúsculas; `null` o una cadena vacía lo elimina |
| `{ kind: 'text' }` | Edita el texto hoja; rechaza escrituras cuando existen elementos hijos para preservar la estructura |
| `{ kind: 'handler', name }` | Delega a un `ElementEditorFieldHandler` registrado en el host |

Use `number` para valores sin unidad y `length` para longitudes CSS. Un campo `length` puede definir unidades, preajustes y un valor predeterminado personalizado; palabras clave como `auto` son preajustes, no unidades. Preserve `calc()`, `var()` y los valores que no se puedan analizar de forma segura en lugar de sobrescribirlos silenciosamente.

Muestre una sugerencia de Token solo para una coincidencia exacta. Escriba un Token, un valor fijo o un valor separado solo tras una elección explícita del usuario. Pase la intención de edición, como `tailwindClassToken` y `detachToken`, a través de la transacción; no envíe solo el valor CSS final.

## Historial y persistencia

`SchemaElementEditor` proporciona deshacer, rehacer y restablecer locales de forma predeterminada. Para un historial de todo el host, pase `onMutation(mutation)` y deje que el host llame a `undo/redo`; establezca `showActions={false}` para ocultar los controles locales. No registre una nueva entrada de historial cuando `changed` sea false.

Para flujos simples, pase un `schema` y `element`. Para preservar una sesión entre cambios de selección o desmontajes del panel, deje que el host cree y almacene en caché `createElementEditorSession()`; no cree una nueva sesión en cada renderizado. Mantenga el esquema estable durante una sesión y cambie `schema.id` / `sessionKey` explícitamente cuando cambien los campos o las reglas de selección.

La persistencia pertenece al host. Para documentos HTML, serialice el documento canónico completo en lugar de guardar solo los valores del formulario, lo que perdería el árbol SVG/DOM. Incluya las operaciones de deshacer/rehacer devueltas por la carga asíncrona de fuentes en la transacción del host.

## Controles personalizados y fuentes

Registre `ElementEditorFieldHandler` para campos complejos. Los controles personalizados usan `renderField()` y llaman a `onInteractionEnd()` después de arrastrar/entrada continua para cerrar el grupo de historial.

En `HtmlElementQuickEditPanel`, `renderField` sustituye el control de una fila de estilo normal y `getFieldOptions` configura el texto de ejemplo, el estado de solo lectura de la opacidad en línea y el callback de cancelación. En `ElementEditorFieldControl`, `dropdown` activa un desplegable para campos de selección y `opacityInputReadOnly` hace que la entrada de opacidad en línea de un campo de color sea de solo lectura.

Las opciones de fuentes provienen de las bibliotecas de fuentes del host y de las fuentes del sistema. Use `prepareElementFont()` con el `resolveStylesheets` del host para cargar fuentes web. Aplique los estilos solo después de una carga exitosa; en caso de fallo, elimine las hojas de estilo recién añadidas y preserve el valor original. El host configura las URL de fuentes, los proxies y la persistencia; el SDK no incorpora dominios de negocio.

## Lista de verificación de integración

- Los alcances de selección HTML/SVG están aislados y la selección con puntero coincide con `select()` programático.
- Abrir el formulario, leer los valores predeterminados y cambiar elementos no escriben en el DOM.
- Las ediciones, las transacciones por lotes, deshacer/rehacer y restablecer restauran los valores y las vinculaciones de Token.
- Los atributos no relacionados se preservan y las escrituras de texto no pueden reemplazar elementos con hijos.
- Después de guardar y reabrir el documento completo, el árbol de nodos, los atributos y los estilos permanecen intactos.
