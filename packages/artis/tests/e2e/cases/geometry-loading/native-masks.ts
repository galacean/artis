import { MaskComponent } from '@galacean/effects';
import { SceneArtis, ShapeComponent, generateGUID, isShapeItem, spec } from '../../../../src';

/** After editing the native geometry, the layer path mask and the track mask reference should be loadable. */
export async function verifyNativeMasks (source: spec.JSONScene): Promise<void> {
  const data = structuredClone(source);
  const shape = data.components.find(component => component.dataType === spec.DataType.ShapeComponent) as spec.ShapeComponentData;
  const matte = data.components.find(component => component.dataType === spec.DataType.SpriteComponent) as spec.SpriteComponentData;
  const owner = data.items.find(item => item.id === shape.item.id)!;
  const path: spec.MaskPathData = {
    points: [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }],
    easingIns: [], easingOuts: [],
    shapes: [{ close: true, indexes: [0, 1, 2, 3].map(point => ({ point, easingIn: point, easingOut: point })) }],
  };
  const mask: spec.MaskComponentData = {
    id: generateGUID(), dataType: spec.DataType.MaskComponent, item: { id: owner.id },
    masks: [{ id: 'clip', operation: spec.MaskOperation.Add, path }],
  };

  matte.trackMatte = { isTrackMatte: true, sourceVisible: false };
  shape.trackMatte = { references: [{ source: { id: matte.id } }] };
  data.components.push(mask);
  owner.components.push({ id: mask.id });
  const container = document.createElement('div');

  container.style.cssText = 'position:fixed;left:-2000px;width:400px;height:300px';
  document.body.appendChild(container);
  let editor = new SceneArtis(container);
  const check = (condition: unknown, message: string): void => {
    if (!condition) { throw new Error(message); }
  };
  const checkRuntime = (phase: string): void => {
    const item = editor.store.items.find(isShapeItem)!;
    const runtime = editor.item.findPlayerItemById(item.id)!;
    const geometry = runtime.getComponent(ShapeComponent);

    check(JSON.stringify(runtime.getComponent(MaskComponent)?.getMasks()) === JSON.stringify(mask.masks), `Native path mask was lost after ${phase}`);
    check(geometry.maskProcessor.getTrackMatteReferences().length === 1, `Track matte reference was lost after ${phase}`);
  };

  try {
    await editor.run({ sources: [{ url: data }] });
    checkRuntime('load');
    const item = editor.store.items.find(isShapeItem)!;

    await editor.command.execute('item.updateProperty', { itemId: item.id, property: { width: item.property.width + 40 } }).completion;
    checkRuntime('resize');
    editor.operations.undo();
    checkRuntime('undo');
    editor.operations.redo();
    checkRuntime('redo');
    const exported = editor.exportScene()!;
    const exportedShape = exported.components.find(component => component.id === shape.id) as spec.ShapeComponentData;

    check(JSON.stringify(exportedShape.trackMatte) === JSON.stringify(shape.trackMatte), 'Geometry edits changed persisted track matte references');
    check(JSON.stringify(exported.components.find(component => component.id === mask.id)) === JSON.stringify(mask), 'Geometry edits changed the owned path mask');
    await editor.disposeAsync();
    editor = new SceneArtis(container);
    await editor.run({ sources: [{ url: exported }] });
    checkRuntime('reload');
  } finally {
    await editor.disposeAsync();
    container.remove();
  }
}
