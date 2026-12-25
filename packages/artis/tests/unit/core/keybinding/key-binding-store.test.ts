// @vitest-environment jsdom
/**
 * Test for LocalStorageKeyBindingStore - Multiple profile persistence
 */
import { it, expect, describe, beforeEach } from 'vitest';
import { LocalStorageKeyBindingStore } from '../../../../src/core/keybinding/key-binding-store';
import type { ProfileEntries } from '../../../../src/core/keybinding/types';

beforeEach(() => {
  localStorage.clear();
});

const entries: ProfileEntries = {
  'item.delete': { combo: { key: 'x' }, disabled: true },
  'edit.undo': { combo: { key: 'z', ctrl: true } },
};

describe('LocalStorageKeyBindingStore - profile 增删查', () => {
  it('saveProfile 后 loadAll / listProfiles 可见', () => {
    const store = new LocalStorageKeyBindingStore();

    store.saveProfile('default', entries);
    expect(store.listProfiles()).toContain('default');
    expect(store.loadAll().default).toEqual(entries);
  });

  it('saveProfile 空条目等于删除该 profile', () => {
    const store = new LocalStorageKeyBindingStore();

    store.saveProfile('default', entries);
    store.saveProfile('default', {});
    expect(store.listProfiles()).not.toContain('default');
  });

  it('deleteProfile 拒绝删除 default', () => {
    const store = new LocalStorageKeyBindingStore();

    store.saveProfile('default', entries);
    store.deleteProfile('default');
    expect(store.loadAll().default).toEqual(entries);
  });

  it('deleteProfile 删除非 default profile', () => {
    const store = new LocalStorageKeyBindingStore();

    store.saveProfile('mac-default', entries);
    store.deleteProfile('mac-default');
    expect(store.listProfiles()).not.toContain('mac-default');
  });
});

describe('LocalStorageKeyBindingStore - activeProfile 持久化', () => {
  it('默认 active 为 default', () => {
    const store = new LocalStorageKeyBindingStore();

    expect(store.getActiveProfile()).toBe('default');
  });

  it('setActiveProfile 后新实例回读一致', () => {
    const store = new LocalStorageKeyBindingStore();

    store.setActiveProfile('mac-default');
    expect(store.getActiveProfile()).toBe('mac-default');
    const again = new LocalStorageKeyBindingStore();

    expect(again.getActiveProfile()).toBe('mac-default');
  });

  it('删除当前 active profile 后回退 default', () => {
    const store = new LocalStorageKeyBindingStore();

    store.saveProfile('temp', entries);
    store.setActiveProfile('temp');
    store.deleteProfile('temp');
    expect(store.getActiveProfile()).toBe('default');
  });
});
