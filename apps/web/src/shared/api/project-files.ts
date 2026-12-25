import type { RuntimeState } from '@galacean/artis-workspace';
import { AppClient, AppRequestError } from './app-client';

export type ProjectCheckpoint = { id: string; name: string; createdAt: string; isCurrent: boolean };
const client = new AppClient();

async function request<T>(projectId: string, path: string, init?: RequestInit): Promise<T> {
  const response = await client.transport.fetch(`/v1/projects/${encodeURIComponent(projectId)}${path}`, init);
  const body = await response.json() as T & { code?: string; message?: string };

  if (!response.ok) { throw new AppRequestError(body.code ?? 'REQUEST_FAILED', body.message ?? response.statusText, response.status); }

  return body;
}

export const projectFiles = {
  checkpoints: (projectId: string, signal?: AbortSignal) => request<ProjectCheckpoint[]>(projectId, '/code-checkpoints', { signal }),
  saveCheckpoint: (projectId: string, name: string) => request<ProjectCheckpoint>(projectId, '/code-checkpoints', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }),
  renameCheckpoint: (projectId: string, id: string, name: string) => request<{ id: string; name: string }>(projectId, `/code-checkpoints/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }),
  deleteCheckpoint: (projectId: string, id: string) => request(projectId, `/code-checkpoints/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restoreCheckpoint: (projectId: string, id: string) => request<{ status: 'restored' | 'unchanged' }>(projectId, `/code-checkpoints/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  // Reading status must never allocate a workspace or wake a remote sandbox.
  workStatus: (projectId: string, conversationId: string, signal: AbortSignal) => request<{ runtime?: RuntimeState }>(projectId, `/code-workspaces/${encodeURIComponent(conversationId)}`, { signal }),
};
