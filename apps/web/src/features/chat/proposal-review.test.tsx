// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol';
import { ProposalReview } from './proposal-review';

describe('ProposalReview', () => {
  it('shows automatic Canvas additions as a standalone pending status', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const proposal = {
      proposalId: 'proposal-auto', intent: '将图片添加到画布', risk: 'low', requiresConfirmation: false,
      commands: [{ commandId: 'item.create', commandInstanceId: 'command-1' }],
    } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'applying' }} onApply={vi.fn()} onReject={vi.fn()} />);
    });
    expect(host.querySelector('.proposal-card')).toBeNull();
    expect(host.querySelector('[role="status"]')?.classList.contains('proposal-review-row')).toBe(true);
    expect(host.textContent).toContain('正在添加到画布');
    expect(host.textContent).not.toContain('低风险');
    expect(host.textContent).not.toContain('将图片添加到画布');
    act(() => root.unmount());
  });

  it('keeps confirmation details and text actions in a single review row', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onApply = vi.fn();
    const onReject = vi.fn();
    const proposal = {
      proposalId: 'proposal-confirm', intent: '移动标题', risk: 'medium', requiresConfirmation: true,
      commands: [{ commandId: 'item.update', commandInstanceId: 'command-1' }],
    } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{
        proposal, status: 'valid', validation: { requiresConfirmation: true, commands: [{ commandInstanceId: 'command-1', diff: '标题将向右移动 · item.updateProperty (item-1)' }] } as never,
      }} onApply={onApply} onReject={onReject} />);
    });
    expect(host.querySelector('.proposal-card')).toBeNull();
    expect(host.querySelector('.proposal-review-row')?.getAttribute('role')).toBe('group');
    expect(host.textContent).toContain('需要确认');
    expect(host.textContent).toContain('移动标题');
    expect(host.textContent).not.toContain('item.updateProperty');
    expect(host.textContent).not.toContain('item-1');
    expect(host.textContent).toContain('中风险');
    expect(host.querySelector('.proposal-review-heading .proposal-risk')?.textContent).toBe('中风险');
    expect(host.querySelector('.proposal-inline-actions')?.textContent).toBe('应用拒绝');
    expect(host.querySelectorAll('.proposal-text-action')).toHaveLength(2);
    act(() => { host.querySelector<HTMLButtonElement>('.proposal-text-action.is-primary')!.click(); });
    expect(onApply).toHaveBeenCalledOnce();
    act(() => { host.querySelector<HTMLButtonElement>('.proposal-text-action:not(.is-primary)')!.click(); });
    expect(onReject).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });

  it('keeps the apply action available for proposals that do not require confirmation', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onApply = vi.fn();
    const proposal = {
      proposalId: 'proposal-valid', intent: '对齐元素', risk: 'low', requiresConfirmation: false, commands: [],
    } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'valid' }} onApply={onApply} onReject={vi.fn()} />);
    });
    expect(host.querySelector('.proposal-card')).toBeNull();
    expect(host.textContent).toContain('可以应用');
    act(() => { host.querySelector<HTMLButtonElement>('.proposal-text-action.is-primary')!.click(); });
    expect(onApply).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });

  it('offers submission retry after an executed proposal could not be saved', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onApply = vi.fn();
    const proposal = {
      proposalId: 'proposal-1', intent: '移动元素', risk: 'low', commands: [],
    } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'failed', retryable: true, error: '保存失败' }} onApply={onApply} onReject={vi.fn()} />);
    });
    expect(host.textContent).toContain('保存失败');
    expect(host.textContent).toContain('重试提交');
    expect(host.textContent).not.toContain('拒绝');
    act(() => {
      host.querySelector('button')!.click();
    });
    expect(onApply).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });

  it('shows an execution failure without calling it a validation failure', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const proposal = {
      proposalId: 'proposal-2', intent: '整理元素', risk: 'low', requiresConfirmation: true, commands: [],
    } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'failed', error: '部分修改未能撤销，当前画布已保存。' }} onApply={vi.fn()} onReject={vi.fn()} />);
    });
    expect(host.textContent).toContain('画布操作失败');
    expect(host.querySelector('.proposal-card')).toBeNull();
    expect(host.querySelector('.proposal-review-row')?.getAttribute('role')).toBe('alert');
    expect(host.textContent).not.toContain('未通过校验');
    expect(host.textContent).not.toContain('确认后才会修改画布');
    act(() => root.unmount());
  });

  it('distinguishes retrying local synchronization after the receipt was submitted', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const proposal = { proposalId: 'proposal-3', intent: '移动元素', risk: 'low', commands: [] } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'failed', retryable: true, submitted: true, error: '状态同步失败' }} onApply={vi.fn()} onReject={vi.fn()} />);
    });
    expect(host.textContent).toContain('重试同步');
    expect(host.textContent).not.toContain('重试提交');
    act(() => root.unmount());
  });

  it('keeps a failed rejection separate from applying the proposal', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const retry = vi.fn();
    const proposal = { proposalId: 'proposal-4', intent: '移动元素', risk: 'low', commands: [] } as unknown as CanvasCommandProposal;

    act(() => {
      root.render(<ProposalReview review={{ proposal, status: 'failed', retryable: true, rejectionRequested: true }} onApply={retry} onReject={vi.fn()} />);
    });
    expect(host.textContent).toContain('重试拒绝');
    act(() => host.querySelector('button')!.click());
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });
});
