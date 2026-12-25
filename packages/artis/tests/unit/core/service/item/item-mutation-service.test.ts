import { describe,expect,it,vi } from 'vitest';
import { SpriteItem } from '../../../../../src/core/item';
import { ItemMutationService } from '../../../../../src/core/service/item/item-mutation-service';

describe('ItemMutationService', () => {
  it('深拷贝快照，比较真实的属性、父级与扩展变化', () => {
    const item = new SpriteItem({ id: 'sprite', name: 'sprite' });
    const service = new ItemMutationService({ store: { items: [item] } as never });
    const sink = vi.fn();
    const before = service.snapshotItemMutations(['sprite']);

    item.property.position[0] = 50;
    item.parentId = 'frame';
    item.setExtension('changed', true);
    service.recordItemMutationDiff(before, sink);
    expect(before.get('sprite')?.property.position).toEqual([0, 0]);
    expect(sink).toHaveBeenCalledWith({
      type: 'item.property', itemId: 'sprite', propertyKeys: ['position', 'parentId', 'extension'],
    });
  });

  it('异步 mutation 使用捕获的命令出口，不串入后续命令', () => {
    const service = new ItemMutationService({ store: { items: [] } as never });
    const first = vi.fn();
    const second = vi.fn();

    service.setMutationRecorder({ record: first, capture: () => first });
    const captured = service.captureMutationSink();

    service.setMutationRecorder({ record: second, capture: () => second });
    service.recordItemPropertyMutation('sprite', ['image'], captured);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    service.setMutationRecorder(undefined);
    expect(service.captureMutationSink()).toBeUndefined();
  });
});
