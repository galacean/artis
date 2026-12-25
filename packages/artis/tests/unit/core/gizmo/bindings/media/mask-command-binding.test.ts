/**
 * Bind test for the Mask command.
 *
 * Focus on the `shape` field of the rect brush after the `MaskCommitCommand` undo/redo operation.
 * Do not degenerate into a stroke with 2 points (createMaskCommandBinding passes through the shape).
 */
import { it, vi, expect, describe } from 'vitest';
import { Vector2, EventEmitter, Editor2D } from '../../../../../../src/shared';
import type { Gizmo, ControlEvent, GizmoOwnerEvents } from '../../../../../../src/shared';
import { MaskCommitCommand } from '../../../../../../src/core/command';
import { registerImageCommandBindings } from '../../../../../../src/core/gizmo/bindings/media';
import { GizmoCommandBinder } from '../../../../../../src/core/gizmo/gizmo-command-binder';
import type { CommandBindingContext } from '../../../../../../src/core/gizmo/gizmo-command-binder';

/** Gizmo-side shape of MaskResult.lines entries. */
type MaskResultLine = {
  points: Vector2[];
  brushSize: number;
  type?: 'paint' | 'erase';
  shape?: 'stroke' | 'rect';
}

/** Simulate subscription of the mask event. */
class MaskEventSource {
  readonly type = 'mask';
  result: { lines: MaskResultLine[] };

  /**
   * Create a Mask Gizmo data source test fixture.
   * @param lines Initial mask lines
   */
  constructor (lines: MaskResultLine[] = []) {
    this.result = { lines };
  }
}

/**
 * Create a test fixture for Mask operation and a history recorder.
 * @param initialLines The Mask state before interaction.
 */
function harness (initialLines: MaskResultLine[] = []) {
  const mask = new MaskEventSource(initialLines);
  const record = vi.fn();
  const context = {
    commandService: { record },
  } as unknown as CommandBindingContext;

  const actions = new EventEmitter<ControlEvent & GizmoOwnerEvents>();
  const editor2D = Object.create(Editor2D.prototype) as Editor2D;

  editor2D.on = actions.on;
  editor2D.off = actions.off;
  const binder = new GizmoCommandBinder(editor2D, () => context);

  registerImageCommandBindings(binder, vi.fn());
  const source = mask as unknown as Gizmo;
  /** Dispatch the start phase event for the Mask data source. */
  const actionstart = (): void => actions.emit('actionstart', {
    source,
  });
  /** Dispatch the submit stage event for the Mask data source. */
  const actioncommit = (): void => actions.emit('actioncommit', {
    source,
  });

  return { binder, mask, record, actionstart, actioncommit };
}

describe('Mask command binding · shape 透传', () => {
  it('框选 rect 笔画: 记录 MaskCommitCommand,且 undo/redo 后 rect shape 不退化为 stroke', () => {
    const stroke = {
      points: [new Vector2(0.1, 0.1), new Vector2(0.2, 0.2)],
      brushSize: 20,
      type: 'paint' as const,
      shape: 'stroke' as const,
    };
    const { mask, record, actionstart, actioncommit } = harness([stroke]);

    actionstart();

    mask.result.lines.push({
      points: [new Vector2(0.3, 0.3), new Vector2(0.6, 0.6)],
      brushSize: 0,
      type: 'paint',
      shape: 'rect',
    });

    actioncommit();

    expect(record).toHaveBeenCalledOnce();
    const command = record.mock.calls[0][0] as MaskCommitCommand;

    expect(command).toBeInstanceOf(MaskCommitCommand);

    command.undo();
    expect(mask.result.lines).toHaveLength(1);
    expect(mask.result.lines[0].shape).toBe('stroke');

    command.redo();
    expect(mask.result.lines).toHaveLength(2);
    const restoredRect = mask.result.lines[1];

    expect(restoredRect.shape).toBe('rect');
    expect(restoredRect.type).toBe('paint');
    expect(restoredRect.points).toHaveLength(2);
    expect(restoredRect.points[0].x).toBeCloseTo(0.3);
    expect(restoredRect.points[1].x).toBeCloseTo(0.6);
  });

  it('笔刷 stroke 笔画: 默认 shape 透传为 stroke, round-trip 一致', () => {
    const { mask, record, actionstart, actioncommit } = harness([]);

    actionstart();
    mask.result.lines.push({
      points: [new Vector2(0, 0), new Vector2(0.5, 0.5)],
      brushSize: 10,
      type: 'erase',
      // omit shape, used to validate the consumer's default stroke contract.
    });
    actioncommit();

    expect(record).toHaveBeenCalledOnce();
    const command = record.mock.calls[0][0] as MaskCommitCommand;

    command.undo();
    expect(mask.result.lines).toHaveLength(0);

    command.redo();
    expect(mask.result.lines).toHaveLength(1);
    expect(mask.result.lines[0].shape).toBe('stroke');
    expect(mask.result.lines[0].type).toBe('erase');
  });

  it('无笔画变化(mousedown 后未追加): 不记录 command', () => {
    const stroke = {
      points: [new Vector2(0.1, 0.1)],
      brushSize: 5,
      type: 'paint' as const,
      shape: 'stroke' as const,
    };
    const { record, actionstart, actioncommit } = harness([stroke]);

    actionstart();
    // Unmodified lines
    actioncommit();

    expect(record).not.toHaveBeenCalled();
  });

  it('未 actioncommit：释放绑定只丢弃快照，不回滚预览或记录 command', () => {
    const stroke = {
      points: [new Vector2(0.1, 0.1)],
      brushSize: 5,
      type: 'paint' as const,
      shape: 'stroke' as const,
    };
    const { binder, mask, record, actionstart } = harness([stroke]);

    actionstart();
    mask.result.lines.push({
      points: [new Vector2(0.3, 0.3), new Vector2(0.6, 0.6)],
      brushSize: 0,
      type: 'paint',
      shape: 'rect',
    });
    binder.dispose();

    expect(mask.result.lines).toHaveLength(2);
    expect(mask.result.lines[1].shape).toBe('rect');
    expect(record).not.toHaveBeenCalled();
  });
});
