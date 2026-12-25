import { describe,expect,it,vi } from 'vitest';
import { trackEventSubscriptions } from '../../../src/artis/track-event-subscriptions';
import { EventEmitter } from '../../../src/shared';

describe('public event disposal', () => {
  it('同时解绑 on 和 once，并阻止释放后的新订阅', () => {
    const emitter = new EventEmitter<{ update: [number]; done: [] }>();
    const dispose = trackEventSubscriptions(emitter);
    const callback = vi.fn();

    emitter.on('update', callback);
    emitter.once('done', callback);
    emitter.emit('update', 3);
    expect(callback).toHaveBeenCalledWith(3);
    callback.mockClear();
    dispose();
    dispose();
    emitter.on('update', callback);
    emitter.once('done', callback);
    emitter.emit('update', 4);
    emitter.emit('done');
    expect(callback).not.toHaveBeenCalled();
    expect(emitter.getListeners('update')).toEqual([]);
    expect(emitter.getListeners('done')).toEqual([]);
  });

  it('保留手动取消与 once 一次性语义，且每个实例独立清理', () => {
    const first = new EventEmitter<{ event: [] }>();
    const second = new EventEmitter<{ event: [] }>();
    const dispose = trackEventSubscriptions(first);
    const offCallback = vi.fn();
    const onceCallback = vi.fn();
    const otherCallback = vi.fn();

    first.on('event', offCallback)();
    first.once('event', onceCallback);
    second.on('event', otherCallback);
    first.emit('event');
    first.emit('event');
    dispose();
    second.emit('event');
    expect(offCallback).not.toHaveBeenCalled();
    expect(onceCallback).toHaveBeenCalledOnce();
    expect(otherCallback).toHaveBeenCalledOnce();
  });
});
