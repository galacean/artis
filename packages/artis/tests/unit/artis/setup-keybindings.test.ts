// @vitest-environment jsdom
import { it, vi, expect, describe } from 'vitest';
import { BaseArtis } from '../../../src/artis/base-artis';
import { Artis } from '../../../src/artis/artis';
import { SceneArtis } from '../../../src/artis/scene-artis';
import type { BaseStore, KeyBindingController } from '../../../src/core';
import { InputEventKey } from '../../../src/shared';
import type { Editor2D } from '../../../src/shared';
import type { CommandService } from '../../../src/core/command';
import type { WiringContext } from '../../../src/artis/wiring/wiring-context';
import { setupKeyBindings } from '../../../src/artis/wiring/setup-keybindings';
import type { KeyBindingWiringContext } from '../../../src/artis/wiring/setup-keybindings';

class TestEditor2D {
  private readonly listeners = new Set<(event: InputEventKey) => void>();

  getSelection () {
    return { getSelectedIds: () => ['runtime-1', 'runtime-2'] };
  }

  on (_event: 'keyDown', listener: (event: InputEventKey) => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  emitKeyDown (event: InputEventKey): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
/**
 * Test the InputManager by dispatching simulated key press events.
 * @param inputManager The measured InputManager
 * @param init Field for keyboard events.
 */
function fireKey (editor2D: TestEditor2D, init: KeyboardEventInit): void {
  const event = new InputEventKey();

  event.keycode = init.key ?? '';
  event.physicalKeycode = init.code ?? '';
  event.keyLabel = init.key ?? '';
  event.ctrlPressed = init.ctrlKey ?? false;
  event.metaPressed = init.metaKey ?? false;
  event.shiftPressed = init.shiftKey ?? false;
  event.altPressed = init.altKey ?? false;
  editor2D.emitKeyDown(event);
}

/** Create the minimal context required to validate the built-in shortcut bindings. */
function createHarness (prototype: object = Artis.prototype) {
  const editor2D = new TestEditor2D();
  const execute = vi.fn();
  const beginBatch = vi.fn();
  const endBatch = vi.fn();
  const command = { execute, beginBatch, endBatch } as unknown as CommandService;
  const wiringContext = {
    command,
    item: { toElementId: (id: string) => `element:${id}` },
    store: { items: [{ id: 'item-1' }, { id: 'background', isLocked: true }, { id: 'item-2' }] } as BaseStore,
    view: {},
    history: {},
    states: { activate: vi.fn() },
    editor2D: editor2D as unknown as Editor2D,
  } as unknown as WiringContext;
  const variant = prototype as { registerKeyBindings(controller: KeyBindingController, context: KeyBindingWiringContext): void };
  const controller = setupKeyBindings(wiringContext, (controller, context) => variant.registerKeyBindings(controller, context));

  return { editor2D, execute, beginBatch, endBatch, controller, states: wiringContext.states };
}

describe('setupKeyBindings command args', () => {
  it.each([
    ['Artis', Artis.prototype],
    ['SceneArtis', SceneArtis.prototype],
  ] as const)('%s 通过绘制快捷键执行造型和钢笔状态命令', (_name, prototype) => {
    const harness = createHarness(prototype);

    fireKey(harness.editor2D, { key: 's' });
    fireKey(harness.editor2D, { key: 'p' });
    expect(harness.execute.mock.calls).toEqual([['state.shape', {}], ['state.pen', {}]]);
    harness.controller.dispose();
  });

  it('BaseArtis 安装基础工具快捷键并保持基础工具范围', () => {
    const harness = createHarness(BaseArtis.prototype);

    fireKey(harness.editor2D, { key: 'v' });
    fireKey(harness.editor2D, { key: 'h' });
    fireKey(harness.editor2D, { key: 's' });
    fireKey(harness.editor2D, { key: 'p' });
    expect(harness.execute.mock.calls).toEqual([['state.move', {}], ['state.hand', {}]]);
    harness.controller.dispose();
  });

  it('Delete 以一个 item.delete 传递全部 itemIds', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'Delete' });

    expect(harness.beginBatch).not.toHaveBeenCalled();
    expect(harness.execute).toHaveBeenCalledOnce();
    expect(harness.execute).toHaveBeenCalledWith('item.delete', {
      itemIds: ['element:runtime-1', 'element:runtime-2'],
    });
    expect(harness.endBatch).not.toHaveBeenCalled();
    harness.controller.dispose();
  });

  it('Group 传递 childrenIds 对象', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'g', ctrlKey: true });

    expect(harness.execute).toHaveBeenCalledWith('item.group', {
      childrenIds: ['element:runtime-1', 'element:runtime-2'],
    });
    harness.controller.dispose();
  });

  it('Ungroup 逐项传递 groupId 对象', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'g', ctrlKey: true, shiftKey: true });

    expect(harness.execute).toHaveBeenNthCalledWith(1, 'item.ungroup', { groupId: 'element:runtime-1' });
    expect(harness.execute).toHaveBeenNthCalledWith(2, 'item.ungroup', { groupId: 'element:runtime-2' });
    harness.controller.dispose();
  });

  it('Select all 跳过锁定底图', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'a', ctrlKey: true });

    expect(harness.execute).toHaveBeenCalledWith('selection.set', {
      newSelectedIds: ['item-1', 'item-2'],
    });
    harness.controller.dispose();
  });

  it('Fit 统一走 viewport.fitToItems 命令入口', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: '0', ctrlKey: true, shiftKey: true });

    expect(harness.execute).toHaveBeenCalledWith('viewport.fitToItems', {
      itemIds: undefined,
      shiftParam: undefined,
    });
    harness.controller.dispose();
  });

  it('V 切换到选择工具，走 state.move 命令', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'v' });

    expect(harness.execute).toHaveBeenCalledOnce();
    expect(harness.execute).toHaveBeenCalledWith('state.move', {});
    harness.controller.dispose();
  });

  it('H 切换到抓手工具，走 state.hand 命令', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'h' });

    expect(harness.execute).toHaveBeenCalledOnce();
    expect(harness.execute).toHaveBeenCalledWith('state.hand', {});
    harness.controller.dispose();
  });

  it('Escape 走 state.move 命令统一入口', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'Escape' });

    expect(harness.execute).toHaveBeenCalledWith('state.move', {});
    harness.controller.dispose();
  });

  it('V 带修饰键不切工具（区别于水平分布等组合键）', () => {
    const harness = createHarness();

    fireKey(harness.editor2D, { key: 'v', ctrlKey: true, altKey: true });

    expect(harness.execute).not.toHaveBeenCalledWith('state.move', {});
    harness.controller.dispose();
  });
});
