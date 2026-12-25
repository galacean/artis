import type { WorkState } from '@galacean/artis-workspace';

export function workSyncStatus(work: WorkState | undefined): 'unavailable' | 'checking' | 'invalid' | 'conflict' | 'saved' | 'pending' {
  if (!work) { return 'unavailable'; }
  if (work.status === 'checking') { return 'checking'; }
  if (work.status === 'invalid' || work.status === 'missing') { return 'invalid'; }
  if (work.synchronization?.status === 'conflict') { return 'conflict'; }

  return work.status === 'ready' && work.generation?.id === work.synchronization?.generationId && work.synchronization?.status === 'saved' ? 'saved' : 'pending';
}
