import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasExportResult, CanvasRenderResult } from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';

type Kind = 'command' | 'render' | 'export';
type Pending<T> = { resolve(result: T): void; reject(error: Error): void };
const failures: Record<Kind, { code: string; message: string }> = {
  command: { code: 'AWAITING_COMMAND_RESULT_TIMEOUT', message: '画布指令长时间没有收到回执，本次会话已自动结束以避免卡住。请重新发送消息让助手继续。' },
  render: { code: 'CANVAS_RENDER_TIMEOUT', message: '画布截图长时间没有返回，本次会话已结束。' },
  export: { code: 'CANVAS_EXPORT_TIMEOUT', message: '画布导出长时间没有返回，本次会话已结束。' },
};

/** RunService owns authoritative commits; this object owns only pending requests and their lifetime. */
export class CanvasRequests {
  readonly renders = new Map<string, Pending<CanvasRenderResult>>();
  readonly exports = new Map<string, Pending<CanvasExportResult>>();
  readonly proposals = new Map<string, Pending<CanvasCommandResult> & { runId: string }>();
  readonly canceledProposals = new Set<string>();
  readonly active = new Set<string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly expire: (runId: string, code: string, message: string) => Promise<unknown>) {}

  arm(kind: Kind, runId: string, timeoutMs: number): void {
    this.clear(kind, runId);
    const key = `${kind}:${runId}`;
    const timer = setTimeout(() => {
      if (!this.timers.delete(key)) { return; }
      const failure = failures[kind];

      void this.expire(runId, failure.code, failure.message).catch(() => undefined);
    }, timeoutMs);

    timer.unref?.();
    this.timers.set(key, timer);
  }

  clear(kind: Kind, runId: string): void {
    const key = `${kind}:${runId}`;

    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
  }

  finish(runId: string): void {
    for (const kind of ['command', 'render', 'export'] as const) { this.clear(kind, runId); }
    this.active.delete(runId);
    for (const [id, pending] of this.renders) {
      if (id.startsWith(`render-${runId}-`)) {
        pending.reject(new HTTPError(409, 'RUN_TERMINAL', 'Canvas render run ended before a result arrived.'));
        this.renders.delete(id);
      }
    }
    for (const [id, pending] of this.exports) {
      if (id.startsWith(`export-${runId}-`)) {
        pending.reject(new HTTPError(409, 'RUN_TERMINAL', 'Canvas export run ended before a result arrived.'));
        this.exports.delete(id);
      }
    }
    for (const [id, pending] of this.proposals) {
      if (pending.runId === runId) {
        pending.reject(new HTTPError(409, 'RUN_TERMINAL', 'Canvas proposal run ended before a result arrived.'));
        this.proposals.delete(id);
      }
    }
    for (const id of this.canceledProposals) { if (id.startsWith(`mcp-${runId}-`)) { this.canceledProposals.delete(id); } }
  }
}
