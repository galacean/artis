import { it, expect, describe } from 'vitest';
import { CommandMutationRecorder } from '../../../../src/core/command/command-mutation-recorder';

describe('CommandMutationRecorder', () => {
  it('按元素聚合并去重当前同步 transaction 的属性变化', () => {
    const recorder = new CommandMutationRecorder();

    const session = recorder.capture(() => {
      recorder.record({ type: 'item.property', itemId: 'a', propertyKeys: ['position'] });
      recorder.record({ type: 'item.property', itemId: 'a', propertyKeys: ['position', 'scale'] });
      recorder.record({ type: 'item.property', itemId: 'b', propertyKeys: ['width'] });
    });

    expect(session.synchronousMutations).toEqual([
      { type: 'item.property', itemId: 'a', propertyKeys: ['position', 'scale'] },
      { type: 'item.property', itemId: 'b', propertyKeys: ['width'] },
    ]);
  });

  it('显式 sink 持续收集 completion 前异步 mutation，并区分 deferred 集合', async () => {
    const recorder = new CommandMutationRecorder();
    let sink = recorder.captureSink();
    const session = recorder.capture(() => {
      sink = recorder.captureSink();
      recorder.record({ type: 'item.create', itemIds: ['a'] });
    });

    sink?.({ type: 'item.property', itemId: 'a', propertyKeys: ['image'] });
    sink?.({ type: 'scene.refresh' });

    await expect(session.complete()).resolves.toEqual({
      mutations: [
        { type: 'item.create', itemIds: ['a'] },
        { type: 'item.property', itemId: 'a', propertyKeys: ['image'] },
        { type: 'scene.refresh' },
      ],
      deferredMutations: [
        { type: 'item.property', itemId: 'a', propertyKeys: ['image'] },
        { type: 'scene.refresh' },
      ],
    });
  });

  it('忽略 transaction 外变化，并在异常后清理 transaction 状态', () => {
    const recorder = new CommandMutationRecorder();

    recorder.record({ type: 'item.property', itemId: 'outside', propertyKeys: ['position'] });

    expect(() => recorder.capture(() => {
      recorder.record({ type: 'item.property', itemId: 'failed', propertyKeys: ['scale'] });
      throw new Error('failed');
    })).toThrow('failed');

    const next = recorder.capture(() => {
      recorder.record({ type: 'item.property', itemId: 'next', propertyKeys: ['height'] });
    });

    expect(next.synchronousMutations).toEqual([
      { type: 'item.property', itemId: 'next', propertyKeys: ['height'] },
    ]);
  });
});
