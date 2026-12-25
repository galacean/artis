/**
 * ElementRegistry Identity Mapping Unit Test
 *
 * Coverage:
 * - Duplicate checking: assertUnique passes for unique IDs; conflicts throw DuplicateElementIdError with a retryable ID.
 * - The mapping supports registration/unregistration/clearing and maintains the state in both directions, and supports the `resolveVFXItem` callback injection.
 * - The `vfxItemId` is assigned by the Player and is separated from the element ID. After clearing, it allows for reconstruction of the mapping.
 */
import { it, expect, describe } from 'vitest';
import { ElementRegistry, DuplicateElementIdError, ElementRegistryErrorCode } from '../../../../src/core/element-registry';
import type { VFXItem } from '../../../../src/shared';

describe('ElementRegistry - register/unregister 双向映射（D3）', () => {
  it('register 后 vfxItemIdOf / elementIdOf 双向可查', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    expect(r.vfxItemIdOf('el-1')).toBe('vfx-1');
    expect(r.elementIdOf('vfx-1')).toBe('el-1');
    expect(r.has('el-1')).toBe(true);
    expect(r.size).toBe(1);
  });

  it('unregister 清除双向映射', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    r.unregister('el-1');
    expect(r.vfxItemIdOf('el-1')).toBeUndefined();
    expect(r.elementIdOf('vfx-1')).toBeUndefined();
    expect(r.has('el-1')).toBe(false);
    expect(r.size).toBe(0);
  });

  it('clear 清空所有映射（通用重置：摘除全部映射）', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-old');
    r.register('el-2', 'vfx-2');
    r.clear();
    expect(r.size).toBe(0);
    expect(r.vfxItemIdOf('el-1')).toBeUndefined();
  });

  it('clear 后可重新注册新映射（换实例场景：全新 VFXItem 的新 instanceId）', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-old');
    r.clear();
    r.register('el-1', 'vfx-new');
    expect(r.vfxItemIdOf('el-1')).toBe('vfx-new');
    expect(r.elementIdOf('vfx-new')).toBe('el-1');
    expect(r.elementIdOf('vfx-old')).toBeUndefined();
  });

  it('register 覆盖同 elementId 时清旧反向映射（无悬挂）', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-old');
    r.register('el-1', 'vfx-new');
    expect(r.vfxItemIdOf('el-1')).toBe('vfx-new');
    expect(r.elementIdOf('vfx-old')).toBeUndefined();
    expect(r.elementIdOf('vfx-new')).toBe('el-1');
  });

  it('register 把同一 vfxItemId 转给新元素时清除旧正向映射', () => {
    const r = new ElementRegistry();

    r.register('el-old', 'vfx-1');
    r.register('el-new', 'vfx-1');

    expect(r.vfxItemIdOf('el-old')).toBeUndefined();
    expect(r.vfxItemIdOf('el-new')).toBe('vfx-1');
    expect(r.elementIdOf('vfx-1')).toBe('el-new');
    expect(r.size).toBe(1);
  });

  it('unregister 未注册元素是 no-op，不抛错', () => {
    const r = new ElementRegistry();

    expect(() => r.unregister('not-exist')).not.toThrow();
  });

  it('getAll 返回只读映射快照', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    const all = r.getAll();

    expect(all.get('el-1')).toBe('vfx-1')
    ;(all as Map<string, string>).clear();
    expect(r.vfxItemIdOf('el-1')).toBe('vfx-1');
    expect(r.size).toBe(1);
  });
});

describe('ElementRegistry - assertUnique 查重（D1）', () => {
  it('未占用元素ID：assertUnique 正常通过', () => {
    const r = new ElementRegistry();

    expect(() => r.assertUnique('free-id')).not.toThrow();
  });

  it('已占用元素ID：抛 DuplicateElementIdError', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    expect(() => r.assertUnique('el-1')).toThrow(DuplicateElementIdError);
  });

  it('错误携带 conflictId 与可用的 suggestedId（不与现有元素ID 冲突）', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    let caught: DuplicateElementIdError | undefined;

    try {
      r.assertUnique('el-1');
    } catch (e) {
      caught = e as DuplicateElementIdError;
    }
    expect(caught).toBeInstanceOf(DuplicateElementIdError);
    expect(caught!.conflictId).toBe('el-1');
    expect(caught!.suggestedId).toBeTruthy();
    expect(caught!.suggestedId).not.toBe('el-1');
    expect(r.has(caught!.suggestedId)).toBe(false);
    expect(caught!.code).toBe(ElementRegistryErrorCode.DUPLICATE_ELEMENT_ID);
  });

  it('suggestedId 可用于重试注册（调用方决策，D1 不自动改名）', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    let suggested = '';

    try {
      r.assertUnique('el-1');
    } catch (e) {
      suggested = (e as DuplicateElementIdError).suggestedId;
    }
    expect(() => r.assertUnique(suggested)).not.toThrow();
    r.register(suggested, 'vfx-2');
    expect(r.vfxItemIdOf(suggested)).toBe('vfx-2');
  });

  it('注入 generateId mock 时 suggestedId 来自 mock', () => {
    const r = new ElementRegistry({ generateId: () => 'mock-guid' });

    r.register('el-1', 'vfx-1');
    try {
      r.assertUnique('el-1');
      throw new Error('should throw');
    } catch (e) {
      expect((e as DuplicateElementIdError).suggestedId).toBe('mock-guid');
    }
  });
});

describe('ElementRegistry - resolveVFXItem 翻译（D4 对外只见元素ID）', () => {
  it('未注入 resolveVfxItemById 时返回 undefined', () => {
    const r = new ElementRegistry();

    r.register('el-1', 'vfx-1');
    expect(r.resolveVFXItem('el-1')).toBeUndefined();
  });

  it('注入回调后：元素ID → vfxItemId → VFXItem', () => {
    const fakeVfxItem = { id: 'vfx-1' };
    const r = new ElementRegistry({
      resolveVfxItemById: vfxItemId => (vfxItemId === 'vfx-1' ? fakeVfxItem as unknown as VFXItem : undefined),
    });

    r.register('el-1', 'vfx-1');
    expect(r.resolveVFXItem('el-1')).toBe(fakeVfxItem);
    expect(r.resolveVFXItem('el-unknown')).toBeUndefined();
  });
});

describe('DuplicateElementIdError - 错误形态', () => {
  it('是 Error 子类，name 正确，message 含 conflict/suggested', () => {
    const err = new DuplicateElementIdError('conflict', 'suggested');

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(DuplicateElementIdError);
    expect(err.name).toBe('DuplicateElementIdError');
    expect(err.message).toContain('conflict');
    expect(err.message).toContain('suggested');
  });

  it('code/conflictId/suggestedId 字段正确', () => {
    const err = new DuplicateElementIdError('c', 's');

    expect(err.code).toBe(ElementRegistryErrorCode.DUPLICATE_ELEMENT_ID);
    expect(err.conflictId).toBe('c');
    expect(err.suggestedId).toBe('s');
  });
});
