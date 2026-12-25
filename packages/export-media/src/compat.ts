import type { Player as GalaceanPlayer } from '@galacean/effects';

/** @internal */
export type Player = GalaceanPlayer

/**
 * @internal
 * The lightweight event dispatcher used by the exporter.
 */
export class EventEmitter<T extends Record<string, unknown[]>> {
  /** Collection of event listeners that are bucketed by event names, with each listener signature matching the event payload. */
  private listeners: { [K in keyof T]?: Set<(...args: T[K]) => void> } = {};
  /**
   * Register a listener for a specified event.
   * @param event Event name
   * @param listener Event listener
   */
  on<K extends keyof T> (event: K, listener: (...args: T[K]) => void) {
    let set = this.listeners[event];

    if (!set) {
      this.listeners[event] = set = new Set();
    } set.add(listener);

    return this;
  }
  /**
   * Remove the listener for the specified event.
   * @param event Event name
   * @param listener Remove the listener
   */
  off<K extends keyof T> (event: K, listener: (...args: T[K]) => void) {
    this.listeners[event]?.delete(listener);

    return this;
  }
  /**
   * @internal
   * Send arguments to every listener for the event; only Exporter publishes events internally.
   * @param event Event name
   * @param args Event parameters
   */
  emit<K extends keyof T> (event: K, ...args: T[K]) {
    this.listeners[event]?.forEach(listener => {
      listener(...args);
    });

    return this;
  }
  /**
   * Returns a snapshot of the current listener for the specified event.
   * @param event Event name
   */
  getListeners<K extends keyof T> (event: K) {
    return [...(this.listeners[event] ?? [])];
  }
}
