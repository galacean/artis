import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishProjectEvent, subscribeProjectEvents } from './project-events';
import type { ProjectEvent } from './project-events';

class BroadcastChannelMock {
  static instance: BroadcastChannelMock;
  listener?: (event: MessageEvent<unknown>) => void;
  postMessage = vi.fn();

  constructor () {
    BroadcastChannelMock.instance = this;
  }

  addEventListener (_type: string, listener: (event: MessageEvent<unknown>) => void): void {
    this.listener = listener;
  }

  emit (data: unknown): void {
    this.listener?.({ data } as MessageEvent<unknown>);
  }
}

describe('project events', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('publishes local updates and receives events from other tabs', () => {
    vi.stubGlobal('BroadcastChannel', BroadcastChannelMock);
    const listener = vi.fn<(event: ProjectEvent) => void>();
    const unsubscribe = subscribeProjectEvents(listener);

    BroadcastChannelMock.instance.emit({ type: 'changed', projectId: 'project-1' });
    expect(listener).toHaveBeenCalledWith({ type: 'changed', projectId: 'project-1' });

    publishProjectEvent({ type: 'deleted', projectId: 'project-2' });
    expect(listener).toHaveBeenLastCalledWith({ type: 'deleted', projectId: 'project-2' });
    expect(BroadcastChannelMock.instance.postMessage).toHaveBeenCalledWith({ type: 'deleted', projectId: 'project-2' });

    unsubscribe();
  });
});
