import type { EventEmitter } from '../shared';

/**
 * @internal
 * Record the event names involved in public subscriptions, and bind/unbind them uniformly through the Effects' public API.
 * The `once()` will also invoke `on()`, and no need to retain the listener reference after unsubscribing.
 * @param emitter Public Event Bus of the Current Instance
 * @returns Idempotent Event Cleanup Function
 */
export function trackEventSubscriptions<T extends Record<string, unknown[]>> (
  emitter: Pick<EventEmitter<T>, 'on' | 'off' | 'getListeners'>,
): () => void {
  const events = new Set<keyof T & string>();
  const subscribe = emitter.on;
  let disposed = false;

  emitter.on = (event, listener, options) => {
    if (disposed) {
      return () => { /* Instances that have been released no longer accept subscriptions. */ };
    }
    events.add(event);

    return subscribe(event, listener, options);
  };

  return () => {
    if (disposed) {
      return;
    }
    disposed = true;
    for (const event of events) {
      for (const listener of [...emitter.getListeners(event)]) {
        emitter.off(event, listener);
      }
    }
    events.clear();
  };
}
