export type AutoLayoutScope = 'all' | 'selection'

export type AutoLayoutTarget = {
  ids?: string[];
  scope: AutoLayoutScope;
  selectedCount: number;
}

type AutoLayoutSelectionSource = {
  selection: {
    getSelectedIds: () => string[];
  };
  item: {
    toElementId: (instanceId: string) => string;
    getArtisItem: (elementId: string) => unknown;
  };
}

/** 多选时排版选中元素，未选或单选时排版全部元素。 */
export function resolveAutoLayoutTarget (artis: AutoLayoutSelectionSource): AutoLayoutTarget {
  const elementIds = [...new Set(
    artis.selection.getSelectedIds()
      .map(instanceId => artis.item.toElementId(instanceId))
      .filter(elementId => artis.item.getArtisItem(elementId) != null),
  )];

  if (elementIds.length <= 1) {
    return {
      scope: 'all',
      selectedCount: elementIds.length,
    };
  }

  return {
    ids: elementIds,
    scope: 'selection',
    selectedCount: elementIds.length,
  };
}
