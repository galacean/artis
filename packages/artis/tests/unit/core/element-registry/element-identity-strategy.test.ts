/**
 * ElementIdentityStrategy unit tests
 *
 * Implement two identity policies.
 * - RegistryIdentityStrategy (Artis): resolveItemId returns schemaId; delegate mapping/duplicate checks to registry.
 * - IdentityStrategy(SceneArtis): resolveItemId returns instanceId, mapping/duplicate check is empty.
 */
import { it, vi, expect, describe } from 'vitest';
import type { VFXItem } from '../../../../src/shared';
import { ElementRegistry, IdentityStrategy, DuplicateElementIdError, RegistryIdentityStrategy } from '../../../../src/core';

/**
 * Build a VFXItem stub exposing only the runtime instance ID.
 *
 * @param instanceId - Player's runtime instance ID.
 */
function createMockVfxItem (instanceId: string): VFXItem {
  return { getInstanceId: () => instanceId } as unknown as VFXItem;
}

describe('RegistryIdentityStrategy', () => {
  it('resolveItemId 返 schemaId（与 instanceId 分离）', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());
    const vfxItem = createMockVfxItem('inst-1');

    expect(strategy.resolveItemId('schema-id', vfxItem)).toBe('schema-id');
    expect(strategy.resolveItemId('schema-id', vfxItem)).not.toBe('inst-1');
  });

  it('registerMapping / vfxItemIdOf / elementIdOf 走 registry 双向映射', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());

    strategy.registerMapping('el-a', 'vfx-1');

    expect(strategy.vfxItemIdOf('el-a')).toBe('vfx-1');
    expect(strategy.elementIdOf('vfx-1')).toBe('el-a');
    expect(strategy.vfxItemIdOf('unknown')).toBeUndefined();
  });

  it('unregister 清除映射', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());

    strategy.registerMapping('el-a', 'vfx-1');
    strategy.unregister('el-a');

    expect(strategy.vfxItemIdOf('el-a')).toBeUndefined();
    expect(strategy.elementIdOf('vfx-1')).toBeUndefined();
  });

  it('assertUnique 未占用放行，占用抛 DuplicateElementIdError', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());

    expect(() => strategy.assertUnique('el-a')).not.toThrow();

    strategy.registerMapping('el-a', 'vfx-1');
    try {
      strategy.assertUnique('el-a');
      throw new Error('should throw');
    } catch (e) {
      expect(e).toBeInstanceOf(DuplicateElementIdError);
      expect((e as DuplicateElementIdError).conflictId).toBe('el-a');
      expect((e as DuplicateElementIdError).suggestedId).toBeTruthy();
    }
  });

  it('clear 清空全部映射', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());

    strategy.registerMapping('el-a', 'vfx-1');
    strategy.registerMapping('el-b', 'vfx-2');
    strategy.clear();

    expect(strategy.vfxItemIdOf('el-a')).toBeUndefined();
    expect(strategy.vfxItemIdOf('el-b')).toBeUndefined();
  });
});

describe('IdentityStrategy (SceneArtis)', () => {
  it('resolveItemId 返 instanceId（id 跟随 instanceId）', () => {
    const strategy = new IdentityStrategy();
    const vfxItem = createMockVfxItem('inst-xyz');

    expect(strategy.resolveItemId('schema-seed', vfxItem)).toBe('inst-xyz');
    expect(strategy.resolveItemId('schema-seed', vfxItem)).not.toBe('schema-seed');
  });

  it('vfxItemIdOf / elementIdOf 返原值（identity，无映射）', () => {
    const strategy = new IdentityStrategy();

    expect(strategy.vfxItemIdOf('inst-1')).toBe('inst-1');
    expect(strategy.elementIdOf('inst-1')).toBe('inst-1');
    expect(strategy.vfxItemIdOf('any-id')).toBe('any-id');
  });

  it('registerMapping / unregister / assertUnique / clear 全空转无副作用', () => {
    const strategy = new IdentityStrategy();
    const gen = vi.fn(() => 'unused');

    expect(() => strategy.registerMapping('el', 'vfx')).not.toThrow();
    expect(() => strategy.unregister('el')).not.toThrow();
    expect(() => strategy.assertUnique('el')).not.toThrow();
    expect(() => strategy.assertUnique('el')).not.toThrow();
    expect(() => strategy.clear()).not.toThrow();
    void gen;

    expect(strategy.vfxItemIdOf('el')).toBe('el');
  });

  it('createItem 路径 resolveItemId 使 id===vfxItemId===instanceId 自洽', () => {
    const strategy = new IdentityStrategy();
    const instanceId = 'player-allocated-guid';
    const vfxItem = createMockVfxItem(instanceId);

    const vfxItemId = vfxItem.getInstanceId();
    const itemId = strategy.resolveItemId('schema-seed', vfxItem);

    strategy.registerMapping(itemId, vfxItemId);

    expect(itemId).toBe(instanceId);
    expect(vfxItemId).toBe(instanceId);
    expect(strategy.vfxItemIdOf(itemId)).toBe(instanceId);
  });
});

describe('两策略对比：findPlayerItemById 翻译自洽性', () => {
  it('Artis：未注册元素 vfxItemIdOf 返 undefined，调用方兜底原值', () => {
    const strategy = new RegistryIdentityStrategy(new ElementRegistry());
    const id = 'el-not-registered';
    const lookupKey = strategy.vfxItemIdOf(id) ?? id;

    expect(lookupKey).toBe(id);
  });

  it('SceneArtis：vfxItemIdOf 返原值，fallback 永远命中', () => {
    const strategy = new IdentityStrategy();
    const id = 'inst-anything';
    const lookupKey = strategy.vfxItemIdOf(id) ?? id;

    expect(lookupKey).toBe(id);
  });
});
