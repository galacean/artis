import { describe,expect,it } from 'vitest';
import { GroupItem,SpriteItem } from '../../../../../src/core/item';
import { ItemQueryService } from '../../../../../src/core/service/item/item-query-service';

function createQuery () {
  const parent = new GroupItem({ id: 'group', name: 'group' });
  const first = new SpriteItem({ id: 'first', name: 'first', parentId: parent.id, property: { image: 'first.png' } });
  const second = new SpriteItem({ id: 'second', name: 'second', property: { image: 'second.png' } });
  const store = { items: [first, second] };

  return { query: new ItemQueryService(store), store, first, second };
}

describe('ItemQueryService domain queries', () => {
  it('按 ID 返回当前模型，替换 Store 后不会返回旧元素', () => {
    const { query, store, first, second } = createQuery();

    expect(query.getArtisItem('first')).toBe(first);
    store.items = [second];
    expect(query.getArtisItem('first')).toBeUndefined();
    expect(query.getArtisItem('second')).toBe(second);
  });

  it('单元素默认去掉父级，批量默认保留父级', () => {
    const { query } = createQuery();

    expect(query.getItemSchema('first')?.parentId).toBeUndefined();
    expect(query.getItemSchema('first', true)?.parentId).toBe('group');
    expect(query.getItemSchemas()[0].parentId).toBe('group');
    expect(query.getItemSchemas(undefined, false)[0].parentId).toBeUndefined();
  });

  it('按请求顺序返回 Schema，跳过缺失 ID 并支持空输入', () => {
    const { query } = createQuery();

    expect(query.getItemSchemas(['second', 'missing', 'first']).map(item => item.id)).toEqual(['second', 'first']);
    expect(query.getItemSchemas([])).toEqual([]);
    expect(query.getItemSchema('missing')).toBeUndefined();
  });

  it('返回的 Schema 可独立编辑，不改写 Store 模型', () => {
    const { query, first } = createQuery();
    const schema = query.getItemSchema('first')!;

    schema.name = 'changed';
    schema.property.position![0] = 999;
    expect(first.name).toBe('first');
    expect(first.property.position[0]).toBe(0);
  });
});
