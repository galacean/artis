# Configurar la apariencia y la interacción de Gizmo

GizmoConfig configura el ancho de línea, el color, los pinceles, las máscaras, los incrementos de zoom y los controles mediante una API de configuración separada de `preferences`. Las definiciones, los valores predeterminados y los tipos integrados siguen las exportaciones 2D de `@galacean/effects-plugin-editor-gizmo` y la [API de Artis](../../api/artis/).

## Valores predeterminados en el momento de la construcción

Use `gizmoConfig(definition, partial)` para combinar una definición con una anulación:

```ts
import { Artis, gizmoConfig, maskConfig, viewportNavigationConfig } from '@galacean/artis'

const artis = new Artis(container, {
  gizmoConfigs: [
    gizmoConfig(maskConfig, { brushSize: 30 }),
    gizmoConfig(viewportNavigationConfig, { zoomStep: 0.05 }),
  ],
})
```

Las anulaciones reutilizan la semántica de fusión de `ConfigManager.set`: solo se reemplazan los campos presentes en el valor parcial; los demás campos conservan sus valores predeterminados. Varias anulaciones para un mismo token se fusionan en el orden del arreglo. Las anulaciones de construcción son una línea base predeterminada del producto, no un bloqueo.

`preferences` y `gizmoConfigs` son independientes: el primero almacena las preferencias del usuario final; el segundo define los valores predeterminados de interacción y visuales del producto. Al inicializar, los valores `enabled` y `linesVisible` de la regla se toman de `preferences.ruler`.

## Lectura y actualización en tiempo de ejecución

```ts
const configs = artis.gizmoManager.configs
const current = configs.get(maskConfig)
configs.set(maskConfig, { brushSize: current.brushSize + 4 })

const off = configs.onChange(maskConfig, change => {
  console.log(change.partial, change.previous, change.current)
})

configs.reset(maskConfig)
off()
```

| API | Comportamiento |
| --- | --- |
| `get(definition)` | Inicializa los valores predeterminados en la primera lectura y devuelve una copia congelada de solo lectura |
| `set(definition, partial)` | Fusiona superficialmente el parcial; no emite ningún evento cuando los valores no cambian |
| `reset(definition)` | Restaura los valores predeterminados de la definición |
| `onChange(definition, listener)` | Se suscribe a un token y devuelve una función para cancelar la suscripción |

No modifique el objeto devuelto por `get()` ni sus valores anidados. Las configuraciones integradas usan principalmente TypeScript para la comprobación de campos; la validación adicional en tiempo de ejecución se ejecuta solo cuando una definición declara `validate`.

## Familias de configuración integradas

Tokens integrados de uso habitual:

| Propósito | Configuración |
| --- | --- |
| Zoom con rueda y desplazamiento | `viewportNavigationConfig` |
| Visualización de la regla, interacción y ajuste de guías | `rulerConfig` |
| Límites del viewport, máscara exterior y área segura | `viewportOverlayConfig` |
| Preselección, selección de región y vista previa de video | `selectionPreviewConfig` |
| Guías de ajuste para mover/redimensionar | `selectionSnapConfig` |
| Wireframe de transformación, controles, etiquetas e íconos de elementos | `resizeSelectionConfig` |
| Cuadrículas de recorte y expansión de imágenes | `imageCutConfig`, `imageExpandConfig` |
| Máscara de pincel | `maskConfig` |
| Cuadro de edición de texto de Sprite preciso | `spriteTextEditConfig` |
| Íconos de retroalimentación de video/generador | `iconConfig` |
| Wireframe de creación de elementos | `itemCreateConfig` |
| Shader de carga | `loadingConfig` |
| Edición de elementos secundarios de Effects | `effectsEditModeConfig` |

Use los tipos de configuración de la [API de Artis](../../api/artis/) para conocer los campos, los valores predeterminados y los tipos exactos, en lugar de mantener una segunda tabla completa de campos en el manual.

## Diferencia de SceneArtis

Después de la construcción, SceneArtis fuerza `viewportOverlayConfig.outerMaskEnabled` a `false`. Una anulación de este campo en el momento de la construcción no persiste. Si el producto requiere una máscara exterior, configúrela a través del ConfigManager en tiempo de ejecución después de crear la instancia.

## Configuraciones personalizadas

Los Gizmos personalizados pueden definir un token con prefijo de negocio mediante `defineConfig` y agregarlo a `ArtisOptions.gizmoConfigs`. Las definiciones diferentes con el mismo ID entran en conflicto. Los colores de los Gizmos integrados usan el formato `0xRRGGBBAA` (por ejemplo, azul opaco `0x3B82F6FF`). Los dos últimos dígitos representan el alfa: `00` es totalmente transparente y `FF` es opaco. Para los rellenos semitransparentes, especifique el alfa en el valor del color; ya no se usan campos de configuración de alfa separados. Valide los anchos de línea, las distancias de impacto y los tamaños de los controles con diferentes DPR y niveles de zoom.

Consulte [Extensiones](../developer-extensions/) para obtener orientación sobre el ciclo de vida de Gizmo y State personalizados.
