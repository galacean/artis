/**
 * ItemCreateCommand unit test
 */
import { it, vi, expect, describe, beforeEach } from 'vitest';
import { ItemDiagnosticsService } from '../../../../../src/core/service/item/item-diagnostics-service';
import { ItemCreateCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ItemSchema, FrameItemSchema } from '../../../../../src/core/types';
import { ArtisItemType } from '../../../../../src/core/item';
import { FrameLayoutMode } from '../../../../../src/shared';

/**
 * Create a synchronous ItemService replacement that returns the real ID.
 * @param resolveId Parse the created ID from the service based on the schema.
 * @param resources Inject the exit point for resource tasks and error states.
 */
function createMockItemService (
  resolveId: (schema: ItemSchema) => string = s => s.id!,
  resources?: { resourcePromise?: Promise<void>; loadError?: Error | null },
) {
  const diagnostics = new ItemDiagnosticsService();

  return {
    withFailureSink: diagnostics.withFailureSink.bind(diagnostics),
    createItemCore: vi.fn<ItemService['createItemCore']>((schema: ItemSchema) => {
      const sink = diagnostics.captureFailureSink();
      const id = resolveId(schema);
      const resourcePromise = resources?.resourcePromise?.then(() => {
        if (resources.loadError) {
          sink?.({ error: resources.loadError, itemId: id, resource: {} });
        }
      });

      return { id, resourcePromise };
    }),
    removeItem: vi.fn(),
    updateTextItemBox: vi.fn(),
    // By default, allow all IDs to enable individual use cases to control the creation result.
    assertElementIdUnique: vi.fn(),
    getLoadError: vi.fn(/** Query the error state of the element after the resource failure converges. */ (id: string) => (id === 'sprite-1' ? resources?.loadError ?? null : null)),
    emitError: vi.fn(),
  };
}

/**
 * Replace the concise replacement with ItemService.
 * @param mock ItemService Mock Implementation
 */
function asItemService (mock: object): ItemService {
  return mock as unknown as ItemService;
}

/**
 * Construct a free layout frame schema.
 * @param id optional schema seed ID.
 */
function createFrameSchema (id?: string): FrameItemSchema {
  return {
    type: ArtisItemType.FRAME,
    id,
    property: {
      width: 200,
      height: 200,
      position: [0, 0],
      layoutMode: FrameLayoutMode.FREE,
      children: [],
    },
  };
}

describe('ItemCreateCommand', () => {
  let itemService: ReturnType<typeof createMockItemService>;

  beforeEach(() => {
    itemService = createMockItemService();
  });

  it('未指定 id 时应预生成种子 id（schema 层）', () => {
    const command = new ItemCreateCommand({
      schemas: createFrameSchema(),
      itemService: asItemService(itemService),
    });

    command.execute();
    // The seed ID is generated during the constructor phase, and passed to `createItemCore`. The real ID is returned by `createItemCore`.
    expect(command.createdIds).toHaveLength(1);
    expect(command.createdIds[0]).toBeTruthy();
  });

  it('execute 同步捕获 createItemCore 返回的真实 id（Artis 风格：=种子 id）', () => {
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('frame-fixed'),
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    expect(command.createdIds).toEqual(['frame-fixed']);
  });

  it('execute 同步捕获 instanceId 基准 id（SceneArtis 风格：≠种子 id）', () => {
    // createItemCore returns a fixed instanceId (simulating SceneArtis id that follows the instanceId).
    itemService = createMockItemService(() => 'instance-xyz');
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('schema-seed'),
      itemService: asItemService(itemService),
    });

    command.execute();

    // Seed id is used only for assertUnique preflight and parameters; the real id is the captured instanceId.
    expect(command.createdIds).toEqual(['instance-xyz']);
  });

  it('undo 用最近一次捕获的真实 id 删除', () => {
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('frame-1'),
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    expect(itemService.removeItem).toHaveBeenCalledWith('frame-1');
    const removeArg = itemService.removeItem.mock.calls[0][0];

    expect(removeArg).toBe('frame-1');
    // The anchor point is deleted synchronously, capturing the string id, not a Promise (createItemCore returns a synchronous item).
    expect(removeArg).not.toBeInstanceOf(Promise);
  });

  it('批量创建时 undo 应逆序删除全部元素（用各自真实 id）', () => {
    const command = new ItemCreateCommand({
      schemas: [createFrameSchema('frame-1'), createFrameSchema('frame-2'), createFrameSchema('frame-3')],
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    const removeOrder = itemService.removeItem.mock.calls.map(call => call[0]);

    expect(removeOrder).toEqual(['frame-3', 'frame-2', 'frame-1']);
  });

  it('批量创建中途失败时应逆序回滚已创建元素并清空结果', () => {
    const error = new Error('create frame-3 failed');

    itemService.createItemCore
      .mockReturnValueOnce({ id: 'frame-1' })
      .mockReturnValueOnce({ id: 'frame-2' })
      .mockImplementationOnce(() => {
        throw error;
      });
    const command = new ItemCreateCommand({
      schemas: [createFrameSchema('frame-1'), createFrameSchema('frame-2'), createFrameSchema('frame-3')],
      itemService: asItemService(itemService),
    });

    expect(() => command.execute()).toThrow(error);

    expect(itemService.removeItem.mock.calls.map(call => call[0])).toEqual(['frame-2', 'frame-1']);
    expect(command.createdIds).toEqual([]);
    expect(command.resourcePromises).toEqual([]);
  });

  it('构造后应冻结嵌套 schema，且 service 修改入参不影响 redo', () => {
    const original = createFrameSchema('frame-stable');

    original.property.children = ['child-a'];
    const receivedSchemas: ItemSchema[] = [];

    itemService.createItemCore.mockImplementation((schema: ItemSchema) => {
      receivedSchemas.push(structuredClone(schema));
      if (schema.type === ArtisItemType.FRAME) {
        schema.property.children.push('service-mutated');
      }

      return { id: schema.id! };
    });
    const command = new ItemCreateCommand({
      schemas: original,
      itemService: asItemService(itemService),
    });

    original.property.children.push('caller-mutated');
    command.execute();
    command.undo();
    itemService.createItemCore.mockClear();
    command.redo();

    expect(receivedSchemas[1]).toEqual(expect.objectContaining({
      property: expect.objectContaining({ children: ['child-a'] }),
    }));
  });

  it('redo 同步重捕真实 id（SceneArtis 风格：instanceId 变化后链不断）', () => {
    // Simulate SceneArtis: Each call to `createItemCore` returns a new `instanceId`.
    let seq = 0;

    itemService = createMockItemService(() => `inst-${++seq}`);
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('seed'),
      itemService: asItemService(itemService),
    });

    command.execute();
    const idAfterExecute = command.createdIds[0];

    command.undo();
    itemService.removeItem.mockClear();
    itemService.createItemCore.mockClear();
    command.redo();
    const idAfterRedo = command.createdIds[0];

    // Redo captures a new instanceId (≠ execute captures the value).
    expect(idAfterRedo).not.toBe(idAfterExecute);
    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    // The new ID captured by redo for the subsequent undo is deleted without disrupting the chain.
    command.undo();
    expect(itemService.removeItem).toHaveBeenCalledWith(idAfterRedo);
  });

  it('指定 id 时 createItemCore 收到该种子 id', () => {
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('frame-fixed'),
      itemService: asItemService(itemService),
    });

    command.execute();

    const schema = itemService.createItemCore.mock.calls[0][0];

    expect(schema.id).toBe('frame-fixed');
  });

  it('构造期深拷贝输入，并通过 schemas getter 返回隔离快照', () => {
    const input = createFrameSchema('frame-fixed');
    const command = new ItemCreateCommand({ schemas: input, itemService: asItemService(itemService) })

    ;(input.property as { children: string[] }).children.push('external');
    const first = command.schemas

    ;(first[0].property as { children: string[] }).children.push('getter-mutation');

    expect((command.schemas[0].property as { children: string[] }).children).toEqual([]);
  });

  it('空 schemas 不进入 History', () => {
    const command = new ItemCreateCommand({ schemas: [], itemService: asItemService(itemService) });

    command.execute();
    expect(command.isHistorical).toBe(false);
    expect(itemService.createItemCore).not.toHaveBeenCalled();
  });

  it('serializeReplay 只包含纯数据 schemas', () => {
    const command = new ItemCreateCommand({ schemas: createFrameSchema('frame-fixed'), itemService: asItemService(itemService) });

    expect(command.serializeReplay()).toEqual({
      args: { schemas: [createFrameSchema('frame-fixed')] },
      replayable: true,
    });
  });
});

describe('ItemCreateCommand · Text 拖拽中实时创建', () => {
  it('Text 拖拽更新排版宽度和中心点，不重复 createItemCore', () => {
    const itemService = createMockItemService();
    const initialSchema: ItemSchema = {
      type: ArtisItemType.TEXT,
      id: 'text-live',
      property: {
        width: 60,
        height: 60,
        position: [130, 120],
        text: '请输入文本',
        fontSize: 40,
        fontFamily: 'sans-serif',
        lineHeight: 48,
        color: [0, 0, 0, 1],
      },
    };
    const command = new ItemCreateCommand({
      schemas: initialSchema,
      itemService: asItemService(itemService),
    });

    command.execute();
    command.updateInteractive({
      ...initialSchema,
      property: { ...initialSchema.property, width: 140, position: [170, 120] },
    });

    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
    expect(itemService.updateTextItemBox).toHaveBeenCalledWith('text-live', [170, 120], 140);

    command.undo();
    itemService.createItemCore.mockClear();
    command.redo();
    expect(itemService.createItemCore).toHaveBeenCalledWith(expect.objectContaining({
      property: expect.objectContaining({ width: 140, position: [170, 120] }),
    }));
  });
});

/**
 * Returns { id, resourcePromise? } from createItemCore: EFFECTS/SPRITE/VIDEO/FRAME with resource promise.
 * TEXT/GROUP/GENERATOR/CARD is undefined. The execute/redo command synchronously collects non-empty promises, exposing them to the upper-level facade.
 * Ensure that the interface is completed after the resource is ready. Still need to synchronize to capture the ID, so that the interface can be returned immediately.
 */
describe('ItemCreateCommand · resourcePromises 回流（M3）', () => {
  /**
   * Construct an ItemService replacement that can control the real ID and resource task separately.
   * @param resolveId Parse the created ID from the service based on the schema.
   * @param resourceFor Return a resource task based on the schema and creation sequence.
   */
  function createMockItemServiceWithResource (
    resolveId: (schema: ItemSchema) => string = s => s.id!,
    resourceFor: (schema: ItemSchema, index: number) => Promise<void> | undefined = () => undefined,
  ) {
    let idx = -1;

    return {
      createItemCore: vi.fn((schema: ItemSchema) => {
        idx += 1;

        return { id: resolveId(schema), resourcePromise: resourceFor(schema, idx) };
      }),
      removeItem: vi.fn(),
      assertElementIdUnique: vi.fn(),
      emitError: vi.fn(),
    };
  }

  it('execute 收集 createItemCore 返回的非空 resourcePromise（undefined 过滤）', () => {
    const p0 = Promise.resolve();
    const p2 = Promise.resolve();
    const itemService = createMockItemServiceWithResource(
      s => s.id!,
      (_schema, i) => (i === 0 ? p0 : i === 2 ? p2 : undefined),  // The element at index 1 does not have resources.
    );
    const command = new ItemCreateCommand({
      schemas: [createFrameSchema('a'), createFrameSchema('b'), createFrameSchema('c')],
      itemService: asItemService(itemService),
    });

    command.execute();

    // Filter the middle item's undefined resourcePromise; collect only the 2 nonempty promises in creation order.
    expect(command.resourcePromises).toEqual([p0, p2]);
  });

  it('completion 聚合最近一次 execute 的全部资源任务', async () => {
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const first = new Promise<void>(resolve => {
      resolveFirst = resolve;
    });
    const second = new Promise<void>(resolve => {
      resolveSecond = resolve;
    });
    const itemService = createMockItemServiceWithResource(
      schema => schema.id!,
      (_schema, index) => index === 0 ? first : second,
    );
    const command = new ItemCreateCommand({
      schemas: [createFrameSchema('a'), createFrameSchema('b')],
      itemService: asItemService(itemService),
    });

    command.execute();
    let completed = false;

    void command.completion.then(() => {
      completed = true;
    });

    resolveFirst();
    await Promise.resolve();
    expect(completed).toBe(false);
    resolveSecond();
    await command.completion;
    expect(completed).toBe(true);
  });

  it('createItemCore 均无 resourcePromise 时 resourcePromises 为空（TEXT/GROUP/GENERATOR/CARD 语义）', () => {
    const itemService = createMockItemServiceWithResource();
    const command = new ItemCreateCommand({
      schemas: [createFrameSchema('a'), createFrameSchema('b')],
      itemService: asItemService(itemService),
    });

    command.execute();

    expect(command.resourcePromises).toEqual([]);
  });

  it('resourcePromises getter 返回副本（外部 mutate 不影响内部）', () => {
    const p = Promise.resolve();
    const itemService = createMockItemServiceWithResource(s => s.id!, () => p);
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('a'),
      itemService: asItemService(itemService),
    });

    command.execute();
    const snapshot = command.resourcePromises;

    expect(snapshot).toHaveLength(1);
    snapshot.push(Promise.resolve());

    // The internal part is not polluted by external pushes.
    expect(command.resourcePromises).toHaveLength(1);
  });

  it('redo 清空旧 resourcePromises 并重捕新 promise（维系新 promise 链）', () => {
    let seq = 0;
    const itemService = createMockItemServiceWithResource(
      () => `id-${++seq}`,
      () => Promise.resolve(),
    );
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('seed'),
      itemService: asItemService(itemService),
    });

    command.execute();
    const firstPromises = command.resourcePromises;

    expect(firstPromises).toHaveLength(1);

    itemService.createItemCore.mockClear();
    command.redo();
    const redoPromises = command.resourcePromises;

    expect(redoPromises).toHaveLength(1);
    // recreate generates a new promise instance (different from `execute` which captures the exception).
    expect(redoPromises[0]).not.toBe(firstPromises[0]);
    expect(itemService.createItemCore).toHaveBeenCalledTimes(1);
  });

  it('undo 不消费 resourcePromises（仅按 createdIds 删除，资源 promise 不阻断撤销）', () => {
    const p = Promise.resolve();
    const itemService = createMockItemServiceWithResource(s => s.id!, () => p);
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('f1'),
      itemService: asItemService(itemService),
    });

    command.execute();
    command.undo();

    // Unsubscribe by ID on a synchronous capture without awaiting or consuming resourcePromise.
    expect(itemService.removeItem).toHaveBeenCalledWith('f1');
    expect(command.resourcePromises).toHaveLength(1);
  });

  it('resourcePromise 异步失败会回流 error 事件，同时保留 rejection 给 await 调用方', async () => {
    const original = new Error('frame resource failed');
    const promise = Promise.reject(original);
    const itemService = createMockItemServiceWithResource(s => s.id!, () => promise);
    const command = new ItemCreateCommand({
      schemas: createFrameSchema('f1'),
      itemService: asItemService(itemService),
    });

    command.execute();

    await expect(command.resourcePromises[0]).rejects.toBe(original);
    expect(itemService.emitError).toHaveBeenCalledWith(original, 'resource-load', { commandId: 'item.create' });
  });
});

/**
 * ItemCreateCommand computes stable topological buildOrder from container (GROUP/FRAME) property.children references during construction,
 * execute/redo create in buildOrder, placing containers after their children; _createdIds are still filled in input order,
 * Ensure that `createdIds` corresponds to each item in the `schemas` parameter. The cycle dependency between parent and child entities is not resolved during the execution of `execute`.
 */
describe('ItemCreateCommand · 批量拓扑序（D9）', () => {
  /**
   * Construct a group schema that references a specified child element.
   * @param id group ID。
   * @param children List of child element IDs.
   */
  function createGroupSchema (id: string, children: string[]): ItemSchema {
    return {
      type: ArtisItemType.GROUP,
      id,
      property: { children },
    };
  }

  /**
   * Construct a frame schema that references a specified child element.
   * @param id frame ID。
   * @param children List of child element IDs.
   */
  function createFrameSchemaWithChildren (id: string, children: string[]): ItemSchema {
    return {
      type: ArtisItemType.FRAME,
      id,
      property: {
        width: 200,
        height: 200,
        position: [0, 0],
        layoutMode: FrameLayoutMode.FREE,
        children,
      },
    };
  }

  /**
   * Construct the sprite schema.
   * @param id sprite ID。
   */
  function createSpriteSchema (id: string): ItemSchema {
    return {
      type: ArtisItemType.SPRITE,
      id,
      property: { width: 100, height: 100, position: [0, 0] },
    };
  }

  /**
   * Convert the creation call to a type sequence that is easier to assert.
   * @param calls The `createItemCore` function receives a list of schemas.
   */
  function buildOrderTypes (calls: ItemSchema[]): string[] {
    return calls.map(s => s.type === ArtisItemType.SPRITE ? 'sprite'
      : s.type === ArtisItemType.GROUP ? 'group'
        : s.type === ArtisItemType.FRAME ? 'frame' : s.type);
  }

  it('单层 frame + 叶子：叶子先于 frame 创建，createdIds 与输入逐项对应', () => {
    const itemService = createMockItemService();
    // Input order intentionally places frame at the front (violating topology), and the verification command layer corrects.
    const command = new ItemCreateCommand({
      schemas: [
        createFrameSchemaWithChildren('frame-1', ['sprite-1']),
        createSpriteSchema('sprite-1'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrder = itemService.createItemCore.mock.calls.map(c => c[0]);

    expect(buildOrderTypes(callOrder)).toEqual(['sprite', 'frame']);
    // createdIds are re-filled in the order of input, with `frame-1` before `sprite-1`.
    expect(command.createdIds).toEqual(['frame-1', 'sprite-1']);
  });

  it('单层 group + 叶子：叶子先于 group 创建', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        createGroupSchema('grp', ['leaf-a', 'leaf-b']),
        createSpriteSchema('leaf-a'),
        createSpriteSchema('leaf-b'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrder = itemService.createItemCore.mock.calls.map(c => c[0]);

    expect(buildOrderTypes(callOrder)).toEqual(['sprite', 'sprite', 'group']);
    expect(command.createdIds).toEqual(['grp', 'leaf-a', 'leaf-b']);
  });

  it('嵌套 group 套 group：内层 group 先于外层 group', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        createGroupSchema('outer', ['inner']),      // The outer layer depends on inner.
        createGroupSchema('inner', ['leaf']),        // Inner layer depends on leaf.
        createSpriteSchema('leaf'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrderIds = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    // The hierarchy order is: leaf → inner → outer.
    expect(callOrderIds).toEqual(['leaf', 'inner', 'outer']);
    // createdIds is created in the order of outer, inner, leaf.
    expect(command.createdIds).toEqual(['outer', 'inner', 'leaf']);
  });

  it('嵌套 frame 套 group：group 先于 frame（group 含其叶子）', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        createFrameSchemaWithChildren('frame', ['group']),
        createGroupSchema('group', ['leaf']),
        createSpriteSchema('leaf'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrderIds = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    // The hierarchy order is: leaf → group → frame.
    expect(callOrderIds).toEqual(['leaf', 'group', 'frame']);
    expect(command.createdIds).toEqual(['frame', 'group', 'leaf']);
  });

  it('嵌套 frame 套 frame：内层 frame 先于外层 frame', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        createFrameSchemaWithChildren('outer-frame', ['inner-frame']),
        createFrameSchemaWithChildren('inner-frame', ['leaf']),
        createSpriteSchema('leaf'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrderIds = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    expect(callOrderIds).toEqual(['leaf', 'inner-frame', 'outer-frame']);
    expect(command.createdIds).toEqual(['outer-frame', 'inner-frame', 'leaf']);
  });

  it('平铺叶子无父子关系时执行顺序与输入相对顺序一致（稳定排序）', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        createSpriteSchema('s1'),
        createSpriteSchema('s2'),
        createSpriteSchema('s3'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrderIds = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    // No dependencies, in original order
    expect(callOrderIds).toEqual(['s1', 's2', 's3']);
    expect(command.createdIds).toEqual(['s1', 's2', 's3']);
  });

  it('children 含批次外 id 时忽略该依赖（不误判、不改批次内顺序）', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: [
        // frame should reference 'external' (existing elements outside the batch) + 's2' (existing elements within the batch); 'external' should be ignored.
        createFrameSchemaWithChildren('frame', ['external', 's2']),
        createSpriteSchema('s2'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();

    const callOrderIds = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    // Depend only on s2: s2 → frame; ignore external.
    expect(callOrderIds).toEqual(['s2', 'frame']);
    expect(command.createdIds).toEqual(['frame', 's2']);
  });

  it('循环依赖构造期抛错且 execute 从未调用（无副作用）', () => {
    const itemService = createMockItemService();

    expect(() => new ItemCreateCommand({
      schemas: [
        createGroupSchema('a', ['b']),
        createGroupSchema('b', ['a']),
      ],
      itemService: asItemService(itemService),
    })).toThrow();

    // The construction period failed, the execute method is not running, and there is no residual data in store/player.
    expect(itemService.createItemCore).not.toHaveBeenCalled();
    expect(itemService.removeItem).not.toHaveBeenCalled();
  });

  it('redo 按拓扑序重捕 id，createdIds 仍与输入逐项对应（维系 undo 链）', () => {
    // SceneArtis style: Each call to createItemCore returns a new instanceId.
    let seq = 0;
    const itemService = createMockItemService(() => `inst-${++seq}`);
    const command = new ItemCreateCommand({
      schemas: [
        createFrameSchemaWithChildren('frame', ['leaf']),
        createSpriteSchema('leaf'),
      ],
      itemService: asItemService(itemService),
    });

    command.execute();
    const idsAfterExecute = [...command.createdIds];

    // Input order alignment
    expect(idsAfterExecute).toHaveLength(2);

    itemService.createItemCore.mockClear();
    command.redo();
    // redo, maintaining the order by leaf before frame.
    const redoCallOrder = itemService.createItemCore.mock.calls.map(c => (c[0]).id);

    expect(redoCallOrder).toEqual(['leaf', 'frame']);
    // createdIds still match input order and contain fresh instanceId values, different from those captured by execute.
    const idsAfterRedo = command.createdIds;

    expect(idsAfterRedo).toHaveLength(2);
    expect(idsAfterRedo[0]).not.toBe(idsAfterExecute[0]);
  });

  it('重放载荷只包含 JSON-safe schema，不泄漏 ItemService 实例', () => {
    const itemService = createMockItemService();
    const command = new ItemCreateCommand({
      schemas: createSpriteSchema('sprite'),
      itemService: asItemService(itemService),
    });

    const replay = command.serializeReplay();

    expect(replay.replayable).toBe(true);
    expect(replay.args).toEqual({ schemas: [expect.objectContaining({ id: 'sprite' })] });
    expect(replay.args).not.toHaveProperty('itemService');
    expect(() => JSON.stringify(replay.args)).not.toThrow();
  });

  it('资源任务 resolve 失败（如图片 403）时 completion 仍 resolve，resourceFailures 一次读全', async () => {
    const failure = Object.assign(new Error('Load image fail: https://cdn/403.png'), {
      resourceUrl: 'https://cdn/403.png',
      status: 403,
      statusText: 'Forbidden',
    });
    const loadErrorService = createMockItemService(s => s.id!, {
      resourcePromise: Promise.resolve(),
      loadError: failure,
    });
    const command = new ItemCreateCommand({
      schemas: createSpriteSchema('sprite-1'),
      itemService: asItemService(loadErrorService),
    });

    command.execute();
    await expect(command.completion).resolves.toBeUndefined();

    expect(command.resourceFailures).toEqual([{ id: 'sprite-1', error: failure }]);
    expect(command.failure).toMatchObject({
      error: failure,
      code: 'resource-load-failed',
      stage: 'resource-load',
      itemId: 'sprite-1',
      resourceUrl: 'https://cdn/403.png',
      status: 403,
      statusText: 'Forbidden',
    });
    expect(command.failures).toEqual([command.failure]);
    expect(loadErrorService.emitError).not.toHaveBeenCalled();
  });

  it('资源任务 rejection 时失败同时进入 resourceFailures 与 artis.error 通知', async () => {
    const failure = new Error('frame scene failed');
    const rejectService = createMockItemService(s => s.id!, {
      resourcePromise: Promise.reject(failure),
    });
    const command = new ItemCreateCommand({
      schemas: createSpriteSchema('sprite-1'),
      itemService: asItemService(rejectService),
    });

    command.execute();
    await expect(command.completion).rejects.toBe(failure);

    expect(command.resourceFailures).toEqual([{ id: 'sprite-1', error: failure }]);
    expect(command.failure).toMatchObject({
      error: failure,
      code: 'resource-load-failed',
      stage: 'resource-load',
      itemId: 'sprite-1',
    });
    expect(rejectService.emitError).toHaveBeenCalledWith(failure, 'resource-load', { commandId: 'item.create' });
  });

  it('资源全部成功时 resourceFailures 为空', async () => {
    const okService = createMockItemService(s => s.id!, {
      resourcePromise: Promise.resolve(),
      loadError: null,
    });
    const command = new ItemCreateCommand({
      schemas: createSpriteSchema('sprite-1'),
      itemService: asItemService(okService),
    });

    command.execute();
    await command.completion;

    expect(command.resourceFailures).toEqual([]);
  });
});
