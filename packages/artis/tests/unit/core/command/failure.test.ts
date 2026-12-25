import { describe, expect, it, vi } from 'vitest';
import { combineCommandCompletions, CommandFailureSlot, createFailureRecorder, getReportedCommandFailure, getReportedFailure, SKIP_FAILURE_REPORT, trackCommandCompletion } from '../../../../src/core/command/failure';
import type { CommandFailureInfo } from '../../../../src/core/command/types';
import { ItemDiagnosticsService } from '../../../../src/core/service/item/item-diagnostics-service';

describe('failure · 记录器与上报协议', () => {
  it('同一错误对象按 itemId 幂等合并,不产生重复条目', () => {
    const failures: CommandFailureInfo[] = [];
    const recorder = createFailureRecorder(failures);
    const error = new Error('load failed');

    recorder.record(error, { itemId: 'a', stage: 'resource-load' });
    recorder.record(error, { itemId: 'a' });

    expect(failures).toHaveLength(1);
  });

  it('新记录携带 itemId 时补全未知归因条目并保留 reported 标记', () => {
    const failures: CommandFailureInfo[] = [];
    const recorder = createFailureRecorder(failures);
    const error = new Error('load failed');

    recorder.record(error, { stage: 'resource-load' }, true);
    recorder.record(error, { itemId: 'b', stage: 'resource-load' });

    expect(failures).toHaveLength(1);
    expect(failures[0].itemId).toBe('b');
    expect(getReportedFailure(recorder, error)).toBe(true);
  });

  it('trackCommandCompletion 普通回调标记 reported,SKIP 哨兵保留命令观察通道的上报权', async () => {
    const failure = new Error('boom');

    const plain = trackCommandCompletion(Promise.reject(failure), createFailureRecorder(), {}, () => undefined);
    const skipped = trackCommandCompletion(Promise.reject(failure), createFailureRecorder(), {}, () => SKIP_FAILURE_REPORT);

    await Promise.allSettled([plain, skipped]);
    await expect(plain).rejects.toBe(failure);
    await expect(skipped).rejects.toBe(failure);
    expect(getReportedCommandFailure(plain, failure)).toBe(true);
    expect(getReportedCommandFailure(skipped, failure)).toBeUndefined();
  });

  it('trackCommandCompletion 的 report 回调抛错不改写原始 rejection', async () => {
    const failure = new Error('original');
    const completion = trackCommandCompletion(Promise.reject(failure), createFailureRecorder(), {}, () => {
      throw new Error('emitter down');
    });

    await expect(completion).rejects.toBe(failure);
  });

  it('recorder 汇出的失败 getContext 以错误对象优先、命令上下文兜底', () => {
    const failures: CommandFailureInfo[] = [];
    const { record } = createFailureRecorder(failures);
    const enriched = Object.assign(new Error('cdn boom'), { status: 403, resourceUrl: 'https://cdn/a.png' });

    const detail = record(enriched, { stage: 'resource-load', itemId: 'x', resourceUrl: 'https://fallback' });

    expect(detail.status).toBe(403);
    expect(detail.resourceUrl).toBe('https://cdn/a.png');
    expect(detail.itemId).toBe('x');
  });

  it.each(['raw rejection', undefined, null, 404])('原始拒绝值 %s 与规范化 Error 共用记录，补全 itemId 后仍可去重', async reason => {
    const recorder = createFailureRecorder();
    const normalized = new Error(String(reason));

    recorder.record(reason, {}, true, normalized);
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- Regress deduplication and passthrough when the resource layer rejects a non-Error value.
    const completion = trackCommandCompletion(Promise.reject(reason), recorder, { itemId: 'frame' });

    await expect(completion).rejects.toBe(reason);
    expect(recorder.failures).toEqual([{ error: normalized, itemId: 'frame' }]);
    expect(getReportedCommandFailure(completion, reason)).toBe(true);
    expect(getReportedFailure(recorder, normalized)).toBe(true);
  });

  it('相同字符串用于不同元素或重试时仍保留独立失败', () => {
    const recorder = createFailureRecorder();
    const retry = createFailureRecorder();

    recorder.record('failure', { itemId: 'a' }, true);
    recorder.record('failure', { itemId: 'b' }, true);
    retry.record('failure', { itemId: 'a' });
    expect(recorder.failures.map(failure => failure.itemId)).toEqual(['a', 'b']);
    expect(getReportedFailure(retry, 'failure')).toBeUndefined();
  });

  it('结构化拒绝值保留 HTTP 与命令上下文，重复观察不增加条目或替换原 rejection', async () => {
    const reason = {
      message: 'Forbidden', status: 403, statusText: 'Forbidden',
      resourceUrl: 'original.png', requestUrl: 'preview.png', code: 'cdn-denied', itemId: 'sprite', assetType: 'image',
    };
    const recorder = createFailureRecorder();
    const detail = recorder.record(reason, { itemId: 'fallback', status: 404 }, true);
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- Upstream may reject a structured response object directly.
    const completion = trackCommandCompletion(Promise.reject(reason), recorder);
    const { message, ...fields } = reason;

    await expect(completion).rejects.toBe(reason);
    expect(detail).toMatchObject({ ...fields, error: { message } });
    expect(recorder.failures).toEqual([detail]);
    expect(getReportedCommandFailure(completion, reason)).toBe(true);
  });

  it('嵌套聚合 completion 在子命令切换阶段后仍关联原始失败', async () => {
    const slot = new CommandFailureSlot();
    const recorder = slot.reset();
    const error = new Error('failed');
    const child = trackCommandCompletion(Promise.reject(error), recorder);
    const nested = combineCommandCompletions([combineCommandCompletions([child])]);

    slot.reset();
    recorder.record(error, {}, true);
    await expect(nested).rejects.toBe(error);
    expect(slot.failures).toEqual([]);
    expect(getReportedCommandFailure(nested, error)).toBe(true);
  });

  it.each([false, true])('聚合任务只读取实际首个拒绝任务的上报状态，即使其他任务使用同一 Error；reported=%s', async reported => {
    const error = new Error('shared reason');
    const first = createFailureRecorder();
    const second = createFailureRecorder();

    first.record(error, {}, reported ? true : undefined);
    second.record(error, {}, reported ? undefined : true);
    const completion = combineCommandCompletions([
      trackCommandCompletion(Promise.reject(error), first),
      trackCommandCompletion(Promise.reject(error), second),
    ]);

    await expect(completion).rejects.toBe(error);
    expect(getReportedCommandFailure(completion, error)).toBe(reported ? true : undefined);
  });

  it('观察通道仍可复用尚未回收的错误快照', () => {
    const error = new Error('failed');
    const snapshot = new ItemDiagnosticsService().fallbackErrorInfo(error, 'resource-load');
    const recorder = createFailureRecorder();

    recorder.record(error, {}, snapshot);
    expect(getReportedFailure(recorder, error)).toBe(snapshot);
  });

  it('快照被回收后保留去重标记，新的错误不受影响', async () => {
    vi.stubGlobal('WeakRef', class {
      /** The target has already been run, so it cannot be recycled. */
      deref () { return undefined; }
    });
    try {
      const error = new Error('failed');
      const snapshot = new ItemDiagnosticsService().fallbackErrorInfo(error, 'resource-load');
      const recorder = createFailureRecorder();
      const report = vi.fn();

      recorder.record(error, {}, snapshot);
      const completion = trackCommandCompletion(Promise.reject(error), recorder, {}, report);

      await expect(completion).rejects.toBe(error);
      expect(getReportedFailure(recorder, error)).toBe(true);
      expect(report).not.toHaveBeenCalled();
      expect(getReportedFailure(createFailureRecorder(), error)).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
