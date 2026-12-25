// @vitest-environment jsdom
/**
 * KeyBindingController Unit Test - Integration of runtime Control for key trigger chain.
 *
 * Dimension for acceptance criteria:
 * - Construct a keyDown event subscription. If the event is triggered, register the corresponding command/handler; otherwise, do not execute.
 * - dispose to remove keyDown event, ensure safety when disposing.
 *
 * Complements `key-binding-registry.test.ts` by testing the registry internally, while this file tests the actual triggering behavior after controller assembly.
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { InputEventKey } from '../../../../src/shared';
import type { Editor2D } from '../../../../src/shared';
import { KeyBindingController } from '../../../../src/core/keybinding/key-binding-controller';
import type { CommandService } from '../../../../src/core/command';
import type { ProfileEntries, KeyBindingStore, StoredProfileMap } from '../../../../src/core/keybinding/types';

/** Simulate keyboard shortcut configuration storage in memory. */
class MemStore implements KeyBindingStore {
  private readonly profiles = new Map<string, ProfileEntries>();
  private active = 'default';

  /** Return all configuration scheme entries from memory as an iterable serializable map. */
  loadAll (): StoredProfileMap {
    const out: StoredProfileMap = {};

    for (const [id, entries] of this.profiles) {
      out[id] = entries;
    }

    return out;
  }

  /**
   * Save a configuration scheme binding.
   * @param id "Configuration ID"
   * @param e Bind the configuration scheme.
   */
  saveProfile (id: string, e: ProfileEntries): void {
    this.profiles.set(id, e);
  }

  /**
   * Remove non-default configuration schemes, and restore active rollback schemes as needed.
   * @param id "Configuration ID"
   */
  deleteProfile (id: string): void {
    if (id === 'default') {
      return;
    }
    this.profiles.delete(id);
    if (this.active === id) {
      this.active = 'default';
    }
  }

  /** Return the IDs of all saved configuration schemes. */
  listProfiles (): string[] {
    return Array.from(this.profiles.keys());
  }

  /** Return the ID of the activity configuration scheme. */
  getActiveProfile (): string {
    return this.active;
  }

  /**
   * Select the activity configuration scheme.
   * @param id "Configuration ID"
   */
  setActiveProfile (id: string): void {
    this.active = id;
  }
}

/** Build a CommandService stub recording command invocations only. */
function makeCommandService (): { svc: CommandService; execute: ReturnType<typeof vi.fn> } {
  const execute = vi.fn();

  return { svc: { execute } as unknown as CommandService, execute };
}

class TestEditor2D {
  private readonly listeners = new Set<(event: InputEventKey) => void>();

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

/** Use a lightweight Editor2D event stub to drive Control keyDown forwarding without DOM dependencies. */
function makeController (platformKey: 'ctrl' | 'meta' = 'ctrl') {
  const editor2D = new TestEditor2D();
  const { svc, execute } = makeCommandService();
  const controller = new KeyBindingController({
    commandService: svc,
    store: new MemStore(),
    editor2D: editor2D as unknown as Editor2D,
    platformKey,
  });

  return { controller, editor2D, execute };
}

/** simulate runtime Control by forwarding a keyDown from Editor2D. */
function fireKey (editor2D: TestEditor2D, init: Partial<KeyboardEventInit>): InputEventKey {
  const event = new InputEventKey();

  event.keycode = init.key ?? '';
  event.physicalKeycode = init.code ?? '';
  event.keyLabel = init.key ?? '';
  event.ctrlPressed = init.ctrlKey ?? false;
  event.metaPressed = init.metaKey ?? false;
  event.shiftPressed = init.shiftKey ?? false;
  event.altPressed = init.altKey ?? false;
  editor2D.emitKeyDown(event);

  return event;
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('KeyBindingController - Control 触发链路', () => {
  it('当前文本框通过 DOM 执行编辑快捷键，并支持重绑定和释放', () => {
    const container = document.createElement('div');
    const canvas = document.createElement('canvas');
    const textarea = document.createElement('textarea');

    container.append(canvas, textarea);
    document.body.append(container);
    const editor2D = Object.assign(new TestEditor2D(), {
      ignoreInteraction: false,
      getEngine: () => ({ canvas }),
      getGizmoManager: () => ({ get: () => ({ textAreaElement: textarea }) }),
    });
    const controller = new KeyBindingController({
      editor2D: editor2D as unknown as Editor2D, commandService: makeCommandService().svc,
      store: new MemStore(), platformKey: 'ctrl',
    });
    const exit = vi.fn();
    const global = vi.fn();

    controller.register({ id: 'global.escape', combo: { key: 'escape' }, scope: 'global', handler: global });
    controller.register({ id: 'text.exit', combo: { key: 'escape' }, scope: 'editing', handler: exit });
    try {
      textarea.focus();
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

      textarea.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(true);
      expect(exit).toHaveBeenCalledOnce();
      expect(global).not.toHaveBeenCalled();
      controller.setKey('text.exit', { key: 'enter', ctrl: true });
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      expect(exit).toHaveBeenCalledTimes(2);
      controller.dispose();
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      expect(exit).toHaveBeenCalledTimes(2);
    } finally {
      controller.dispose();
      container.remove();
    }
  });

  it('命中注册组合 → 执行对应指令', () => {
    const { controller, editor2D, execute } = makeController();

    controller.register({ id: 'edit.delete', combo: { key: 'x' }, commandId: 'item.delete', args: { itemId: 'id-1' } });
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledWith('item.delete', { itemId: 'id-1' });
  });

  it('未命中 → 指令不执行', () => {
    const { controller, editor2D, execute } = makeController();

    controller.register({ id: 'edit.delete', combo: { key: 'x' }, commandId: 'item.delete', args: { itemId: 'id-1' } });
    fireKey(editor2D, { key: 'q' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('handler 命中（无 commandId）被调用', () => {
    const { controller, editor2D } = makeController();
    const handler = vi.fn();

    controller.register({ id: 'user.h', combo: { key: 'y' }, handler });
    fireKey(editor2D, { key: 'y' });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('disable 绑定后命中不再执行', () => {
    const { controller, editor2D, execute } = makeController();

    controller.register({ id: 'a', combo: { key: 'x' }, commandId: 'cmd' });
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledOnce();
    controller.disable('a');
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledOnce();
  });

  it('dispose 解订 keyDown：之后命中不再执行', () => {
    const { controller, editor2D, execute } = makeController();

    controller.register({ id: 'a', combo: { key: 'x' }, commandId: 'cmd' });
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledOnce();
    controller.dispose();
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledOnce();
  });

  it('dispose 重复调用安全（不抛错）', () => {
    const { controller } = makeController();

    expect(() => {
      controller.dispose(); controller.dispose();
    }).not.toThrow();
  });

  it('构造后 register 的绑定仍能被触发（listener 读实时 registry）', () => {
    const { controller, editor2D, execute } = makeController();

    // First fire once (without binding, no execution).
    fireKey(editor2D, { key: 'x' });
    expect(execute).not.toHaveBeenCalled();
    controller.register({ id: 'late', combo: { key: 'x' }, commandId: 'cmd' });
    fireKey(editor2D, { key: 'x' });
    expect(execute).toHaveBeenCalledOnce();
  });
});
