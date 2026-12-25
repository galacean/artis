import { ArtisItemType } from '@galacean/artis';
import type { InitArtisData, ItemSchema } from '@galacean/artis';

export type ArtisDataFile = {
  name: string;
  data: InitArtisData;
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type SnapshotItem = ItemSchema & { id: string; loadError?: { resourceUrl?: string } };

function isSnapshotItem (entry: unknown): entry is SnapshotItem {
  return isRecord(entry) && typeof entry.id === 'string' && !!entry.id.trim()
    && Object.values(ArtisItemType).some(type => type === entry.type)
    && (entry.name === undefined || typeof entry.name === 'string') && isRecord(entry.property);
}

/** 完整快照的 parentId 和 children 必须互相对应，每个元素只能从根访问一次。 */
function hasValidHierarchy (items: SnapshotItem[]): boolean {
  const byId = new Map(items.map(item => [item.id, item]));

  if (byId.size !== items.length) { return false; }

  // 从根迭代遍历。孤立环、缺少父级或遗漏的子项均无法从根到达。
  const pending = items.filter(item => item.parentId === undefined);
  const visited = new Set<string>();

  while (pending.length) {
    const item = pending.pop()!;

    if (visited.has(item.id)) { return false; }
    visited.add(item.id);
    const children = 'children' in item.property ? item.property.children : undefined;
    const isContainer = item.type === ArtisItemType.GROUP || item.type === ArtisItemType.FRAME;

    if (!isContainer && children === undefined) { continue; }
    if ((!isContainer && item.type !== ArtisItemType.EFFECTS) || !Array.isArray(children)) { return false; }

    for (const id of children) {
      const child = byId.get(id);

      if (!child || child.parentId !== item.id) { return false; }
      pending.push(child);
    }
  }

  return visited.size === items.length;
}

/** 校验本地快照，避免用无法还原层级或标尺的数据替换当前编辑器。 */
export function isArtisData (value: unknown): value is InitArtisData {
  if (!isRecord(value) || !Array.isArray(value.items) || !value.items.every(isSnapshotItem)) {
    return false;
  }
  if (!hasValidHierarchy(value.items)) {
    return false;
  }
  const { ruler } = value;

  return ruler === undefined || (isRecord(ruler) && isRecord(ruler.origin) && isRecord(ruler.guides)
    && Number.isFinite(ruler.origin.x) && Number.isFinite(ruler.origin.y)
    && Array.isArray(ruler.guides.horizontal) && ruler.guides.horizontal.every(Number.isFinite)
    && Array.isArray(ruler.guides.vertical) && ruler.guides.vertical.every(Number.isFinite));
}

/** 远程 items.json 允许重复 ID，缺失的图片地址从资源加载错误中恢复。 */
export function parseItems (data: unknown, ids: Set<string>) {
  if (!isRecord(data) || !Array.isArray(data.items)) { throw new Error('JSON 缺少有效的 items 数组'); }
  const schemas: ItemSchema[] = [];

  for (const entry of data.items) {
    if (!isSnapshotItem(entry)) { throw new Error('items.json 包含无效的元素 ID、类型或属性'); }
    if (ids.has(entry.id)) { continue; }
    ids.add(entry.id);
    if (entry.type === ArtisItemType.SPRITE) {
      const image = entry.property.image || entry.loadError?.resourceUrl;

      if (typeof image !== 'string' || !image) { throw new Error(`图片 ${entry.id} 缺少有效地址`); }
      entry.property.image = image;
    }
    const { loadError: _error, ...schema } = entry;

    schemas.push(schema);
  }

  return { schemas, skipped: data.items.length - schemas.length };
}
