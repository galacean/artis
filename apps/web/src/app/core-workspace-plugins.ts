import { useMemo } from 'react';
import { publishedReader } from '../features/code-workspace/published-view';
import type { SessionInput, WorkspaceSession } from '../features/plugins/session';

export function useWorkspaceCanvas(projectId: string) {
  return useMemo(() => ({ contributions: [publishedReader(projectId)] }), [projectId]);
}

export function useWorkspaceSession(_input: SessionInput, _adapters: ReturnType<typeof useWorkspaceCanvas>): WorkspaceSession {
  return {};
}
