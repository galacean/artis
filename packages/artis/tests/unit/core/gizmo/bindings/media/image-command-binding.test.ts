import { it, vi, expect, describe } from 'vitest';
import {
  Box2,
  Vector2,
  EventEmitter,
  Editor2D,
} from '../../../../../../src/shared';
import type { Gizmo, ControlEvent, GizmoOwnerEvents } from '../../../../../../src/shared';
import { registerImageCommandBindings } from '../../../../../../src/core/gizmo/bindings/media';
import { GizmoCommandBinder } from '../../../../../../src/core/gizmo/gizmo-command-binder';
import type { CommandBindingContext } from '../../../../../../src/core/gizmo/gizmo-command-binder';

type ImageActionSource = Gizmo & {
  result: {
    type: 'valid';
    normalizeCutBox?: Box2;
    normalizeExpandBox?: Box2;
  };
  getCutBox?: () => Box2;
  setCutBox?: (box: Box2) => Box2;
  getExpandBox?: () => Box2;
  setExpandBox?: (box: Box2) => Box2;
}

/**
 * Create a tool that includes a cropping operation with normalized bounding box and a pixel bounding box.
 * @param type Image interaction type
 */
function harness (type: 'image-cut' | 'image-expand') {
  const box = new Box2(new Vector2(0.1, 0.2), new Vector2(0.8, 0.9));
  const source = {
    type,
    result: {
      type: 'valid',
      [type === 'image-cut' ? 'normalizeCutBox' : 'normalizeExpandBox']: box,
    },
    getCutBox: () => box.clone(),
    setCutBox: (next: Box2) => {
      box.copyFrom(next);

      return box.clone();
    },
    getExpandBox: () => box.clone(),
    setExpandBox: (next: Box2) => {
      box.copyFrom(next);

      return box.clone();
    },
  } as unknown as ImageActionSource;
  const record = vi.fn();
  const emit = vi.fn();
  const getPixelBox = vi.fn(() => new Box2(new Vector2(100, 200), new Vector2(300, 500)));
  const toElementId = vi.fn((id: string) => `element-${id}`);
  const context = {
    commandService: { record },
    emit,
    editor2D: { getSelection: () => ({ getSelectedIds: () => ['instance-1'] }) },
    itemService: { getPixelBox, toElementId },
  } as unknown as CommandBindingContext;
  const actions = new EventEmitter<ControlEvent & GizmoOwnerEvents>();
  const editor2D = Object.create(Editor2D.prototype) as Editor2D;

  editor2D.on = actions.on;
  editor2D.off = actions.off;
  const binder = new GizmoCommandBinder(editor2D, () => context);

  registerImageCommandBindings(binder, emit);

  return { actions, binder, box, emit, getPixelBox, record, source, toElementId };
}

describe.each([
  ['image-cut', 'normalizeCutBox'],
  ['image-expand', 'normalizeExpandBox'],
] as const)('%s command binding', (type, boxKey) => {
  it('actionupdate 将归一化框映射为所选元素的像素框后发布', () => {
    const { actions, binder, emit, getPixelBox, source, toElementId } = harness(type);

    actions.emit('actionupdate', { source });

    expect(toElementId).toHaveBeenCalledWith('instance-1');
    expect(getPixelBox).toHaveBeenCalledWith('element-instance-1');
    const event = type === 'image-cut' ? 'image-cut.change' : 'image-expand.change';
    const emittedBox = emit.mock.calls[0][1].box as Box2;

    expect(emit.mock.calls[0][0]).toBe(event);
    expect(emittedBox.min.x).toBeCloseTo(120);
    expect(emittedBox.min.y).toBeCloseTo(260);
    expect(emittedBox.max.x).toBeCloseTo(260);
    expect(emittedBox.max.y).toBeCloseTo(470);

    binder.dispose();
  });

  it('未 actioncommit：释放绑定只丢弃快照，不恢复预览或记录 command', () => {
    const { actions, binder, box, record, source } = harness(type);

    actions.emit('actionstart', { source });

    box.min.set(0.3, 0.4);
    box.max.set(0.6, 0.7);
    binder.dispose();

    expect(source.result[boxKey]?.min.x).toBeCloseTo(0.3);
    expect(source.result[boxKey]?.min.y).toBeCloseTo(0.4);
    expect(source.result[boxKey]?.max.x).toBeCloseTo(0.6);
    expect(source.result[boxKey]?.max.y).toBeCloseTo(0.7);
    expect(record).not.toHaveBeenCalled();
  });
});
