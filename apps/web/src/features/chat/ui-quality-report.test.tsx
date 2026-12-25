// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { UIHTMLQualityReport } from '@galacean/artis-plugins/ui-design/protocol';
import { UIQualityReport as OptionalUIQualityReport } from './ui-quality-report';
import { UIArtifactTaskCard as OptionalUIArtifactTaskCard } from './ui-workflow-card';

const UIArtifactTaskCard = OptionalUIArtifactTaskCard!;
const UIQualityReport = OptionalUIQualityReport!;

const report: UIHTMLQualityReport = {
  schemaVersion: 1, rulesetVersion: '1', sourceHash: 'a'.repeat(64),
  designSystem: { id: 'builtin:notion', revision: 1, contentHash: 'b'.repeat(64) },
  findings: [
    { ruleId: 'image-alt', severity: 'warning', message: 'internal', suggestion: 'internal', evidence: { file: 'index.html', snippet: '<img src="product.png">' } },
    { ruleId: 'metric-source', severity: 'suggestion', message: 'internal', suggestion: 'internal', evidence: { file: 'index.html', snippet: '3x faster' } },
  ],
};

describe('UIQualityReport actions', () => {
  it('selects individual suggestions or all and submits only the selected evidence', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onApply = vi.fn(async () => {});

    try {
      act(() => root.render(<UIQualityReport report={report} onApply={onApply} />));
      const all = host.querySelector<HTMLInputElement>('.ui-quality-select-all input')!;
      const inputs = host.querySelectorAll<HTMLInputElement>('.ui-quality-finding-checkbox');
      const apply = host.querySelector<HTMLButtonElement>('.ui-quality-apply')!;

      expect(apply.disabled).toBe(true);
      act(() => inputs[1].click());
      expect(all.indeterminate).toBe(true);
      expect(host.textContent).toContain('已选 1 条');
      act(() => all.click());
      expect([...inputs].every(input => input.checked)).toBe(true);
      act(() => all.click());
      expect(apply.disabled).toBe(true);
      act(() => inputs[1].click());
      await act(async () => apply.click());
      expect(onApply).toHaveBeenCalledExactlyOnceWith([report.findings[1]]);
      expect(host.textContent).toContain('已提交修改');
      expect(host.textContent).toContain('在聊天中查看进度');
      expect(apply.disabled).toBe(true);
    } finally {
      act(() => root.unmount());
    }
  });

  it('blocks duplicate submissions, preserves selection on failure and retries', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const pending = Promise.withResolvers<void>();
    const onApply = vi.fn<() => Promise<void>>().mockReturnValueOnce(pending.promise).mockResolvedValue(undefined);

    try {
      act(() => root.render(<UIQualityReport report={report} onApply={onApply} />));
      act(() => host.querySelector<HTMLInputElement>('.ui-quality-finding-checkbox')!.click());
      const apply = host.querySelector<HTMLButtonElement>('.ui-quality-apply')!;

      act(() => { apply.click(); apply.click(); });
      expect(onApply).toHaveBeenCalledOnce();
      expect(host.textContent).toContain('正在提交');
      expect(host.querySelector<HTMLInputElement>('input')?.disabled).toBe(true);
      await act(async () => pending.reject(new Error('Service unavailable')));
      expect(host.querySelector('[role="alert"]')?.textContent).toBe('Service unavailable');
      expect(host.querySelector<HTMLInputElement>('.ui-quality-finding-checkbox')?.checked).toBe(true);
      expect(apply.disabled).toBe(false);
      await act(async () => apply.click());
      expect(onApply).toHaveBeenCalledTimes(2);
      expect(host.querySelector('[role="alert"]')).toBeNull();
    } finally {
      act(() => root.unmount());
    }
  });

  it('disables unavailable actions and resets selection when the artifact version changes', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onApplyQualityFindings = vi.fn(async () => {});
    const props = {
      artifact: { id: 'artifact', revision: 1, kind: 'html' as const, renderer: 'html' as const, title: 'Product', contentHash: 'a'.repeat(64), quality: report },
      logicalViewport: { width: 390, height: 844 }, status: 'planned' as const, canvasReady: false, attachmentVersion: 0,
      onApplyQualityFindings,
    };

    try {
      act(() => root.render(<UIArtifactTaskCard {...props} regenerateDisabled />));
      const apply = host.querySelector<HTMLButtonElement>('.ui-quality-apply')!;

      act(() => host.querySelector<HTMLInputElement>('.ui-quality-select-all input')!.click());
      expect(apply.disabled).toBe(true);
      expect(onApplyQualityFindings).not.toHaveBeenCalled();
      act(() => root.render(<UIArtifactTaskCard {...props} />));
      act(() => host.querySelector<HTMLInputElement>('.ui-quality-select-all input')!.click());
      expect(apply.disabled).toBe(false);
      act(() => root.render(<UIArtifactTaskCard {...props} artifact={{ ...props.artifact, revision: 2 }} />));
      expect(host.querySelector<HTMLButtonElement>('.ui-quality-apply')?.disabled).toBe(true);
      expect(host.querySelector<HTMLInputElement>('.ui-quality-finding-checkbox')?.checked).toBe(false);
      act(() => root.render(<UIQualityReport report={report} />));
      expect(host.querySelector('input')).toBeNull();
      act(() => root.render(<UIQualityReport report={{ ...report, findings: [] }} onApply={onApplyQualityFindings} />));
      expect(host.querySelector('button')).toBeNull();
    } finally {
      act(() => root.unmount());
    }
  });
});
