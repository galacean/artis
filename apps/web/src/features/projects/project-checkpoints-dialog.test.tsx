// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { ProjectCheckpointsDialog } from './project-checkpoints-dialog';

const api = vi.hoisted(() => ({ checkpoints: vi.fn(), saveCheckpoint: vi.fn(), restoreCheckpoint: vi.fn(), renameCheckpoint: vi.fn(), deleteCheckpoint: vi.fn() }));

vi.mock('../../shared/api/project-files', () => ({ projectFiles: api }));
let root: Root;
const snapshots = [{ id: 'first', name: '活动初稿', createdAt: '2026-12-15T00:00:00Z', isCurrent: false }];
const button = (text: string): HTMLButtonElement => [...document.querySelectorAll('button')].find(value => value.textContent === text)!;
const tool = (label: string): HTMLButtonElement => document.querySelector(`.project-checkpoint-row button[aria-label="${label}"]`)!;

function fill(input: HTMLInputElement, value: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.checkpoints.mockResolvedValue(snapshots);
  api.saveCheckpoint.mockResolvedValue({});
  api.restoreCheckpoint.mockResolvedValue({ status: 'restored' });
  root = createRoot(document.createElement('div'));
});
afterEach(() => { act(() => root.unmount()); });
const open = async (): Promise<void> => { await act(async () => root.render(<ProjectCheckpointsDialog projectId='project' onClose={vi.fn()} />)); };

it('lists and saves project snapshots without opening a file workspace', async () => {
  await open();
  expect(document.body.textContent).toContain('活动初稿');
  expect(button('保存存档').disabled).toBe(true);
  const input = document.querySelector<HTMLInputElement>('#checkpoint-name')!;

  fill(input, '  活动定稿  ');
  await act(async () => button('保存存档').click());
  expect(api.saveCheckpoint).toHaveBeenCalledWith('project', '活动定稿');
  expect(input.value).toBe('');
  expect(document.body.textContent).toContain('已保存当前正式作品与画布');
});

it('waits for explicit restore confirmation and preserves the dialog after a failed restore', async () => {
  await open();
  const restore = tool('恢复');

  expect(restore.getAttribute('data-tooltip')).toBe('恢复');
  expect(restore.querySelector('svg')).not.toBeNull();
  expect(restore.textContent).toBe('');
  act(() => restore.click());
  expect(api.restoreCheckpoint).not.toHaveBeenCalled();
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('所有在线窗口');
  act(() => button('取消').click());
  expect(document.activeElement).toBe(restore);
  expect(api.restoreCheckpoint).not.toHaveBeenCalled();
  act(() => restore.click());
  api.restoreCheckpoint.mockRejectedValueOnce(new Error('连接已断开'));
  const confirm = (): HTMLButtonElement => document.querySelector('[role="alertdialog"] .primary-button')!;

  await act(async () => confirm().click());
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('连接已断开');
  expect(document.body.textContent).not.toContain('项目已恢复');
  await act(async () => confirm().click());
  expect(api.restoreCheckpoint).toHaveBeenLastCalledWith('project', 'first');
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  expect(document.body.textContent).toContain('项目已恢复');
});

it('marks each matching snapshot as current and offers no restore action', async () => {
  api.checkpoints.mockResolvedValueOnce(['first', 'second'].map(id => ({ ...snapshots[0], id, isCurrent: true })));
  await open();
  expect(document.querySelectorAll('.project-checkpoint-current')).toHaveLength(2);
  expect(document.body.textContent).toContain('当前版本');
  expect(tool('恢复')).toBeNull();
});

it('explains an unchanged restore when a different window already restored the target', async () => {
  await open();
  api.restoreCheckpoint.mockResolvedValueOnce({ status: 'unchanged' });
  api.checkpoints.mockResolvedValueOnce([{ ...snapshots[0], isCurrent: true }]);
  act(() => tool('恢复').click());
  await act(async () => document.querySelector<HTMLButtonElement>('[role="alertdialog"] .primary-button')!.click());
  expect(document.body.textContent).toContain('当前已是该版本');
  expect(document.body.textContent).not.toContain('项目已恢复');
  expect(tool('恢复')).toBeNull();
});

it('renames a current snapshot without changing the pending name for a new one', async () => {
  api.checkpoints.mockResolvedValueOnce([{ ...snapshots[0], isCurrent: true }]);
  await open();
  const draft = document.querySelector<HTMLInputElement>('#checkpoint-name')!;

  fill(draft, '下一稿');
  act(() => tool('重命名').click());
  const input = document.querySelector<HTMLInputElement>('#checkpoint-new-name')!;

  expect(input.value).toBe('活动初稿');
  expect(button('保存').disabled).toBe(true);
  fill(input, '  ');
  expect(button('保存').disabled).toBe(true);
  fill(input, '  活动定稿  ');
  api.checkpoints.mockResolvedValueOnce([{ ...snapshots[0], name: '活动定稿', isCurrent: true }]);
  await act(async () => button('保存').click());
  expect(api.renameCheckpoint).toHaveBeenCalledWith('project', 'first', '活动定稿');
  expect(document.body.textContent).toContain('活动定稿');
  expect(draft.value).toBe('下一稿');
});

it('requires delete confirmation and keeps the snapshot available after a failed delete', async () => {
  await open();
  act(() => tool('删除').click());
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('删除存档“活动初稿”');
  act(() => button('取消').click());
  expect(api.deleteCheckpoint).not.toHaveBeenCalled();
  act(() => tool('删除').click());
  api.deleteCheckpoint.mockRejectedValueOnce(new Error('连接已断开'));
  await act(async () => button('删除').click());
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('连接已断开');
  api.checkpoints.mockResolvedValueOnce([]);
  await act(async () => button('删除').click());
  expect(api.deleteCheckpoint).toHaveBeenCalledWith('project', 'first');
  expect(document.body.textContent).toContain('还没有项目存档');
  expect(api.restoreCheckpoint).not.toHaveBeenCalled();
});

it('shows failed snapshot reads and allows retry instead of assuming an empty project', async () => {
  api.checkpoints.mockRejectedValueOnce(new Error('无法读取存档'));
  await open();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('无法读取存档');
  await act(async () => button('刷新').click());
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(document.body.textContent).toContain('活动初稿');
});
