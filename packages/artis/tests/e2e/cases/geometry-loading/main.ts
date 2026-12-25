import { createSvgImageResource } from '../../../../src/core/asset/svg-image';
import { normalizeSpriteColorAdjustment } from '../../../../src/core/types/color-adjustment';
import { Artis, SceneArtis, BaseState, ArtisItemType, ItemCreateType, PenEditMode, ShapeEditMode, TextEditMode, isShapeItem, isPenItem, gizmoConfig, rulerConfig } from '../../../../src';
import { IOPlugin } from '../../../../src/core/plugin';
import { ShapeComponent, SpriteComponent } from '../../../../src/shared';
import type { Texture } from '../../../../src/shared';
import gifUrl from './animated.gif?url';
import { verifyNativeMasks } from './native-masks';

const svgUrl = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
<style>@keyframes pulse {0%,100% {fill:rgb(255,0,0)} 50% {fill:rgb(0,0,255)}} .css {animation:pulse 0.8s linear infinite}</style>
<rect width="40" height="40" fill="red"><animate attributeName="fill" values="red;blue;red" dur="0.8s" repeatCount="indefinite"/></rect>
<rect class="css" x="40" width="40" height="40" fill="red"/></svg>`);
const result = { completed: false, passed: false, checks: [] as string[], error: '' };
const geometryTypes = { ArtisItemType, ItemCreateType, PenEditMode, ShapeEditMode, TextEditMode };

declare global {
  interface Window {
    __GEOMETRY_LOADING_RESULT__?: typeof result;
    geometryArtis: Artis;
    geometryTypes: typeof geometryTypes;
    geometryCreated: string[];
    otherCreated: string[];
    penModeUpdates: { id: string; lassoMode: boolean; current: boolean }[];
    offPenModeUpdates: () => void;
  }
}

window.__GEOMETRY_LOADING_RESULT__ = result;
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function assert (value: unknown, message: string): asserts value {
  if (!value) { throw new Error(message); }
}

function sample (texture: Texture): number[] {
  const canvas = document.createElement('canvas');

  canvas.width = texture.width;
  canvas.height = texture.height;
  const context = canvas.getContext('2d')!;
  const source = texture.source;

  if ('image' in source && source.image) { context.drawImage(source.image, 0, 0); } else if ('data' in source && source.data && 'data' in source.data) { context.putImageData(new ImageData(new Uint8ClampedArray(source.data.data), canvas.width, canvas.height), 0, 0); }
  const bytes = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const hashes = [0, 0];

  for (let offset = 0; offset < bytes.length; offset++) {
    const half = Math.floor(offset / 4) % canvas.width < canvas.width / 2 ? 0 : 1;

    hashes[half] = (hashes[half] * 31 + bytes[offset]) >>> 0;
  }

  return hashes;
}

/** Verify the full browser flow of StaticSvg. */
async function verifyStaticSvg (artis: Artis): Promise<void> {
  const svgNodes = document.querySelectorAll('[data-artis-animated-svg]').length;
  const staticSvg = await createSvgImageResource(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>']),
    artis.player.engine, normalizeSpriteColorAdjustment());
  let staticFrames = 0;

  staticSvg.animation.start(() => { staticFrames++; });
  await delay(80);
  assert(staticFrames === 0 && staticSvg.texture.width === 8, 'Static SVG scheduled animation work');
  assert(document.querySelectorAll('[data-artis-animated-svg]').length === svgNodes, 'Static SVG retained its decoding node');
  staticSvg.animation.dispose();
  result.checks.push('Static SVG samples once and releases its decoding resources');
}

/** Verify the full browser flow of GeometryHistory. */
async function verifyGeometryHistory (artis: Artis): Promise<void> {
  const star = artis.store.items.find(item => item.id === 'star');

  assert(isShapeItem(star), 'ShapeItem was not constructed');
  const component = artis.item.findPlayerItemById(star.id)!.getComponent(ShapeComponent);
  const initialAlignment = component.strokeAlignment;

  assert(star.property.strokeAlignment === undefined, 'Unset alignment must remain optional');
  await artis.command.execute('item.updateProperty', { itemId: star.id, property: { strokeAlignment: 0 } }).completion;
  assert(component.strokeAlignment === 0, 'Alignment was not applied');
  artis.operations.undo();
  assert(star.property.strokeAlignment === undefined && component.strokeAlignment === initialAlignment, 'Undo lost the default alignment');
  artis.operations.redo();
  assert(star.property.strokeAlignment === 0 && component.strokeAlignment === 0, 'Alignment redo failed');
  artis.operations.undo();
  await artis.command.execute('item.updatePropertyBySchema', {
    schema: { ...star.toSchema(), property: { ...star.toSchema().property, strokeAlignment: 0 } },
  }).completion;
  assert(component.strokeAlignment === 0, 'Schema alignment was not applied');
  artis.operations.undo();
  await artis.waitForPendingWrites();
  assert(star.property.strokeAlignment === undefined && component.strokeAlignment === initialAlignment, 'Schema undo lost default alignment');
  await artis.command.execute('item.updateProperty', { itemId: star.id, property: { shape: { type: 'polygon', pointCount: 7 }, width: 180, height: 110 } }).completion;
  assert(star.property.shape.type === 'polygon' && star.property.width === 180, 'Shape geometry patch failed');
  artis.operations.undo();
  assert(String(star.property.shape.type) === 'star' && Number(star.property.width) === 140, 'Shape undo failed');
  artis.operations.redo();
  result.checks.push('Shape creation, geometry updates and history');

  const path = {
    points: [{ x: 0, y: 0 }, { x: 100, y: 100 }],
    easingIns: [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    easingOuts: [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    shapes: [{ close: false, indexes: [{ point: 0, easingIn: 0, easingOut: 0 }, { point: 1, easingIn: 1, easingOut: 1 }] }],
  };

  await artis.command.execute('item.create', { schemas: { id: 'patch-pen', type: ArtisItemType.PEN,
    property: { position: [50, 50], width: 100, height: 100, path } } }).completion;
  const pen = artis.item.getArtisItem('patch-pen');
  const nextPath = { ...path, points: [{ x: 0, y: 0 }, { x: 200, y: 150 }] };

  assert(isPenItem(pen), 'PenItem was not constructed');
  const matchesPath = (expected: typeof path) => pen.property.path.points.every((point, index) =>
    Math.abs(point.x - expected.points[index].x) < 1e-6 && Math.abs(point.y - expected.points[index].y) < 1e-6);

  for (const property of [{ path: nextPath, width: 200, height: 150 }, { width: 200, height: 150, path: nextPath }]) {
    await artis.command.execute('item.updateProperty', { itemId: pen.id, property }).completion;
    assert(matchesPath(nextPath) && pen.property.width === 200 && pen.property.height === 150, 'Combined path and size patch scaled the path twice');
    artis.operations.undo();
    assert(matchesPath(path) && Number(pen.property.width) === 100 && Number(pen.property.height) === 100, 'Combined path and size undo failed');
    artis.operations.redo();
    assert(matchesPath(nextPath) && pen.property.width === 200 && pen.property.height === 150, 'Combined path and size redo failed');
    artis.operations.undo();
  }
  artis.command.execute('item.delete', { itemIds: [pen.id] });
  result.checks.push('Pen path and size patches are independent of property order, including undo/redo');
}

/** Verify the full browser flow of RulerScenes. */
async function verifyRulerScenes (artis: Artis): Promise<void> {
  let rulerChanges = 0;
  const offRulerChange = artis.on('scene.datachange', () => { rulerChanges++; });

  artis.operations.setRulerData({ origin: { x: 10, y: -20 }, guides: { horizontal: [40, 100], vertical: [80] } });
  assert(rulerChanges === 1, 'Ruler update emitted duplicate scene changes');
  artis.operations.undo();
  assert(artis.operations.rulerData.guides.horizontal.length === 0, 'Ruler undo failed');
  assert(Number(rulerChanges) === 2, 'Ruler undo emitted duplicate scene changes');
  artis.preferences.setRuler({ enabled: false, linesVisible: false });
  assert(Number(rulerChanges) === 2 && artis.history.canRedo(), 'Ruler visibility changed scene data or replaced redo history');
  artis.operations.redo();
  assert(Number(rulerChanges) === 3, 'Ruler redo emitted duplicate scene changes');
  const rulerSettings = artis.gizmoManager.configs.get(rulerConfig);

  assert(!rulerSettings.enabled && !rulerSettings.linesVisible, 'Ruler redo restored display settings');
  const savedPreferences = JSON.parse(JSON.stringify(artis.preferences.getPreferences()));

  artis.preferences.reset();
  assert(!artis.gizmoManager.configs.get(rulerConfig).enabled && artis.gizmoManager.configs.get(rulerConfig).linesVisible, 'Reset did not restore ruler runtime defaults');
  offRulerChange();
  const io = artis.plugins.getActivePlugin(IOPlugin.pluginId) as IOPlugin;
  const scene = io.exportScene();
  const selectionScene = io.createSceneByItemIds('star');

  await verifyNativeMasks(scene);
  result.checks.push('Native path masks and track mattes survive geometry edits, undo/redo and scene reload');
  assert(!('ruler' in scene), 'Playback JSON contains editor ruler data');
  artis.player.pause();
  const sceneReview = new BaseState('vendor.review', 'Review');
  let sceneArtis = new SceneArtis(document.getElementById('scene')!, {
    states: [sceneReview], defaultState: sceneReview.id,
    preferences: savedPreferences,
    gizmoConfigs: [gizmoConfig(rulerConfig, { enabled: true, linesVisible: true })],
  });

  assert(sceneArtis.states.activeState === sceneReview, 'SceneArtis did not activate its custom initial state');
  assert(sceneArtis.states.get('play') && sceneArtis.states.get('readonly-view'), 'Custom states replaced SceneArtis states');
  sceneArtis.states.activate('move');

  await sceneArtis.run({ sources: [{ url: scene, ruler: artis.operations.rulerData, views: [{ viewSize: [400, 300] }] }, { url: selectionScene }] });
  const initialSettings = sceneArtis.gizmoManager.configs.get(rulerConfig);

  assert(!initialSettings.enabled && !initialSettings.linesVisible, 'Scene loading overrode initial ruler settings');
  sceneArtis.preferences.setRuler({ enabled: true });
  for (const stateId of ['imageCut', 'imageExpand', 'imageMask', 'imageTextEdit']) {
    assert(!sceneArtis.states.get(stateId), `SceneArtis registered image-specific state ${stateId}`);
    assert(!sceneArtis.command.getRegisteredCommands().includes(`state.${stateId}`), `SceneArtis registered image-specific command ${stateId}`);
  }
  assert(sceneArtis.states.get('shape') && sceneArtis.states.get('pen') && sceneArtis.states.get('textEdit'), 'SceneArtis lost drawing or text editing');
  const originalId = sceneArtis.activeSceneId;
  const entries = sceneArtis.exportSnapshot().entries;
  const viewId = entries[1].id;

  assert(entries.every(({ ruler }) => !ruler || !('enabled' in ruler) && !('linesVisible' in ruler)), 'Scene snapshots contain ruler display settings');
  const shape = sceneArtis.item.getItemSchemas().find(item => item.type === ArtisItemType.SHAPE)!;

  assert(shape.id, 'Scene shape was not assembled');
  await sceneArtis.command.execute('item.updateProperty', { itemId: shape.id, property: { height: 220 } }).completion;
  const resized = sceneArtis.item.findPlayerItemById(shape.id)!;
  const expectedHeight = resized.getComponent(ShapeComponent).getBoundingBox().getSize().y * resized.transform.scale.y;
  const definitionId = resized.definition.id;

  assert(sceneArtis.exportScene()!.items.find(item => item.id === definitionId)!.transform!.scale.y === resized.transform.scale.y,
    'Scene export omitted the polygon fit scale');

  assert(sceneArtis.operations.rulerData.guides.vertical[0] === 80, 'Ruler import failed');
  sceneArtis.operations.openShapeGizmo('star');
  sceneArtis.operations.setRulerData({ guides: { horizontal: [222], vertical: [] } });
  await sceneArtis.switchScene(viewId);
  assert(sceneArtis.editor2D.getActiveEditMode().id === 'default-selection', 'Scene switch retained an editing mode');
  assert(sceneArtis.operations.rulerData.guides.horizontal.length === 0, 'Ruler leaked into another scene');
  assert(sceneArtis.gizmoManager.configs.get(rulerConfig).enabled && !sceneArtis.gizmoManager.configs.get(rulerConfig).linesVisible,
    'Scene switch changed ruler display settings');
  await sceneArtis.switchScene(originalId!);
  assert(Number(sceneArtis.operations.rulerData.guides.horizontal[0]) === 222, 'Scene ruler was not restored');
  assert(sceneArtis.gizmoManager.configs.get(rulerConfig).enabled && !sceneArtis.gizmoManager.configs.get(rulerConfig).linesVisible,
    'Returning to a scene restored stale ruler display settings');
  const reloaded = sceneArtis.item.findPlayerItemById(shape.id)!;
  const actualHeight = reloaded.getComponent(ShapeComponent).getBoundingBox().getSize().y * reloaded.transform.scale.y;

  assert(Math.abs(actualHeight - expectedHeight) < 0.00001, 'Scene reload lost the edited polygon height');
  await sceneArtis.command.execute('item.delete', { itemId: shape.id }).completion;
  assert(!sceneArtis.exportScene()!.items.some(item => item.id === definitionId), 'Deleted shape remained in playback JSON');
  await sceneArtis.history.undo()?.completion;
  assert(sceneArtis.item.getItemSchemas().some(item => item.name === shape.name), 'Delete undo did not restore the shape');
  await sceneArtis.history.redo()?.completion;
  await sceneArtis.switchScene(viewId);
  await sceneArtis.switchScene(originalId!);
  assert(!sceneArtis.item.getItemSchemas().some(item => item.name === shape.name), 'Deleted shape reappeared after scene reload');

  await sceneArtis.switchScene(entries[2].id);
  const exportedShape = sceneArtis.item.getItemSchemas().find(item => item.type === ArtisItemType.SHAPE)!;
  const exportedRuntime = sceneArtis.item.findPlayerItemById(exportedShape.id!)!;
  const exportedSize = exportedRuntime.getComponent(ShapeComponent).getBoundingBox().getSize();
  const renderedRatio = exportedSize.x * exportedRuntime.transform.scale.x / (exportedSize.y * exportedRuntime.transform.scale.y);

  assert(Math.abs(renderedRatio - 180 / 110) < 0.001, 'Selection export lost polygon aspect ratio');
  sceneArtis.gizmoManager.configs.set(rulerConfig, { linesVisible: true });
  assert(sceneArtis.preferences.ruler.linesVisible, 'Runtime guide visibility did not update preferences');
  sceneArtis.preferences.setPreferences({ ruler: { enabled: false, linesVisible: true } });
  const savedRuler = JSON.stringify(sceneArtis.operations.rulerData);

  sceneArtis = await sceneArtis.recreate();
  const recreatedSettings = sceneArtis.gizmoManager.configs.get(rulerConfig);

  assert(!recreatedSettings.enabled && recreatedSettings.linesVisible, 'Recreate lost current ruler display settings');
  assert(!sceneArtis.preferences.ruler.enabled && sceneArtis.preferences.ruler.linesVisible, 'Recreate lost ruler user preferences');
  assert(JSON.stringify(sceneArtis.operations.rulerData) === savedRuler, 'Recreate lost scene ruler data');
  const snapshot = JSON.parse(JSON.stringify(sceneArtis.exportSnapshot()));

  await sceneArtis.disposeAsync();
  sceneArtis = new SceneArtis(document.getElementById('scene')!);
  await sceneArtis.reproduce(snapshot);
  assert(JSON.stringify(sceneArtis.exportSnapshot()) === JSON.stringify(snapshot), 'Reproduce lost scene data, rulers or session state');
  await sceneArtis.disposeAsync();
  await artis.player.resume();
  result.checks.push('Scene geometry edits and reload; ruler data is isolated while display settings survive undo, scene switches and recreate');
}

async function verifyAnimatedSprites (artis: Artis): Promise<void> {
  const svgTexture = () => artis.item.findPlayerItemById('svg')!.getComponent(SpriteComponent).renderer.texture;
  const gifTexture = () => artis.item.findPlayerItemById('gif')!.getComponent(SpriteComponent).renderer.texture;
  const hashes = Array.from({ length: 3 }, () => new Set<number>());

  for (let frame = 0; frame < 12; frame++) {
    await delay(90);
    const values = [...sample(svgTexture()), sample(gifTexture())[0]];

    values.forEach((hash, index) => hashes[index].add(hash));
  }
  assert(hashes.every(values => values.size > 1), `SMIL/CSS/GIF animation froze: ${hashes.map(values => values.size).join(',')}`);
  result.checks.push('SMIL, CSS and GIF pixels advance in sprites');
}

async function main (): Promise<void> {
  const review = new BaseState('vendor.review', 'Review');
  let reviewEntries = 0;

  review.on('enter', () => { reviewEntries++; });
  const artis = new Artis(document.getElementById('stage')!, { states: [review], defaultState: review.id });

  assert(artis.states.activeState === review && reviewEntries === 1, 'Custom initial state was not activated');
  assert(artis.states.get('move') && artis.states.get('imageCut'), 'Custom states replaced built-in Artis tools');
  artis.states.activate('move');
  result.checks.push('Constructor states append custom tools and support defaultState without removing built-ins');

  window.geometryArtis = artis;
  window.geometryTypes = geometryTypes;
  await artis.run({ items: [
    { id: 'star', type: ArtisItemType.SHAPE, property: { position: [160, 120], width: 140, height: 90, shape: { type: 'star', pointCount: 5, innerRadiusRatio: 0.4 } } },
    { id: 'svg', type: ArtisItemType.SPRITE, property: { position: [320, 120], width: 80, height: 40, image: svgUrl, sizeMode: 'fixed' } },
    { id: 'gif', type: ArtisItemType.SPRITE, property: { position: [450, 120], width: 96, height: 96, image: gifUrl, sizeMode: 'fixed' } },
  ] });
  await verifyStaticSvg(artis);
  await verifyGeometryHistory(artis);
  await verifyRulerScenes(artis);
  await verifyAnimatedSprites(artis);
  const runtime = artis.item.findPlayerItemById('star')!;
  const bounds = runtime.getComponent(ShapeComponent).getBoundingBox().getSize();

  assert(bounds.x > 0 && bounds.y > 0, 'Shape has empty rendered geometry');
  result.completed = result.passed = true;
}

void main().catch((error: unknown) => {
  result.error = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
  result.completed = true;
});
