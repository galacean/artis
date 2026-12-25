import {
  Artis,
  SceneArtis,
  ArtisItemType,
  GeneratorType,
  FrameLayoutMode,
  globalAutoLayout,
  formatRichTextSelection,
  RichTextDocument,
  RichTextEditMode,
  spec,
  OfficialStateId,
} from '../../../../src';
import type { ItemSchema } from '../../../../src';
import { IOPlugin } from '../../../../src/core/plugin';
import { getTextureUrlById } from '../../../../src/core/scene-io/protocol';
import { RichTextComponent, SpriteComponent } from '../../../../src/shared';

const underlineStyle: spec.RichTextUnderlineStyle = {
  style: 'wavy',
  thickness: { value: 8, unit: 'percent' },
  offset: { value: 1, unit: 'px' },
  color: [255, 0, 0, 0.8],
  skipInk: true,
};

type CaseResult = {
  name: string;
  status: 'passed' | 'failed';
  detail?: string;
}

type BrowserE2EResult = {
  completed: boolean;
  passed: boolean;
  cases: CaseResult[];
}

/** Write the component `content.options`'s persistent metadata to `__artisItem`. */
interface ArtisItemMetadata {
  version?: number;
  schema?: string;
}

declare global {
  interface Window {
    __ARTIS_E2E_RESULT__?: BrowserE2EResult;
  }
}

const expectedTypes = Object.values(ArtisItemType).sort();
const pixelTexture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zt9sAAAAASUVORK5CYII=';
const results: CaseResult[] = [];
const summary = document.querySelector<HTMLOutputElement>('#summary');
const resultList = document.querySelector<HTMLOListElement>('#results');

function assert (condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function host (id: string): HTMLElement {
  const element = document.getElementById(id);

  assert(element, `Missing #${id}.`);

  return element;
}

function render (): void {
  if (resultList) {
    resultList.replaceChildren(...results.map(result => {
      const item = document.createElement('li');

      item.dataset.status = result.status;
      item.textContent = `${result.status === 'passed' ? 'PASS' : 'FAIL'} · ${result.name}${result.detail ? ` · ${result.detail}` : ''}`;

      return item;
    }));
  }
  if (summary) {
    summary.value = `${results.filter(result => result.status === 'passed').length}/${results.length} passed`;
  }
}

async function runCase (name: string, test: () => void | Promise<void>): Promise<void> {
  try {
    await test();
    results.push({ name, status: 'passed' });
  } catch (error) {
    results.push({
      name,
      status: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    });
    render();
    throw error;
  }
  render();
}

function schemas (): ItemSchema[] {
  return [
    {
      type: ArtisItemType.SHAPE, id: 'shape',
      property: { position: [80, 280], width: 100, height: 70, shape: { type: 'star', pointCount: 5, innerRadiusRatio: 0.5 } },
    },
    {
      type: ArtisItemType.PEN, id: 'pen',
      property: { position: [230, 280], width: 100, height: 60, path: {
        points: [{ x: -50, y: -30 }, { x: 50, y: -30 }, { x: 0, y: 30 }],
        easingIns: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }],
        easingOuts: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }],
        shapes: [{ close: true, indexes: [0, 1, 2].map(point => ({ point, easingIn: point, easingOut: point })) }],
      } },
    },
    {
      type: ArtisItemType.SPRITE,
      id: 'sprite',
      name: 'Nested sprite',
      property: { image: pixelTexture, position: [70, 60], width: 80, height: 60, sizeMode: 'fixed' },
    },
    {
      type: ArtisItemType.TEXT,
      id: 'text',
      property: {
        position: [180, 60], width: 120, height: 40, text: 'E2E', fontSize: 28,
        fontFamily: 'sans-serif', lineHeight: 32, color: [0, 0, 0, 1],
      },
    },
    {
      type: ArtisItemType.RICH_TEXT,
      id: 'richtext',
      property: { position: [445, 229], width: 200, text: '<b>Rich</b> text' },
    },
    {
      type: ArtisItemType.VIDEO,
      id: 'video',
      property: { video: '', position: [310, 60], width: 80, height: 60, sizeMode: 'fixed', muted: true },
    },
    {
      type: ArtisItemType.GROUP,
      id: 'group',
      property: { position: [70, 170], children: [] },
    },
    {
      type: ArtisItemType.GENERATOR,
      id: 'generator',
      property: { generatorType: GeneratorType.IMAGE, position: [180, 170], width: 80, height: 60 },
    },
    {
      type: ArtisItemType.EFFECTS,
      id: 'effects',
      property: { effects: '', position: [290, 170], width: 80, height: 60, autoFit: false },
    },
    {
      type: ArtisItemType.FRAME,
      id: 'frame',
      name: 'Nested outer frame',
      property: {
        position: [430, 105], width: 120, height: 150,
        layoutMode: FrameLayoutMode.FREE, children: [],
      },
    },
    {
      type: ArtisItemType.CARD,
      id: 'card',
      property: { cardType: 'e2e-card', position: [570, 105], width: 100, height: 80, autoHeight: false },
    },
  ];
}

function metadataSchemas (scene: spec.JSONScene): ItemSchema[] {
  return scene.items.flatMap(item => {
    const metadata = (item.content as { options?: { __artisItem?: ArtisItemMetadata } }).options?.__artisItem;

    if (metadata?.version !== 1 || typeof metadata.schema !== 'string') {
      return [];
    }

    return [JSON.parse(metadata.schema) as ItemSchema];
  });
}

function assertAllTypes (items: ItemSchema[], label: string): void {
  const actual = items.map(item => item.type).sort();
  const received = items.map(item => `${item.id}:${item.type}`).join(', ');

  assert(actual.length === expectedTypes.length, `${label}: expected ${expectedTypes.length} items, received ${actual.length} (${received}).`);
  assert(JSON.stringify(actual) === JSON.stringify(expectedTypes), `${label}: item type matrix differs.`);
}

async function waitFor (predicate: () => boolean, message: string, timeout = 8000): Promise<void> {
  const deadline = performance.now() + timeout;

  while (!predicate()) {
    if (performance.now() >= deadline) {
      throw new Error(message);
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

function assertWebGLSurface (container: HTMLElement): void {
  const canvas = container.querySelector('canvas');

  assert(canvas, 'Player did not create a canvas.');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');

  assert(gl, 'Player canvas has no WebGL context.');
  assert(!gl.isContextLost(), 'WebGL context is lost.');
  assert(gl.drawingBufferWidth > 1 && gl.drawingBufferHeight > 1, 'WebGL drawing buffer has no stable size.');
  assert(typeof gl.getParameter(gl.VERSION) === 'string', 'WebGL context has no version string.');
}

async function assertRenderedPng (dataUrl: string): Promise<void> {
  assert(dataUrl.startsWith('data:image/png;base64,'), 'Screenshot did not return a PNG data URL.');
  const image = new Image();

  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement('canvas');

  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');

  assert(context, 'Screenshot verification could not create a 2D context.');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let opaquePixels = 0;

  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] !== 0) {
      opaquePixels++;
    }
  }
  assert(opaquePixels > 0, 'Screenshot PNG contains no rendered pixels.');
}

async function main (): Promise<void> {
  let artis: Artis | undefined;
  let sceneArtis: SceneArtis | undefined;
  let roundtripArtis: SceneArtis | undefined;

  try {
    const artisHost = host('artis-host');

    await waitFor(
      () => artisHost.clientWidth > 1 && artisHost.clientHeight > 1,
      'E2E canvas host did not receive a stable layout.',
    );
    const extensionInstances = new Set<Artis['assets']>();

    artis = new Artis(artisHost, {
      background: { type: 'color', color: '#ffffff' },
      setupExtensions: ({ assets, item }) => {
        assert(!extensionInstances.has(assets) && !item.getItemSchemas().length, 'Extensions must run once before scene loading.');
        extensionInstances.add(assets);
      },
    });
    artis.operations.registerCardTypes([{ type: 'e2e-card', label: 'E2E Card', iconUrl: '' }]);

    await runCase('Artis creates all Item types in a real Player', async () => {
      await artis!.run({ items: schemas() });
      assertAllTypes(artis!.operations.getItemSchemas(), 'Artis Store');
      artis!.player.gotoAndStop(0);
      assertWebGLSurface(artisHost);
    });

    await runCase('ScreenshotService captures rendered Sprite pixels', async () => {
      const screenshot = await artis!.screenshot.generateByItemIds('sprite', { size: [128, 128] });

      assert(screenshot, 'ScreenshotService did not return an image.');
      await assertRenderedPng(screenshot);
      const [single, missing, combined] = await artis!.screenshot.generateBatchByItemGroups(
        [['sprite'], ['missing'], ['sprite', 'text']], { size: [128, 128], fit: 'contain' },
      );

      assert(single.ok && combined.ok, 'A missing item interrupted batch capture.');
      assert(!missing.ok && missing.reason === 'missing-item', 'Missing group was not reported.');
      await assertRenderedPng(single.dataUrl);
      await assertRenderedPng(combined.dataUrl);
    });

    await runCase('Rich text updates native rendering and round-trips through history', async () => {
      const read = () => artis!.element.get('richtext');
      const initial = read();
      const markup = '<b>New</b> <u=false><color=#1575d4>rich text</color></u>';
      const color: spec.vec4 = [229, 57, 53, 1];
      const io = artis!.plugins.getActivePlugin(IOPlugin.pluginId);

      assert(initial?.type === ArtisItemType.RICH_TEXT && initial.property.width === 200 && initial.property.height > 0, 'Missing initial rich text layout.');
      assert(io instanceof IOPlugin, 'IOPlugin is not active.');
      await artis!.command.execute('item.updateProperty', {
        itemId: 'richtext', property: { text: markup, width: 125, color, underline: true, underlineStyle },
      }).completion;
      const updated = read();

      assert(updated?.type === ArtisItemType.RICH_TEXT && updated.property.text === markup && updated.property.width === 125, 'Rich text content or width was lost.');
      const native = io.serializeItem('richtext');
      const component = native?.components.find(value => value.dataType === spec.DataType.RichTextComponent) as spec.RichTextComponentData | undefined;
      const runtime = artis!.item.findPlayerItemById('richtext')?.getComponent(RichTextComponent);

      assert(native?.item.type === spec.ItemType.richtext && component?.options.text === markup, 'Missing native rich text component.');
      assert(component.options.textColor?.every((channel, index) => channel === color[index]), 'Native rich text did not retain RGB channel values.');
      assert(component.options.underline && component.options.underlineStyle?.color?.[0] === 255, 'Native component lost underline options.');
      assert(runtime && runtime.processedTextOptions.some(run => run.text === 'New' && run.underlineStyle?.style === 'wavy'), 'Rich text did not render the global underline.');
      assert(runtime.processedTextOptions.some(run => run.text === 'rich text' && !run.underlineStyle), 'Local underline opt-out was lost.');
      const pixels = runtime.context?.getImageData(0, 0, runtime.canvas.width, runtime.canvas.height).data;

      assert(pixels?.some((red, index) => index % 4 === 0 && red === color[0]
        && pixels[index + 1] === color[1] && pixels[index + 2] === color[2] && pixels[index + 3] === 255), 'Rich text did not draw the requested default color.');
      artis!.history.undo();
      const reverted = read();

      assert(reverted?.type === ArtisItemType.RICH_TEXT && reverted.property.text === '<b>Rich</b> text' && reverted.property.width === 200, 'Undo lost rich text data.');
      assert(reverted.property.underline === undefined && reverted.property.underlineStyle === undefined
        && runtime.processedTextOptions.every(run => !run.underlineStyle), 'Undo did not restore the default underline.');
      artis!.history.redo();
      assert(runtime.processedTextOptions.some(run => run.underlineStyle?.style === 'wavy'), 'Redo did not redraw the underline.');
      const screenshot = await artis!.screenshot.generateByItemIds('richtext', { size: [190, 120] });

      assert(screenshot, 'Rich text screenshot was not produced.');
      await assertRenderedPng(screenshot);
    });

    await runCase('Invalid property commands leave element placement and history intact', () => {
      const editor = artis!;
      const updates = [
        {
          itemId: 'richtext',
          execute: () => editor.command.execute('item.updateProperty', {
            itemId: 'richtext', property: { position: [220, 160], fontSize: 0 },
          }),
        },
        {
          itemId: 'sprite',
          execute: () => editor.command.execute('item.updateProperty', {
            itemId: 'sprite', property: { position: [220, 160], frameAnimation: { row: 0, col: 2, animate: true } },
          }),
        },
        {
          itemId: 'richtext',
          execute: () => editor.command.execute('item.transform', {
            itemId: 'richtext', newTransform: { position: [220, 160], width: 0 },
          }),
        },
      ];

      for (const { itemId, execute } of updates) {
        const before = editor.element.get(itemId);
        const historyIndex = editor.history.getCurrentIndex();
        let failure: unknown;

        try {
          execute();
        } catch (error) {
          failure = error;
        }

        assert(failure instanceof RangeError, 'Invalid property patch did not fail validation.');
        assert(JSON.stringify(editor.element.get(itemId)) === JSON.stringify(before), 'Invalid property patch committed a partial update.');
        assert(editor.history.getCurrentIndex() === historyIndex, 'Invalid property patch reached history.');
      }
    });

    await runCase('Rich text font failure reports a recoverable resource error', async () => {
      const editor = artis!;
      const previous = editor.element.get('richtext');
      const loadFontFamily = editor.item.loadFontFamily;
      const failure = new Error('Rich text font unavailable.');
      const fontFamily = 'E2E custom font';
      const fontUrl = 'missing-font.woff2';
      let failureEvent: { itemId: string; fontFamily: string; fontUrl: string } | undefined;
      const off = editor.on('font.loadfailed', info => { failureEvent = info; });

      try {
        editor.item.loadFontFamily = () => Promise.reject(failure);
        const command = editor.command.execute('item.setFontFamily', { itemId: 'richtext', fontFamily, fontUrl });
        const outcome = await command.completion.then(() => undefined, (error: unknown) => error);

        assert(outcome === failure && command.failure?.itemId === 'richtext', 'Rich text font failure was missing from command diagnostics.');
        assert(failureEvent?.itemId === 'richtext' && failureEvent.fontFamily === fontFamily && failureEvent.fontUrl === fontUrl,
          'Rich text font failure did not publish the recovery event.');
      } finally {
        editor.item.loadFontFamily = loadFontFamily;
        off();
        await editor.history.undo()?.completion;
      }
      assert(JSON.stringify(editor.element.get('richtext')) === JSON.stringify(previous), 'Font failure could not be undone.');
    });

    await runCase('Native rich text editing preserves markup and history', () => {
      const editor = artis!;
      const sceneItem = editor.element.get('richtext');

      assert(sceneItem?.type === ArtisItemType.RICH_TEXT, 'Missing rich text for native editing.');
      const before = sceneItem.property.text;

      editor.command.execute('state.textEdit', { itemId: 'richtext', selectAll: true });
      const gizmo = editor.gizmoManager.get('rich-text');

      assert(gizmo, 'GE did not activate the native rich text gizmo.');
      const area = gizmo.textAreaElement;

      area.dispatchEvent(new InputEvent('beforeinput', {
        data: 'Native edit',
        inputType: 'insertText',
        cancelable: true,
        bubbles: true,
      }));
      const { selectionStart, selectionEnd, value } = area;

      area.value = value.slice(0, selectionStart) + 'Native edit' + value.slice(selectionEnd);
      area.setSelectionRange(selectionStart + 'Native edit'.length, selectionStart + 'Native edit'.length);
      area.dispatchEvent(new InputEvent('input', { data: 'Native edit', inputType: 'insertText', bubbles: true }));
      assert(sceneItem.property.text.includes('Native edit'), 'Native rich text input did not reach the Store.');
      editor.states.activate(OfficialStateId.MOVE);
      editor.history.undo();
      assert(sceneItem.property.text === before, 'Undo did not restore the markup from before the editing session.');
    });

    await runCase('Rich text toolbar formatting shares native undo and redo', async () => {
      const editor = artis!;
      const id = 'richtext-format-history';

      await editor.command.execute('item.create', { schemas: {
        id, type: ArtisItemType.RICH_TEXT,
        property: { text: 'Alpha Beta', position: [160, 120], underline: true, underlineStyle },
      } }).completion;
      const item = editor.item.getArtisItem(id);

      assert(item?.type === ArtisItemType.RICH_TEXT, 'Missing rich text model.');
      editor.command.execute('state.textEdit', { itemId: id, selectAll: true });
      const mode = editor.editor2D.getActiveEditMode();

      assert(mode instanceof RichTextEditMode, 'Missing native rich text session.');
      const area = mode.session.textAreaElement;
      const component = editor.item.findPlayerItemById(id)!.getComponent(RichTextComponent);

      area.setSelectionRange(0, 5);
      for (const property of [
        { fontSize: 32 }, { fontWeight: spec.TextWeight.bold }, { fontStyle: spec.FontStyle.italic },
        { color: [30, 90, 180, 1] as spec.vec4 }, { underline: false },
        { underlineStyle: { style: 'dotted' as const } },
        { underlineStyle: { thickness: { value: 0, unit: 'px' as const } } },
        { underlineStyle: { thickness: undefined } },
        { underlineStyle: { offset: { value: 3, unit: 'px' as const } } },
        { underlineStyle: { offset: undefined } },
        { underlineStyle: { color: undefined } }, { underlineStyle: { skipInk: false } },
      ]) {
        const before = item.property.text;

        assert(formatRichTextSelection(mode, item.property, property), 'Toolbar formatting was rejected.');
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const after = item.property.text;
        const document = new RichTextDocument(after);

        assert(after !== before && document.text === 'Alpha Beta', 'Formatting changed text or did not reach the Store.');
        assert(document.getFormat(5, 10, 'color') === undefined && document.getFormat(5, 10, 'u') === undefined,
          'Formatting escaped the selected range.');
        component.ensureLayout();
        if ('fontWeight' in property) {
          assert(component.processedTextOptions[0].fontWeight === property.fontWeight, 'Requested weight did not reach the renderer.');
        }
        if ('fontStyle' in property) {
          assert(component.processedTextOptions[0].fontStyle === property.fontStyle, 'Requested style did not reach the renderer.');
        }
        if ('underlineStyle' in property && property.underlineStyle && 'thickness' in property.underlineStyle && property.underlineStyle.thickness === undefined) {
          assert(component.processedTextOptions[0].underlineStyle?.thickness === undefined, 'Automatic underline thickness did not reach the renderer.');
        }
        if ('underlineStyle' in property && property.underlineStyle && 'offset' in property.underlineStyle && property.underlineStyle.offset === undefined) {
          assert(component.processedTextOptions[0].underlineStyle?.offset === undefined, 'Automatic underline offset did not reach the renderer.');
        }
        area.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
        assert(item.property.text === before, 'Native undo lost the toolbar edit.');
        area.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
        assert(item.property.text === after, 'Native redo lost the toolbar edit.');
        area.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
      }
      assert(!formatRichTextSelection(mode, item.property, { fontWeight: spec.TextWeight.lighter }), 'Unsupported local weight was accepted.');
      assert(!formatRichTextSelection(mode, item.property, { fontStyle: spec.FontStyle.oblique }), 'Unsupported local style was accepted.');
      assert(item.property.text === 'Alpha Beta', 'Unsupported styles changed the document.');
      editor.states.activate(OfficialStateId.MOVE);
      editor.command.execute('item.delete', { itemIds: [id] });
    });

    await runCase('Artis recreate preserves current edits and card registration', async () => {
      await artis!.command.execute('item.updateProperty', {
        itemId: 'text', property: { text: 'edited before recreate' },
      }).completion;
      const previous = artis!;

      artis = await artis!.recreate();
      assert(previous.disposed, 'Old Artis instance was not disposed.');
      assert(extensionInstances.size === 2 && extensionInstances.has(artis.assets), 'Recreate lost the extension initializer.');
      const text = artis.operations.getItemSchemas(['text'])[0];

      assert(text?.type === ArtisItemType.TEXT && text.property.text === 'edited before recreate', 'Recreate lost current text.');
      assert(artis.htmlCard.registry.has('e2e-card'), 'Recreate lost card type registration.');
      assertAllTypes(artis.operations.getItemSchemas(), 'Recreated Artis');
      assertWebGLSurface(artisHost);
    });

    let exportedScene: spec.JSONScene;

    await runCase('Store exports versioned JSONScene metadata without loss', () => {
      const io = artis!.plugins.getActivePlugin(IOPlugin.pluginId);

      assert(io instanceof IOPlugin, 'IOPlugin is not active.');
      exportedScene = io.exportScene();
      assertAllTypes(metadataSchemas(exportedScene), 'Exported metadata');
    });

    await runCase('Six scattered layers auto-layout independently of viewport zoom', async () => {
      const positions: [number, number][] = [[-180, 70], [640, -120], [320, 460], [40, 350], [780, 260], [450, 90]];

      for (const zoom of [0.5, 1, 2]) {
        artis!.dispose();
        artis = new Artis(artisHost);
        await artis.run({ items: positions.map((_, index) => ({
          id: `layout-${index}`, type: ArtisItemType.SPRITE,
          property: { image: pixelTexture, position: [100, 100], width: 100, height: 100, sizeMode: 'fixed' },
        })) });
        artis.view.zoom = zoom;
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        assert(artis.interaction.viewportParam.scale === zoom, 'Viewport zoom did not settle.');
        const assertPosition = (id: string, expected: number[]): void => {
          const actual = artis!.interaction.getPixelBoxByViewBox(artis!.item.getViewBox(id)).getCenter();
          const model = artis!.item.getArtisItem(id)!.property.position;

          assert(Math.abs(actual.x - expected[0]) < 0.1 && Math.abs(actual.y - expected[1]) < 0.1,

            `zoom=${zoom}, ${id}: expected ${expected}, rendered ${actual.toArray()}`);
          assert(Math.abs(model[0] - expected[0]) < 0.1 && Math.abs(model[1] - expected[1]) < 0.1,

            `zoom=${zoom}, ${id}: expected ${expected}, stored ${model}`);
        };

        for (const [index, position] of positions.entries()) {
          const id = `layout-${index}`;

          artis.command.execute('item.transform', { itemId: id, newTransform: { position } });
          assertPosition(id, position);
        }
        const elements = artis.store.items.map(item => ({ id: item.id, box: artis!.item.getPixelBox(item.id) }));
        const planned = globalAutoLayout(elements, { gap: 20 });
        const center = planned.boundingBox.getCenter();
        const viewport = artis.interaction.viewportParam;
        const anchor = [viewport.width / 2 - center.x, viewport.height / 2 - center.y];
        const assertLayout = (): void => {
          for (const result of planned.items) {
            assertPosition(result.id, [result.position[0] + anchor[0], result.position[1] + anchor[1]]);
          }
        };

        artis.command.execute('page.autoLayout', { param: { gap: 20, focus: true } });
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        assertLayout();
        artis.history.undo();
        positions.forEach((position, index) => assertPosition(`layout-${index}`, position));
        artis.history.redo();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        assertLayout();
        artis.command.execute('page.autoLayout', { param: { gap: 20, focus: false } });
        assertLayout();
      }
    });

    artis.dispose();
    artis = undefined;

    const sceneHost = host('scene-host');

    sceneArtis = new SceneArtis(sceneHost, { background: { type: 'color', color: '#ffffff' } });
    sceneArtis.setSizeAdaptEnabled(false);
    await runCase('SceneArtis reloads JSONScene and switches a view scene', async () => {
      await sceneArtis!.run({
        sources: [{ url: exportedScene!, views: [{ viewSize: [480, 270] }] }],
      });
      assert(sceneArtis!.store.scenes.length === 2, 'Origin and view scenes were not created.');
      assertAllTypes(sceneArtis!.operations.getItemSchemas(), 'SceneArtis origin');
      const target = sceneArtis!.store.scenes[1];

      void sceneArtis!.switchScene(target.id);
      await waitFor(
        () => sceneArtis!.activeSceneId === target.id && sceneArtis!.operations.getItemSchemas().length === expectedTypes.length,
        'Scene switch did not finish.',
      );
      assertAllTypes(sceneArtis!.operations.getItemSchemas(), 'SceneArtis view');
      sceneArtis!.player.gotoAndStop(0);
      assertWebGLSurface(sceneHost);
    });

    await runCase('Cross-Frame move keeps Store hierarchy consistent', () => {
      const activeItems = sceneArtis!.operations.getItemSchemas();
      const sprite = activeItems.find(item => item.type === ArtisItemType.SPRITE);
      const frame = activeItems.find(item => item.type === ArtisItemType.FRAME);

      assert(sprite?.id && frame?.id, 'Active SceneArtis view has no identified Sprite or Frame.');
      assert(sprite.parentId === undefined, 'Top-level Sprite unexpectedly has a business parent.');

      sceneArtis!.command.execute('frame.moveIn', {
        itemIds: [sprite.id],
        frameId: frame.id,
      });
      const nestedSprite = sceneArtis!.operations.getItemSchemas([sprite.id])[0];
      const populatedFrame = sceneArtis!.operations.getItemSchemas([frame.id])[0];
      const runtimeItems = sceneArtis!.player.getCompositions()[0]?.items ?? [];
      const runtimeSprite = runtimeItems.find(item => item.getInstanceId() === sprite.id);
      const runtimeFrame = runtimeItems.find(item => item.getInstanceId() === frame.id);
      const runtimeFrameChildren = runtimeFrame?.children?.map(item => item.getInstanceId()) ?? [];

      assert(
        nestedSprite?.parentId === frame.id,
        `Sprite ${sprite.id} did not enter Frame ${frame.id}: storeParent=${nestedSprite?.parentId ?? 'root'}, `
          + `runtimeParent=${runtimeSprite?.parent?.getInstanceId?.() ?? runtimeSprite?.parentId ?? 'root'}, `
          + `frameType=${runtimeFrame?.type ?? 'missing'}, frameChildren=${runtimeFrameChildren.join(',')}.`,
      );
      assert(
        (populatedFrame?.property as { children?: string[] } | undefined)?.children?.includes(sprite.id),
        'Target Frame did not record the Sprite child.',
      );

      sceneArtis!.command.execute('frame.moveOut', { itemIds: [sprite.id] });
      const restoredSprite = sceneArtis!.operations.getItemSchemas([sprite.id])[0];
      const restoredFrame = sceneArtis!.operations.getItemSchemas([frame.id])[0];

      assert(
        restoredSprite?.parentId === undefined,
        `Sprite did not return to the scene root: storeParent=${restoredSprite?.parentId ?? 'root'}, `
          + `runtimeParent=${runtimeSprite?.parent?.getInstanceId?.() ?? runtimeSprite?.parentId ?? 'root'}, `
          + `frameChildren=${runtimeFrame?.children?.map(item => item.getInstanceId()).join(',') ?? ''}.`,
      );
      assert(
        !(restoredFrame?.property as { children?: string[] } | undefined)?.children?.includes(sprite.id),
        'Frame retained the Sprite after move-out.',
      );
    });

    await runCase('Timeline seek preserves paused and playing media state', () => {
      sceneArtis!.stop(0);
      assert(!sceneArtis!.renderer.playing, 'SceneArtis renderer did not enter the paused state.');
      sceneArtis!.operations.setPlayProgress(25);
      assert(!sceneArtis!.renderer.playing, 'Paused media state changed during timeline seek.');

      sceneArtis!.play(0);
      assert(sceneArtis!.renderer.playing, 'SceneArtis renderer did not enter the playing state.');
      sceneArtis!.operations.setPlayProgress(50);
      assert(sceneArtis!.renderer.playing, 'Playing media state changed during timeline seek.');
      sceneArtis!.stop(0);
    });

    await runCase('Batch edits, history and direct Schema writes persist in JSONScene', async () => {
      const editor = sceneArtis!;
      const created = editor.command.execute('item.create', {
        schemas: [0, 1].map((x): ItemSchema => ({
          type: ArtisItemType.SPRITE, property: { image: pixelTexture, position: [50 + x * 20, 50], width: 20, height: 20 },
        })),
      });

      await created.completion;
      const ids = created.createdIds;
      const sprites = ids.map(id => ({ id, type: ArtisItemType.SPRITE as const, property: { image: pixelTexture } }));

      const urls = (scene: spec.JSONScene) => ids.map(id => getTextureUrlById(scene, id));
      const initial = urls(editor.exportScene()!);

      assert(initial.length === 2 && initial.every(url => url === pixelTexture), 'Batch test sprites missing from JSONScene');
      const canvas = document.createElement('canvas');

      canvas.width = canvas.height = 3;
      const replacement = canvas.toDataURL();
      const positions = () => JSON.stringify(editor.item.getItemSchemas().map(item => item.property.position));
      const before = positions();

      editor.command.execute('selection.set', { newSelectedIds: [ids[0]] });
      editor.command.execute('viewport.move', { deltaX: 1, deltaY: 1 });
      assert(positions() === before, 'Session changes moved items');
      editor.command.beginBatch();
      for (const itemId of ids) {
        editor.command.execute('sprite.setSource', { itemId, newImageUrl: replacement });
      }
      editor.command.endBatch();
      await editor.command.waitForIdle();
      assert(urls(editor.exportScene()!).every(url => url === replacement), 'Batch completion left stale URLs');
      assert(positions() === before, 'Replacing images changed item positions');
      editor.history.undo();
      await editor.command.waitForPendingWrites();
      assert(urls(editor.exportScene()!).every((url, i) => url === initial[i]), 'Undo finished before JSON sync');
      editor.history.redo();
      assert(urls((await editor.exportSceneAsync())!).every(url => url === replacement), 'Redo left stale URLs');
      const changes = new Set<string>();
      const off = editor.on('item.propertychange', ({ id, propertyKeys }) => {
        if (propertyKeys.includes('image')) { changes.add(id); }
      });

      await editor.command.execute('item.updatePropertyBySchema', { schema: sprites }).completion;
      await editor.command.waitForIdle();
      off();
      assert(ids.every(id => changes.has(id)), 'Schema batch dropped an image change');
      const direct = { ...sprites[0], property: { image: replacement } };

      await editor.item.changeItemPropertyBySchema(direct);
      assert(urls((await editor.exportSceneAsync())!)[0] === replacement, 'Direct Schema write was lost');
      editor.command.execute('item.delete', { itemIds: ids });
    });

    await runCase('Scene media replacement and recreation preserve current resource graph', async () => {
      const sprite = sceneArtis!.operations.getItemSchemas().find(item => item.type === ArtisItemType.SPRITE);

      assert(sprite?.id, 'Missing sprite for resource replacement.');
      const canvas = document.createElement('canvas');

      canvas.width = canvas.height = 2;
      const context = canvas.getContext('2d')!;

      context.fillStyle = '#00aa44';
      context.fillRect(0, 0, 2, 2);
      const replacement = canvas.toDataURL('image/png');

      const editor = sceneArtis!;
      const definitionId = editor.item.findPlayerItemById(sprite.id)!.definition.id;
      const readSource = () => getTextureUrlById(editor.exportScene()!, definitionId);

      editor.command.execute('item.replaceSource', { itemId: sprite.id, newUrl: replacement });
      await editor.command.waitForIdle();
      assert(readSource() === replacement, 'Async replacement was missing from JSONScene after waitForIdle.');
      context.fillStyle = '#2233ff';
      context.fillRect(0, 0, 2, 2);
      const nextImage = canvas.toDataURL('image/png');

      editor.command.execute('item.updateProperty', { itemId: sprite.id, property: { image: nextImage } });
      assert(getTextureUrlById((await editor.exportSceneAsync())!, definitionId) === nextImage, 'Export did not wait for the image.');
      editor.history.undo();
      await editor.waitForPendingWrites();
      assert(readSource() === replacement, 'Async undo left the wrong resource in JSONScene.');
      editor.history.redo();
      await editor.waitForPendingWrites();
      assert(readSource() === nextImage, 'Async redo left the wrong resource in JSONScene.');
      editor.history.undo();
      const activeId = sceneArtis!.activeSceneId;
      const count = sceneArtis!.store.sceneCount;

      sceneArtis!.stop(1.25);
      sceneArtis = await sceneArtis!.recreate();
      assert(sceneArtis.activeSceneId === activeId, 'Recreate changed the active scene.');
      assert(sceneArtis.store.sceneCount === count, 'Recreate lost inactive scenes.');
      assert(Math.abs(sceneArtis.store.time - 1.25) < 0.01, 'Recreate reset the time cursor.');
      const restored = sceneArtis.operations.getItemSchemas().find(item => item.type === ArtisItemType.SPRITE);

      assert(restored?.type === ArtisItemType.SPRITE && restored.property.image === replacement, 'Recreate lost the replacement URL.');
      const json = sceneArtis.exportScene()!;
      const metadataItem = json.items.find(item => metadataSchemas({ ...json, items: [item] }).some(schema => schema.type === ArtisItemType.SPRITE))!;

      assert(String(json.version) === '3.9', 'The exported scene is not using JSON 3.9.');
      assert(getTextureUrlById(json, metadataItem.id) === replacement, 'Exported Sprite still points to the old resource.');
      assertWebGLSurface(sceneHost);
    });

    await runCase('SceneArtis inserts and edits native rich text', async () => {
      const editor = sceneArtis!;
      const created = editor.command.execute('item.createPlaced', {
        schema: {
          type: ArtisItemType.RICH_TEXT,
          property: { position: [180, 100], width: 160, text: '<b>Scene</b>' },
        },
        placement: { mode: 'preserve' },
        select: true,
      });
      const id = created.createdId;

      assert(id, 'SceneArtis did not return a rich text ID.');
      const schema = editor.operations.getItemSchema(id);

      assert(schema?.type === ArtisItemType.RICH_TEXT, 'SceneArtis did not create rich text.');
      const invalid = editor.command.execute('item.updatePropertyBySchema', {
        schema: { ...schema, property: { text: schema.property.text, fontSize: 0, position: [220, 160] } },
      });

      await invalid.completion;
      assert(invalid.failure && JSON.stringify(editor.operations.getItemSchema(id)) === JSON.stringify(schema),
        'Invalid rich text layout committed a partial update.');
      const update = editor.command.execute('item.updatePropertyBySchema', {
        schema: { ...schema, property: { ...schema.property, text: '<b>Updated</b>', underline: true, underlineStyle } },
      });

      await update.completion;
      const scene = editor.exportScene()!;
      const native = scene.items.find(value => value.id === id);
      const component = scene.components?.find(value => value.id === native?.components[0]?.id) as spec.RichTextComponentData | undefined;

      assert(native?.type === spec.ItemType.richtext && component?.options.text === '<b>Updated</b>', 'Scene JSON did not receive rich text edits.');
      assert(component.options.underline && component.options.underlineStyle?.style === 'wavy', 'Scene JSON did not receive underline edits.');
      editor.history.undo();
      await update.completion;
      const reverted = editor.operations.getItemSchema(id);

      assert(reverted?.type === ArtisItemType.RICH_TEXT && reverted.property.underline === undefined
        && reverted.property.underlineStyle === undefined, 'Undo of a Schema patch left its underline settings in place.');
      editor.command.execute('item.delete', { itemIds: [id] });
      assert(!editor.exportScene()!.items.some(value => value.id === id), 'Deleting rich text left its JSON item behind.');
    });

    await runCase('Sprite frame animation keeps Component JSON and layer properties in sync across history', async () => {
      const editor = sceneArtis!;
      const sprite = editor.operations.getItemSchemas().find(item => item.type === ArtisItemType.SPRITE);

      assert(sprite?.id, 'Scene has no Sprite to bind.');
      const itemId = sprite.id;

      const spriteComponent = editor.item.findPlayerItemById(itemId)?.getComponent(SpriteComponent);
      const subMesh = { offset: 0, indexCount: 6, vertexCount: 4 };

      assert(spriteComponent, 'Sprite component not found.');
      spriteComponent.geometry.subMeshes.splice(0, spriteComponent.geometry.subMeshes.length, subMesh);
      const invalid = editor.command.execute('item.updatePropertyBySchema', { schema: {
        id: itemId, type: ArtisItemType.SPRITE,
        property: { image: '', position: [180, 120], frameAnimation: { row: 0, col: 2, animate: true } },
      } });

      await invalid.completion;
      assert(invalid.failure && JSON.stringify(editor.item.getItemSchema(itemId)) === JSON.stringify(sprite),
        'Invalid frame animation committed a partial update.');
      const readAnimation = () => {
        const scene = editor.exportScene()!;
        const item = scene.items.find(data => data.name === sprite.name);
        const component = scene.components.find(data => data.dataType === spec.DataType.SpriteComponent
          && item?.components?.some(ref => ref.id === data.id)) as spec.SpriteComponentData | undefined;

        return component?.textureSheetAnimation;
      };
      const command = editor.command.execute('item.updatePropertyBySchema', { schema: {
        id: itemId, type: ArtisItemType.SPRITE,
        property: { frameAnimation: { row: 1, col: 2, total: 2, duration: 0.25, animate: true, loop: false } },
      } });

      await command.completion;
      const updated = editor.item.getItemSchema(itemId);

      assert(updated?.type === ArtisItemType.SPRITE && updated.property.frameAnimation?.total === 2,
        'Frame animation parameters were not reflected on the layer.');
      assert(readAnimation()?.col === 2 && readAnimation()?.loop === false,
        'Frame animation parameters were not exported on the SpriteComponent.');
      assert(spriteComponent.geometry.subMeshes[0] === subMesh, 'Enabling frame animation lost the Sprite submesh.');
      const animatedScreenshot = await editor.screenshot.generateByItemIds(itemId, { size: [128, 128] });

      assert(animatedScreenshot, 'Enabling frame animation did not produce a Sprite screenshot.');
      await assertRenderedPng(animatedScreenshot);
      await editor.history.undo()?.completion;
      await waitFor(() => readAnimation() === undefined, 'Undo left the frame animation on the exported Component.');
      assert(spriteComponent.geometry.subMeshes[0] === subMesh, 'Clearing frame animation lost the Sprite submesh.');
      const clearedScreenshot = await editor.screenshot.generateByItemIds(itemId, { size: [128, 128] });

      assert(clearedScreenshot, 'Clearing frame animation did not produce a Sprite screenshot.');
      await assertRenderedPng(clearedScreenshot);
      await editor.history.redo()?.completion;
      await waitFor(() => readAnimation()?.col === 2, 'Redo did not restore the exported Component animation.');
    });

    let updatedScene: spec.JSONScene;

    await runCase('Scene edit persists through JSONScene roundtrip', async () => {
      const activeText = sceneArtis!.operations.getItemSchemas().find(item => item.type === ArtisItemType.TEXT);

      assert(activeText?.id && activeText.property.position, 'Active SceneArtis view has no identified Text item.');
      const beforePosition: [number, number] = [activeText.property.position[0], activeText.property.position[1]];
      const command = sceneArtis!.command.execute('item.updateProperty', {
        itemId: activeText.id,
        property: { position: [210, 120] },
      });

      await command.completion;
      const editedText = sceneArtis!.operations.getItemSchemas().find(item => item.type === ArtisItemType.TEXT);

      assert(editedText?.property.position, 'Edited SceneArtis view lost its Text item.');
      const editedPosition: [number, number] = [editedText.property.position[0], editedText.property.position[1]];

      assert(
        editedPosition[0] !== beforePosition[0] || editedPosition[1] !== beforePosition[1],
        'Text edit did not change the Store position.',
      );
      await waitFor(() => {
        const text = metadataSchemas(sceneArtis!.exportScene()!).find(item => item.type === ArtisItemType.TEXT);

        return text?.property.position?.[0] === editedPosition[0] && text.property.position[1] === editedPosition[1];
      }, 'Scene JSON did not receive the edited transform.');
      updatedScene = sceneArtis!.exportScene()!;
      sceneArtis!.dispose();
      sceneArtis = undefined;

      roundtripArtis = new SceneArtis(host('roundtrip-host'), { background: { type: 'color', color: '#ffffff' } });
      await roundtripArtis.run({ sources: [{ url: updatedScene }] });
      assertAllTypes(roundtripArtis.operations.getItemSchemas(), 'Roundtrip SceneArtis');
      const text = roundtripArtis.operations.getItemSchemas().find(item => item.type === ArtisItemType.TEXT);

      assert(
        text?.property.position
          && Math.abs(text.property.position[0] - editedPosition[0]) < 0.001
          && Math.abs(text.property.position[1] - editedPosition[1]) < 0.001,
        `Edited text transform was lost: expected ${editedPosition.join(',')}, received ${text?.property.position?.join(',') ?? 'missing'}.`,
      );
    });

    await runCase('Scene switches wait for Schema patches and preserve undo order', async () => {
      sceneArtis = new SceneArtis(sceneHost);
      const editor = sceneArtis;

      editor.setSizeAdaptEnabled(false);
      await editor.run({ sources: [{ url: exportedScene!, views: [{ viewSize: [480, 270] }] }] });
      const sourceId = editor.activeSceneId;
      const target = editor.store.scenes.find(scene => scene.id !== sourceId);
      const [richText] = editor.operations.getItemSchemas().filter(item => item.type === ArtisItemType.RICH_TEXT);
      const [sprite] = editor.operations.getItemSchemas().filter(item => item.type === ArtisItemType.SPRITE);
      const frame = editor.operations.getItemSchemas().find(item => item.type === ArtisItemType.FRAME);

      assert(sourceId && target && richText?.id && sprite?.id && frame?.id, 'Scene switch test is missing its source or target.');
      const originalPosition = sprite.property.position;
      const nextPosition: [number, number] = [185, 135];
      const loadFontFamily = editor.item.loadFontFamily;
      const font = Promise.withResolvers<void>();
      let positionNotified = false;
      const off = editor.on('item.propertychange', ({ id, propertyKeys }) => {
        if (id === sprite.id && propertyKeys.includes('position')) {
          positionNotified = true;
        }
      });

      editor.item.loadFontFamily = () => font.promise;
      try {
        const update = editor.command.execute('item.updatePropertyBySchema', { schema: [
          { ...richText, property: { ...richText.property, fontFamily: 'Deferred E2E font', fontUrl: 'deferred.woff2' } },
          { ...sprite, property: { position: nextPosition } },
        ] });
        const switching = editor.switchScene(target.id);
        let switched = false;

        void switching.then(() => { switched = true; });
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        assert(editor.activeSceneId === sourceId && !switched, 'Scene switched with a pending Schema update.');
        font.resolve();
        await update.completion;
        assert((await switching).ok && editor.activeSceneId === target.id, 'Queued scene switch failed.');
        assert(metadataSchemas(editor.exportSceneById(sourceId)!).some(item => item.id === sprite.id &&
          JSON.stringify(item.property.position) === JSON.stringify(nextPosition)), 'Scene switch persisted only part of the Schema batch.');
        assert(positionNotified, 'The deferred Sprite transform did not publish its property change.');

        const undoSwitch = editor.history.undo();

        assert(undoSwitch?.commandId === 'scene.switch', 'Scene switch was recorded before the Schema batch.');
        await undoSwitch.completion;
        assert(editor.activeSceneId === sourceId, 'Undo did not activate the source scene.');
        assert(JSON.stringify(editor.operations.getItemSchema(sprite.id)?.property.position) === JSON.stringify(nextPosition), 'A later Schema patch was lost.');
        assert(editor.history.undo() === update, 'Schema batch was not next in history.');
        await update.completion;
        assert(JSON.stringify(editor.operations.getItemSchema(sprite.id)?.property.position) === JSON.stringify(originalPosition), 'Undo did not restore the second item.');
        const restored = editor.operations.getItemSchema(richText.id);

        assert(restored?.type === ArtisItemType.RICH_TEXT && restored.property.fontFamily === richText.property.fontFamily, 'Undo did not restore the first item.');

        editor.command.execute('frame.moveIn', { itemIds: [sprite.id], frameId: frame.id });
        assert(editor.item.getItemSchema(sprite.id, true)?.parentId === frame.id, 'Could not move an element into a Frame after revisiting the scene.');
        await editor.history.undo()?.completion;
        assert(editor.item.getItemSchema(sprite.id, true)?.parentId === sprite.parentId, 'Undo did not restore the parent after moving into a revisited Frame.');
      } finally {
        off();
        font.resolve();
        editor.item.loadFontFamily = loadFontFamily;
      }
    });

    document.body.dataset.status = 'passed';
    window.__ARTIS_E2E_RESULT__ = { completed: true, passed: true, cases: results };
  } catch (error) {
    console.error(error);
    document.body.dataset.status = 'failed';
    window.__ARTIS_E2E_RESULT__ = { completed: true, passed: false, cases: results };
  } finally {
    const dispose = (): void => {
      roundtripArtis?.dispose();
      sceneArtis?.dispose();
      artis?.dispose();
    };

    if (window.__ARTIS_E2E_RESULT__?.passed) {
      window.addEventListener('pagehide', dispose, { once: true });
    } else {
      dispose();
    }
    import.meta.hot?.dispose(dispose);
    render();
  }
}

void main();
