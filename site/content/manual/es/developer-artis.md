# Integrar el lienzo de Artis

Artis se ejecuta en el navegador y requiere un contenedor montado con dimensiones distintas de cero. Este ejemplo muestra el ciclo de vida mínimo: crear una instancia, cargar elementos y liberarla.

## Notas de integración

- Cree la instancia en el cliente; en una página con SSR, espere a que el contenedor esté montado.
- Asigne al contenedor dimensiones estables y distintas de cero antes de la construcción.
- Llame a `run()` una vez por instancia. Para reemplazar todo el documento, libere la instancia anterior y cree una nueva.
- Utilice Commands/Operations para escrituras reversibles. Persista los Schemas de negocio en lugar de los Player IDs de tiempo de ejecución.
- Llame a `dispose()` y elimine los listeners de eventos del host cuando el componente se desmonte o la ruta cambie.

Para la selección de modo y las entradas de ejecución, consulte la [API de Artis](../../api/artis/) y el [tema de integración de SceneArtis](../developer-scene/).

## Instalación y entorno del navegador

```bash
pnpm add @galacean/artis@alpha @galacean/effects-math@1.2.1
```

`@galacean/effects-math` es una dependencia peer; utilice la versión declarada por el paquete. Artis requiere DOM del navegador, Canvas y WebGL. En aplicaciones con SSR, cree la instancia después de que el contenedor del cliente se monte. Asigne al contenedor dimensiones estables y distintas de cero:

```css
.artis-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 1px;
  overflow: hidden;
}
```

## Integración mínima

Suscríbete a los eventos necesarios antes de `run()`. Llama a `run()` una vez por instancia; para reemplazar el documento completo, libera la instancia anterior y crea otra.

```ts
import { Artis, ArtisItemType } from '@galacean/artis'
import type { ItemSchema } from '@galacean/artis'

const items: ItemSchema[] = [{
  type: ArtisItemType.TEXT,
  id: 'title',
  name: 'Title',
  property: {
    position: [120, 80],
    width: 320,
    text: 'Hello Artis',
    fontSize: 48,
    fontFamily: 'sans-serif',
    lineHeight: 56,
    color: [0, 0, 0, 1],
  },
}]

export async function mountCanvas (container: HTMLElement): Promise<() => void> {
  const artis = new Artis(container, { enableHistory: true })
  const onReady = (): void => console.info('Artis ready')
  artis.on('artis.ready', onReady)
  try {
    await artis.run({ items })
  } catch (error) {
    artis.dispose()
    throw error
  }

  return () => {
    artis.off('artis.ready', onReady)
    artis.dispose()
  }
}
```

Libere la instancia si la inicialización falla, así como al desmontar.

## Opciones de construcción

Utilice `ArtisOptions` para el estado inicial de la instancia. Utilice el espacio de nombres correspondiente para los cambios en tiempo de ejecución.

| Campo | Valor predeterminado | Propósito |
| --- | --- | --- |
| `background` | Sin establecer | Fondo `color`, `image`, `chess-board` o `dot-board` |
| `enableHistory` | `true` | Registrar comandos reversibles |
| `maxHistoryLength` | `100` | Límite del historial; debe ser un entero de al menos 1 |
| `states` / `defaultState` | `[]` / `move` | States adicionales e ID del State inicial |
| `preferences` | Valores predeterminados integrados | Preferencias iniciales de página, elemento, regla, captura de pantalla, adaptación de tamaño y carga asíncrona |
| `gizmoConfigs` | `[]` | Sobrescrituras de Gizmo a nivel de producto, combinadas en el orden del arreglo |
| `perf` | `false` | Habilitar la recopilación de rendimiento durante la construcción; aún se requiere un monitor para recibir informes |
| `fallbackSize` | `[1024, 1024]` | Valor de respaldo para dimensiones de recursos faltantes o no válidas; ambos valores deben ser números finitos positivos |
| `fontLoadMaxAttempts` | `3` | Número máximo de intentos de carga de fuentes, incluido el primero; el mínimo es 1 |
| `editGotoPlaying` | `true` | Si el Renderer continúa la reproducción después de una actualización por edición |
| `assetImportProvider` | Sin establecer | Capacidad del host para carga de archivos y preprocesamiento de Effects |
| `contextRecovery` | Sin establecer | Callbacks de pérdida y recuperación del contexto WebGL; establecerlo habilita la recuperación |

`preferences` son preferencias del usuario final; `gizmoConfigs` son valores predeterminados de interacción del producto. No son intercambiables. Consulte [Configuración de Gizmo](../developer-gizmo-config/) y la [API de Artis](../../api/artis/).

## Escrituras, historial y persistencia

Dirija los cambios que deban entrar en el historial a través de `artis.command` o de métodos `artis.operations` respaldados por Commands, y espere los Commands asíncronos `completion`:

```ts
const create = artis.command.execute('item.create', { schemas: [schema] })
await create.completion

const update = artis.command.execute('item.updateProperty', {
  itemId: 'title',
  property: { position: [160, 80] },
})
await update.completion

if (artis.history.canUndo()) artis.history.undo()
```

`artis.command.executePlan()` agrupa de dos a cuatro comandos síncronos compatibles en una sola transacción reversible. El `commandId` de cada paso determina la finalización y la verificación de tipos para `args`. Utilice `AtomicCommandStep` para tipar un arreglo de pasos y `getAtomicPlanCommands()` para encontrar los comandos compatibles registrados en la instancia actual.

```ts
artis.command.executePlan([
  { commandId: 'transform.move', args: { itemIds: ['title'], deltaPosition: [24, 0] } },
  { commandId: 'item.setVisibility', args: { itemIds: ['label'], visible: true } },
])
```

Persista tanto `items`, obtenido de `artis.item.getItemSchemas(undefined, true)`, como `ruler`, obtenido de `artis.operations.rulerData`. Modificar directamente objetos de bajo nivel Elements, Items, Store o Player no entra en el historial y puede omitir la sincronización. `scene.datachange` puede dispararse con frecuencia durante el arrastre y las actualizaciones asíncronas de recursos; aplique debounce, throttle o persista por versión.

Los IDs de negocio pueden diferir de los IDs de tiempo de ejecución del Player. Persista solo IDs de negocio estables y únicos. Los espacios de nombres comunes incluyen `element`, `operations`, `item`, `command`, `history`, `selection`, `view`, `states`, `gizmos`, `preferences`, `keybinding` y `screenshot`. Consulte la [referencia de la API](../../api/artis/) para ver los símbolos y tipos completos.

## Eventos, errores y recuperación

Suscríbase a `artis.ready`, `scene.loaded` y los eventos de negocio antes de llamar a `run()`. Utilice `scene.datachange` para encolar la persistencia y `artis.error` / `artis.warning` para diagnósticos del host. Consulte [Eventos y estado](../developer-events/) para conocer las cargas útiles, los tiempos y el comportamiento de recuperación.

Cuando `contextRecovery` está configurado, Artis gestiona la pérdida y recuperación del contexto WebGL. Las escrituras pueden bloquearse durante la recuperación. `recreate()` devuelve una nueva instancia; los listeners de negocio no migran desde la instancia anterior, por lo que debe reemplazar la referencia y volver a enlazarlos. Espere a que finalicen los comandos y el trabajo asíncrono de recursos antes de la recreación.

## Recursos, capturas de pantalla y UMD

El host proporciona `assetImportProvider` para importaciones locales de imágenes, videos y Effects. Utilice `artis.screenshot.generateByItemIds()` para capturas de pantalla parciales. Las HTML Cards se rasterizan a su tamaño actual antes de combinarse con otros elementos.

### Capturas de tarjetas

Al exportar un cartel se suele conservar la rotación y el recorte del lienzo. Para señalar un botón web interesa el área visible de la tarjeta al hacer clic. Usa `artis.screenshot` en ambos casos.

```ts
const card = await artis.screenshot.captureCard(id, {
  cardCaptureMode: 'viewport',
  cardPixelRatio: 2,
});

const preview = await artis.screenshot.generateByItemIds(ids, {
  cardCaptureMode: 'viewport',
  onCardCaptureFailure: 'placeholder',
});
```

`captureCard` devuelve una URL de datos PNG sin aplicar las transformaciones de la escena. Con la política predeterminada `fail`, si una tarjeta no se puede capturar, el grupo devuelve `undefined` y los demás pueden seguir exportándose. `placeholder` coloca un símbolo de imagen ausente en la posición original. `cardCaptureStyle` solo se aplica durante la captura.

Las tarjetas HTML aisladas del SDK requieren scripts y módulos Blob. Con ESM, distribuye `dist/capture/` para que se cargue en la primera captura. En un servidor Node con vista previa HTTP propia, importa `captureAssets` de `@galacean/artis/capture`. Añade el contenido de `bridge` como script en línea al final de la respuesta inicial del iframe. Sirve `renderer` como módulo JavaScript en esa URL con `?__artis_capture=v1`. Aplica a ambos el control de acceso y la CSP de la vista previa. Las páginas aisladas de terceros deben integrar el script de captura.

Para implementaciones UMD, cargue primero el runtime de GE, luego los plugins en orden de dependencia y Artis al final. `editor-gizmo` depende de los plugins GUI, rich-text y multimedia. Consulte la [referencia UMD del paquete](https://github.com/galacean/artis/blob/HEAD/packages/artis/README.md#load-the-umd-build-from-a-cdn) para ver los nombres globales y un ejemplo completo de script. Aloje los recursos del CDN en sus propios servidores en producción.

### Anotaciones en un visor de Artis App

Usa la propiedad opcional `DocumentContext.annotation` al montar un visor de confianza. El usuario puede marcar la diapositiva actual desde el lienzo o desde un botón del visor. `request()` abre un borrador editable y la tarea se crea cuando el usuario lo envía.

```ts
const current = () => ({
  id: pages[index],
  label: title,
  role: 'slide',
  metadata: { page: index + 1, source: pages[index] },
});
const surface = context.annotation?.registerSurface({
  id: 'slides.page',
  hitTest: () => current(),
});
button.onclick = () => surface?.request({ target: current() });
return () => surface?.dispose();
```

Registra una superficie por tarjeta y mantén estables los ID dentro de cada versión. `hitTest([x, y], signal)` recibe coordenadas relativas al área visible, desde `[0, 0]` arriba a la izquierda hasta `[1, 1]` abajo a la derecha. Puede responder de forma asíncrona. Tras 350 ms se usa una marca normal del lienzo. El campo opcional `rect` expresa izquierda, arriba, ancho y alto en las mismas unidades. Incluye en `metadata` solo datos que el usuario quiera compartir.

El resultado puede declarar en `controls` controles de color, rango, selección e interruptor. En `applyControl(id, value, phase)`, gestiona `preview`, `preview-original` y `reset` para previsualizar, comparar y restaurar. Evita guardar la vista previa en la obra. El mensaje incluye el valor original y el propuesto de cada campo modificado.

## Lista de verificación de integración

- El contenedor está montado y tiene dimensiones distintas de cero antes de la construcción.
- Los IDs de elemento son únicos y estables; la persistencia de negocio no almacena Player IDs.
- Las escrituras pasan por Commands/Operations; el trabajo asíncrono se espera.
- Los eventos de datos de alta frecuencia se agrupan.
- Los listeners del host se eliminan y se llama a `dispose()` al desmontar.
- Las importaciones provienen de la raíz del paquete `@galacean/artis`.

## Lo que un producto solo con lienzo aún necesita

El ciclo de vida anterior no requiere ningún agente, daemon, credenciales de modelo ni servicio de colaboración de Studio. Agregue sus propias herramientas, persistencia, recursos y exportación según sea necesario.

Guarde `items` y `ruler` en su servicio y, al reabrir, páselos a una nueva instancia mediante `run({ items, ruler })` para restaurar los elementos de negocio y los datos de la regla. Un evento `scene.datachange` no demuestra que el backend haya guardado; gestione el throttling, las solicitudes fallidas y el orden de versiones, y muestre el estado de guardado.

Utilice URLs de recursos estables. Las capturas de pantalla no reemplazan los esquemas editables. Componga las capacidades de exportación por tipo de elemento sin introducir un modelo. Más adelante, siga la [integración de agentes](../developer-agent-integration/) para agregar un Bridge sin reconstruir el shell del producto.
