// @vitest-environment jsdom
/**
 * KeyBindingRegistry unit tests - registration/resolve conflicts/errors/resolve conflicts/profile
 */
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest';
import {
  KeyBindingRegistry,
  DuplicateComboError,
  MissingKeyBindingError,
  isInTextEditingContext,
} from '../../../../src/core/keybinding/key-binding-registry';
import type { CommandService } from '../../../../src/core/command';
import type { KeyCombo, ProfileEntries, KeyBindingStore, StoredProfileMap } from '../../../../src/core/keybinding/types';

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

/** Build a CommandService stub recording execute calls only. */
function makeCommandService (): { svc: CommandService; execute: ReturnType<typeof vi.fn> } {
  const execute = vi.fn();

  return { svc: { execute } as unknown as CommandService, execute };
}

/**
 * Construct a key registry using the specified persistence layer and platform-specific modifiers.
 *
 * @param store - Stores the controlled keyboard keys in a controllable layer for the browser.
 * @param platformKey - The current platform is mapped to the universal `ctrl` modifier key.
 */
function makeRegistry (store = new MemStore(), platformKey: 'ctrl' | 'meta' = 'ctrl') {
  const { svc, execute } = makeCommandService();
  const registry = new KeyBindingRegistry({ store, commandService: svc, platformKey });

  return { registry, execute, store };
}

/**
 * Construct an event listener for the `keydown` event to match key positions.
 *
 * @param init - Initialize the event initialization parameters with the default key value.
 */
function kbe (init: Partial<KeyboardEventInit>): KeyboardEvent {
  return new KeyboardEvent('keydown', { key: '', ...init });
}

const ESC: KeyCombo = { key: 'escape' };

beforeEach(() => {
  document.body.replaceChildren();
});
afterEach(() => {
  document.body.replaceChildren();
});

describe('KeyBindingRegistry - register + resolve', () => {
  it('commandId 命中 → execute 透传 args（单参对象）', () => {
    const { registry, execute } = makeRegistry();

    registry.register({ id: 'mock.delete', combo: { key: 'x' }, commandId: 'item.delete', args: { itemId: 'id-1' } });
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);
    expect(execute).toHaveBeenCalledWith('item.delete', { itemId: 'id-1' });
  });

  it('handler 命中（无 commandId）', () => {
    const { registry } = makeRegistry();
    const handler = vi.fn();

    registry.register({ id: 'mock.h', combo: { key: 'y' }, handler });
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('未命中返回 false，不执行', () => {
    const { registry, execute } = makeRegistry();

    registry.register({ id: 'mock.delete', combo: { key: 'x' }, commandId: 'item.delete', args: { itemId: 'id-1' } });
    expect(registry.resolve(kbe({ key: 'q' }))).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });

  it('同 id 覆盖允许（combo 未被占）', () => {
    const { registry, execute } = makeRegistry();

    registry.register({ id: 'mock.delete', combo: { key: 'x' }, commandId: 'cmd.a' });
    registry.register({ id: 'mock.delete', combo: { key: 'y' }, commandId: 'cmd.b' });
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);
    expect(execute).toHaveBeenCalledWith('cmd.b', {});
  });
});

describe('KeyBindingRegistry - 冲突报错（决策⑤）', () => {
  it('同 combo 同 scope 被其它 id 占用 → 抛 DuplicateComboError', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'a', combo: { key: 'x', ctrl: true }, commandId: 'cmd.a' });
    expect(() => registry.register({ id: 'b', combo: { key: 'x', ctrl: true }, commandId: 'cmd.b' }))
      .toThrow(DuplicateComboError);
  });

  it('不同 scope 同 combo 共存不报错（ESC 双态）', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'state.exit', combo: ESC, scope: 'global', handler: vi.fn() });
    expect(() => registry.register({ id: 'text.exit', combo: ESC, scope: 'editing', handler: vi.fn() })).not.toThrow();
  });

  it('setKey 改到被占 combo → 抛错；原键不变', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'a', combo: { key: 'x' }, commandId: 'cmd.a' });
    registry.register({ id: 'b', combo: { key: 'y' }, commandId: 'cmd.b' });
    expect(() => registry.setKey('b', { key: 'x' })).toThrow(DuplicateComboError);
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);
  });
});

describe('KeyBindingRegistry - ESC 双态 + 文本编辑态门', () => {
  it('非文本态：ESC 命中 global（退到 move）', () => {
    const { registry } = makeRegistry();
    const toMove = vi.fn();

    registry.register({ id: 'state.exitToMove', combo: ESC, scope: 'global', handler: toMove });
    registry.register({ id: 'text.exit', combo: ESC, scope: 'editing', handler: vi.fn() });
    expect(isInTextEditingContext()).toBeFalsy();
    expect(registry.resolve(kbe({ key: 'Escape' }))).toBe(true);
    expect(toMove).toHaveBeenCalledOnce();
  });

  it('文本编辑态：global 跳过，editing 放行（退出文本编辑）', () => {
    const { registry } = makeRegistry();
    const toMove = vi.fn();
    const exitText = vi.fn();

    registry.register({ id: 'state.exitToMove', combo: ESC, scope: 'global', handler: toMove });
    registry.register({ id: 'text.exit', combo: ESC, scope: 'editing', handler: exitText });

    const ta = document.createElement('textarea');

    document.body.appendChild(ta);
    ta.focus();
    expect(isInTextEditingContext()).toBe(true);

    expect(registry.resolve(kbe({ key: 'Escape' }))).toBe(true);
    expect(exitText).toHaveBeenCalledOnce();
    expect(toMove).not.toHaveBeenCalled();
  });

  it('文本编辑态：其它 global 绑定（如 Cmd+Z）跳过，留给浏览器', () => {
    const { registry } = makeRegistry();
    const undo = vi.fn();

    registry.register({ id: 'edit.undo', combo: { key: 'z', ctrl: true }, handler: undo });
    const ta = document.createElement('textarea');

    document.body.appendChild(ta);
    ta.focus();
    expect(registry.resolve(kbe({ key: 'z', ctrlKey: true }))).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });
});

describe('KeyBindingRegistry - enable/disable/pauseAll', () => {
  it('disable 后该绑定不触发；enable 恢复', () => {
    const { registry, execute } = makeRegistry();

    registry.register({ id: 'mock.delete', combo: { key: 'x' }, commandId: 'cmd' });
    registry.disable('mock.delete');
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(false);
    registry.enable('mock.delete');
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);
    expect(execute).toHaveBeenCalledOnce();
  });

  it('pauseAll 全局暂停；resumeAll 恢复', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.delete', combo: { key: 'x' }, commandId: 'cmd' });
    registry.pauseAll();
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(false);
    registry.resumeAll();
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);
  });
});

describe('KeyBindingRegistry - unregister/resetKey', () => {
  it('unregister builtin 降级为 disable（getAll 仍在但 enabled=false）', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.builtin', combo: { key: 'x' }, commandId: 'cmd', builtin: true });
    registry.unregister('mock.builtin');
    const all = registry.getAll();

    expect(all.find(b => b.id === 'mock.builtin')?.enabled).toBe(false);
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(false);
  });

  it('unregister 非 builtin 真删', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.user', combo: { key: 'x' }, commandId: 'cmd' });
    registry.unregister('mock.user');
    expect(registry.getAll().find(b => b.id === 'mock.user')).toBeUndefined();
  });

  it('resetKey builtin 还原默认 combo 并清 override', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.builtin', combo: { key: 'x' }, commandId: 'cmd', builtin: true });
    registry.setKey('mock.builtin', { key: 'y' });
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);
    registry.resetKey('mock.builtin');
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(false);
  });

  it('resetKey 非 builtin 抛错', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.user', combo: { key: 'x' }, commandId: 'cmd' });
    expect(() => registry.resetKey('mock.user')).toThrow(MissingKeyBindingError);
  });
});

describe('KeyBindingRegistry - profile', () => {
  it('saveProfile 把当前 override 存为新 profile；switchProfile 应用', () => {
    const { registry, store } = makeRegistry();

    registry.register({ id: 'mock.builtin', combo: { key: 'x' }, commandId: 'cmd', builtin: true });
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);

    registry.switchProfile('preset-y');
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);

    registry.setKey('mock.builtin', { key: 'y' });
    registry.saveProfile('preset-y');
    expect(store.loadAll()['preset-y']?.['mock.builtin']?.combo).toEqual({ key: 'y' });
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);

    registry.switchProfile('default');
    expect(registry.resolve(kbe({ key: 'x' }))).toBe(true);
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(false);

    registry.switchProfile('preset-y');
    expect(registry.resolve(kbe({ key: 'y' }))).toBe(true);
  });

  it('getProfiles 至少含 default', () => {
    const { registry } = makeRegistry();

    expect(registry.getProfiles()).toContain('default');
  });

  it('deleteProfile 拒绝删除 default', () => {
    const { registry } = makeRegistry();

    registry.deleteProfile('default');
    expect(registry.getProfiles()).toContain('default');
  });

  it('deleteProfile 非 default 后 getProfiles 不含', () => {
    const { registry } = makeRegistry();

    registry.register({ id: 'mock.builtin', combo: { key: 'x' }, commandId: 'cmd', builtin: true });
    registry.setKey('mock.builtin', { key: 'y' });
    registry.saveProfile('temp');
    registry.deleteProfile('temp');
    expect(registry.getProfiles()).not.toContain('temp');
  });
});
