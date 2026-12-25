import { WorkspaceError } from '@galacean/artis-workspace';

type Slot<T> = {
  opening?: { provider: string | undefined; task: Promise<T> };
  stopping?: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  users: number;
  retire?: () => Promise<boolean>;
};

/** Coordinates starts and idle stops only. Storage and run ownership belong to the host. */
export class RuntimeLifecycle<T> {
  private readonly slots = new Map<string, Slot<T>>();
  private closed = false;

  constructor(private readonly idleMs = 15 * 60_000) {}

  private slot(key: string): Slot<T> {
    if (this.closed) { throw new WorkspaceError('HOST_CLOSED', '工作区服务已关闭。', 503); }
    const slot = this.slots.get(key) ?? { users: 0 };

    this.slots.set(key, slot);

    return slot;
  }

  async open(key: string, provider: string | undefined, start: () => Promise<T>, retire: () => Promise<boolean>): Promise<T> {
    const slot = this.slot(key);

    if (slot.stopping) {
      await slot.stopping;

      return this.open(key, provider, start, retire);
    }
    if (slot.opening) {
      if (slot.opening.provider === provider) { return slot.opening.task; }
      // A different provider needs its own validation.
      await slot.opening.task.catch(() => undefined);

      return this.open(key, provider, start, retire);
    }
    clearTimeout(slot.timer);
    const task = start();

    slot.opening = { provider, task };
    slot.retire = retire;
    try { return await task; } finally {
      slot.opening = undefined;
      this.touch(key);
    }
  }

  async retain(key: string): Promise<() => void> {
    const slot = this.slot(key);

    slot.users++;
    clearTimeout(slot.timer);
    const release = () => {
      slot.users--;
      this.touch(key);
    };

    try {
      await slot.stopping;
      await slot.opening?.task;

      return release;
    } catch (error) {
      release();
      throw error;
    }
  }

  touch(key: string): void {
    const slot = this.slots.get(key);

    if (!slot || this.closed || slot.opening || slot.stopping || slot.users) { return; }
    clearTimeout(slot.timer);
    if (!slot.retire) {
      this.slots.delete(key);

      return;
    }
    if (this.idleMs <= 0) { return; }
    slot.timer = setTimeout(() => {
      // Wait for an in-flight stop before handing out another connection.
      const retire = slot.retire!;

      slot.stopping = retire().then(stopped => {
        if (stopped) { slot.retire = undefined; }
      }).catch(() => { /* Retry on the next idle interval if a provider is unavailable. */ }).finally(() => {
        slot.stopping = undefined;
        this.touch(key);
      });
    }, this.idleMs);
    slot.timer.unref();
  }

  async forget(key: string): Promise<void> {
    const slot = this.slots.get(key);

    if (!slot) { return; }
    clearTimeout(slot.timer);
    this.slots.delete(key);
    await Promise.allSettled([slot.opening?.task, slot.stopping]);
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.all([...this.slots.keys()].map(key => this.forget(key)));
  }
}
