import * as Y from 'yjs';
import { createAppTransport } from '../../shared/api/service-connection';
import { translate as t, LocalizedError } from '../../shared/i18n';
import { COMMITTED_ORIGIN, decodeUpdate, encodeUpdate, REMOTE_ORIGIN } from './collaboration-document';

export type ConnectionState = { connected: boolean; ready: boolean; pending: boolean; peers: number; version?: number; contentHash?: string | null; error?: string };

/** HTTP/SSE transport is independent of the Artis binding and file projections. */
export class CollaborationConnection {
  private readonly events: { close(): void };
  private readonly transport = createAppTransport();
  private readonly abort = new AbortController();
  private pending: Uint8Array[] = [];
  private sending = false;
  private disposed = false;
  private retry?: ReturnType<typeof setTimeout>;
  private readonly waiters = new Set<() => void>();
  private state: ConnectionState = { connected: false, ready: false, pending: false, peers: 0 };

  constructor (private readonly doc: Y.Doc, private readonly url: string, private readonly onState: (state: ConnectionState) => void, private readonly isOwnCommit: (mutationId: string) => boolean = () => false) {
    doc.on('update', this.onUpdate);
    this.events = this.transport.events(`${url}/events`, { onMessage: data => {
      try {
        const message = JSON.parse(data) as { type: string; update?: string; peers?: number; version?: number; contentHash?: string | null; mutationId?: string };

        if (message.update) {
          Y.applyUpdate(doc, decodeUpdate(message.update), message.mutationId && this.isOwnCommit(message.mutationId) ? COMMITTED_ORIGIN : REMOTE_ORIGIN);
          if (message.version !== undefined) {
            this.state = { ...this.state, version: message.version, contentHash: message.contentHash };
          }
        }
        if (message.type === 'sync') {
          this.state = { ...this.state, connected: true, ready: true, error: undefined };
          // Reconcile unsent local changes after reconnect; duplicate updates are idempotent.
          this.pending.push(Y.encodeStateAsUpdate(doc));
          void this.flush();
        }
        if (message.type === 'presence') {
          this.state = { ...this.state, peers: message.peers ?? 0 };
        }
        this.notify();
      } catch (error) {
        this.state = { ...this.state, error: error instanceof Error ? error.message : t('collaboration:collaborationConnection.unableToReadSharedCanvas') };
        this.notify();
      }
    }, onError: () => {
      this.state = { ...this.state, connected: false }; this.notify();
    } });
  }

  private readonly onUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === REMOTE_ORIGIN || origin === COMMITTED_ORIGIN || this.disposed) {
      return;
    }
    this.pending.push(update);
    this.notify();
    void this.flush();
  };

  private async flush (): Promise<void> {
    if (this.sending || this.disposed || !this.state.connected || this.pending.length === 0) {
      return;
    }
    this.sending = true;
    const batch = Y.mergeUpdates(this.pending.splice(0));

    this.notify();
    try {
      const response = await this.transport.fetch(`${this.url}/updates`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ update: encodeUpdate(batch) }), signal: this.abort.signal,
      });

      if (!response.ok) {
        throw new LocalizedError('collaboration:collaborationConnection.synchronizationFailed', { value1: response.status });
      }
      this.state = { ...this.state, error: undefined };
    } catch (error) {
      if (!this.disposed) {
        this.pending.unshift(batch);
        this.state = { ...this.state, error: error instanceof Error ? error.message : t('collaboration:collaborationConnection.synchronizationFailed2') };
        this.retry = setTimeout(() => {
          this.retry = undefined; void this.flush();
        }, 1500);
      }
    } finally {
      this.sending = false;
      if (!this.disposed) {
        this.notify();
        if (!this.retry && this.pending.length > 0) {
          void this.flush();
        }
      }
    }
  }

  private notify (): void {
    this.onState({ ...this.state, pending: this.sending || this.pending.length > 0 });
    for (const check of this.waiters) {
      check();
    }
  }

  waitForIdle (timeoutMs = 30000): Promise<void> {
    return new Promise((resolve, reject) => {
      const finish = (error?: Error): void => {
        clearTimeout(timer); this.waiters.delete(check);
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };
      const check = (): void => {
        if (this.disposed) {
          finish(new LocalizedError('collaboration:collaborationConnection.collaborationConnectionHasBeenClosed'));
        } else if (this.state.ready && this.state.connected && !this.sending && this.pending.length === 0) {
          finish();
        }
      };
      const timer = setTimeout(() => finish(new LocalizedError('collaboration:collaborationConnection.sharedCanvasHasNotBeenSavedWait')), timeoutMs);

      this.waiters.add(check); check();
    });
  }

  async synchronize (): Promise<void> {
    const response = await this.transport.fetch(`${this.url}/state`, { signal: this.abort.signal });

    if (!response.ok) {
      throw new LocalizedError('collaboration:collaborationConnection.unableToReadSharedCanvas2', { value1: response.status });
    }
    const state = await response.json() as { update: string; version: number; contentHash: string | null };

    Y.applyUpdate(this.doc, decodeUpdate(state.update), REMOTE_ORIGIN);
    this.state = { ...this.state, version: state.version, contentHash: state.contentHash };
    this.notify();
  }

  destroy (): void {
    this.disposed = true;
    clearTimeout(this.retry);
    this.abort.abort();
    this.events.close();
    this.doc.off('update', this.onUpdate);
    for (const check of this.waiters) {
      check();
    }
  }
}
