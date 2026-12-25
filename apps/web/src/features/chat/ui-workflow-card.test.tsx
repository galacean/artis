// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { UIArtifactTaskCard as OptionalUIArtifactTaskCard, UIWorkflowTaskCard as OptionalUIWorkflowTaskCard } from './ui-workflow-card';
import { i18n, loadLocale } from '../../shared/i18n';

const UIArtifactTaskCard = OptionalUIArtifactTaskCard!;
const UIWorkflowTaskCard = OptionalUIWorkflowTaskCard!;

describe('UIWorkflowTaskCard', () => {
  it('shows escaped source evidence and localized advice without claiming a visual pass', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const report = {
      schemaVersion: 1 as const, rulesetVersion: '1', sourceHash: 'a'.repeat(64),
      designSystem: { id: 'builtin:notion', revision: 1, contentHash: 'b'.repeat(64) },
      findings: [{ ruleId: 'image-alt' as const, severity: 'warning' as const, message: 'Internal source message', suggestion: 'Internal source suggestion', evidence: { file: 'index.html', snippet: '<img src="product.png" onerror="alert(1)">' } }],
    };
    const props = {
      artifact: { id: 'html-quality', revision: 1, contentHash: 'a'.repeat(64), kind: 'html' as const, renderer: 'html' as const, title: 'Product', quality: report },
      logicalViewport: { width: 390, height: 844 }, status: 'planned' as const, canvasReady: true, attachmentVersion: 0,
    };

    try {
      act(() => root.render(<UIArtifactTaskCard {...props} />));
      expect(host.querySelector('summary')?.textContent).toContain('1 条建议');
      expect(host.textContent).toContain('为信息图片提供替代文本');
      expect(host.querySelector('code')?.textContent).toBe(report.findings[0].evidence.snippet);
      expect(host.querySelector('img')).toBeNull();
      expect(host.textContent).not.toContain('Internal source');
      await act(async () => { await loadLocale('en'); await i18n.changeLanguage('en'); });
      expect(host.textContent).toContain('Design checks');
      expect(host.textContent).toContain('Add alternative text');
      act(() => root.render(<UIArtifactTaskCard {...props} artifact={{ ...props.artifact, quality: { ...report, findings: [] } }} />));
      expect(host.textContent).toContain('No supported source issues found');
      expect(host.textContent).toContain('Source checks only');
    } finally {
      act(() => root.unmount());
      await act(async () => { await i18n.changeLanguage('zh-CN'); });
    }
  });
  it('emphasizes the current generation stage and shows its progress', () => {
    const host = document.createElement('div');
    const root = createRoot(host);

    act(() => {
      root.render(<UIWorkflowTaskCard workflowId='workflow-1' status='running' stage='define_image_prompt' progress={0.4} />);
    });
    expect(host.textContent).toContain('当前阶段');
    expect(host.textContent).toContain('规划视觉稿');
    expect(host.textContent).toContain('40%');
    expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40');
    act(() => root.unmount());
  });

  it('shows terminal failure once without a duplicate stage panel', () => {
    const host = document.createElement('div');
    const root = createRoot(host);

    act(() => {
      root.render(<UIWorkflowTaskCard workflowId='workflow-failed' status='failed' stage='failed' progress={0.2} />);
    });

    expect(host.textContent?.match(/失败/g)).toHaveLength(1);
    expect(host.querySelector('.ui-workflow-stage')).toBeNull();
    expect(host.querySelector('.ui-workflow-progress')).toBeNull();
    act(() => root.unmount());
  });

  it('offers regeneration for non-media artifacts even without a canvas attachment action', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onRegenerate = vi.fn(async () => {});
    const props = {
      artifact: { id: 'html-artifact', revision: 1, contentHash: 'a'.repeat(64), kind: 'html' as const, renderer: 'html' as const, title: '简介原型' },
      logicalViewport: { width: 390, height: 844 }, status: 'planned' as const, canvasReady: true, attachmentVersion: 0, onRegenerate,
    };

    act(() => root.render(<UIArtifactTaskCard {...props} />));
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe('重新生成简介原型');
    await act(async () => host.querySelector('button')?.click());
    expect(onRegenerate).toHaveBeenCalledOnce();
    act(() => root.render(<UIArtifactTaskCard {...props} regenerateDisabled />));
    expect(host.querySelector('button')?.disabled).toBe(true);
    act(() => root.unmount());
  });

});
