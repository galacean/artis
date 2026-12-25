/**
 * ViewportZoomCommand Unit Test
 *
 * Coverage:
 * 1. execute: Call applyZoom with the correct parameters.
 * 2. undo / redo: No undo for viewport operations, no error for empty operations.
 * 3. commandId is correct.
 */
import { it, vi, expect, describe } from 'vitest';
import { ViewportZoomCommand } from '../../../../../src/core/command';
import { Vector2 } from '../../../../../src/shared/gizmo';

describe('ViewportZoomCommand', () => {
  it('commandId 应为 viewport.zoom', () => {
    const command = new ViewportZoomCommand({
      zoomDelta: 0.1,
      center: new Vector2(400, 300),
      applyZoom: vi.fn(),
    });

    expect(command.commandId).toBe('viewport.zoom');
  });

  it('execute 应调用 applyZoom 并传入正确的 zoomDelta 和 center', () => {
    const applyZoom = vi.fn();
    const center = new Vector2(400, 300);
    const command = new ViewportZoomCommand({
      zoomDelta: 0.2,
      center,
      applyZoom,
    });

    command.execute();
    expect(applyZoom).toHaveBeenCalledOnce();
    expect(applyZoom).toHaveBeenCalledWith(0.2, center);
  });

  it('负 zoomDelta 应传入 applyZoom（缩小）', () => {
    const applyZoom = vi.fn();
    const command = new ViewportZoomCommand({
      zoomDelta: -0.1,
      center: new Vector2(0, 0),
      applyZoom,
    });

    command.execute();
    expect(applyZoom).toHaveBeenCalledWith(-0.1, expect.any(Vector2));
  });

  it('undo 不抛错（视口操作无需撤销）', () => {
    const command = new ViewportZoomCommand({
      zoomDelta: 0.1,
      center: new Vector2(),
      applyZoom: vi.fn(),
    });

    expect(() => command.undo()).not.toThrow();
  });

  it('redo 不抛错（视口操作无需重做）', () => {
    const command = new ViewportZoomCommand({
      zoomDelta: 0.1,
      center: new Vector2(),
      applyZoom: vi.fn(),
    });

    expect(() => command.redo()).not.toThrow();
  });

  it('undo / redo 不调用 applyZoom', () => {
    const applyZoom = vi.fn();
    const command = new ViewportZoomCommand({
      zoomDelta: 0.1,
      center: new Vector2(),
      applyZoom,
    });

    command.execute();
    applyZoom.mockClear();

    command.undo();
    command.redo();

    expect(applyZoom).not.toHaveBeenCalled();
  });

  it('多次 execute 应多次调用 applyZoom', () => {
    const applyZoom = vi.fn();
    const command = new ViewportZoomCommand({
      zoomDelta: 0.1,
      center: new Vector2(),
      applyZoom,
    });

    command.execute();
    command.execute();
    expect(applyZoom).toHaveBeenCalledTimes(2);
  });
});
