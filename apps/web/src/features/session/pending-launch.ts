import type { AssetAttachment } from '@galacean/artis-app-protocol';
import type { ComposerMode } from '../composer/task-types';

export type PendingLaunch = { message: string; attachments: AssetAttachment[]; agentId: ComposerMode; pluginPreferences?: Record<string, unknown> }

const STORAGE_PREFIX = 'artis.pending-launch.';

function storageKey (projectId: string): string {
  return `${STORAGE_PREFIX}${projectId}`;
}

function isPendingLaunch (value: unknown): value is PendingLaunch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;

  return typeof record.message === 'string' && (typeof record.agentId === 'string' && record.agentId.length > 0) && (record.pluginPreferences === undefined || (typeof record.pluginPreferences === 'object' && record.pluginPreferences !== null && !Array.isArray(record.pluginPreferences))) && Array.isArray(record.attachments) && record.attachments.every(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return false;
    }
    const attachment = item as Record<string, unknown>;

    return typeof attachment.path === 'string' && typeof attachment.fileName === 'string' && typeof attachment.mimeType === 'string' && typeof attachment.size === 'number';
  });
}

export function writePendingLaunch (projectId: string, launch: PendingLaunch): void {
  globalThis.sessionStorage.setItem(storageKey(projectId), JSON.stringify(launch));
}

export function takePendingLaunch (projectId: string): PendingLaunch | undefined {
  const key = storageKey(projectId);
  const raw = globalThis.sessionStorage.getItem(key);

  globalThis.sessionStorage.removeItem(key);
  if (!raw) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(raw);

    return isPendingLaunch(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function clearPendingLaunch (projectId: string): void {
  globalThis.sessionStorage.removeItem(storageKey(projectId));
}
