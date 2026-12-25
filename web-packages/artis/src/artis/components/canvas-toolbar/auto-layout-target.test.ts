import { describe, expect, it } from 'vitest';
import { resolveAutoLayoutTarget } from './auto-layout-target';

function createSelectionSource (
  selectedIds: string[],
  elementIds: Record<string, string> = {},
  existingIds: string[] = selectedIds.map(id => elementIds[id] ?? id),
) {
  const existingIdSet = new Set(existingIds);

  return {
    selection: {
      getSelectedIds: () => selectedIds,
    },
    item: {
      toElementId: (instanceId: string) => elementIds[instanceId] ?? instanceId,
      getArtisItem: (elementId: string) => existingIdSet.has(elementId) ? { id: elementId } : undefined,
    },
  };
}

describe('resolveAutoLayoutTarget', () => {
  it('未选中元素时排版全部元素', () => {
    expect(resolveAutoLayoutTarget(createSelectionSource([]))).toEqual({
      scope: 'all',
      selectedCount: 0,
    });
  });

  it('只选中一个元素时排版全部元素', () => {
    expect(resolveAutoLayoutTarget(createSelectionSource(['instance-a'], {
      'instance-a': 'element-a',
    }))).toEqual({
      scope: 'all',
      selectedCount: 1,
    });
  });

  it('选中多个元素时只排版对应元素', () => {
    expect(resolveAutoLayoutTarget(createSelectionSource(
      ['instance-a', 'instance-b'],
      {
        'instance-a': 'element-a',
        'instance-b': 'element-b',
      },
    ))).toEqual({
      ids: ['element-a', 'element-b'],
      scope: 'selection',
      selectedCount: 2,
    });
  });

  it('忽略失效选中项，并按唯一元素数量判断排版范围', () => {
    expect(resolveAutoLayoutTarget(createSelectionSource(
      ['instance-a', 'instance-a-copy', 'stale-instance'],
      {
        'instance-a': 'element-a',
        'instance-a-copy': 'element-a',
        'stale-instance': 'missing-element',
      },
      ['element-a'],
    ))).toEqual({
      scope: 'all',
      selectedCount: 1,
    });
  });
});
