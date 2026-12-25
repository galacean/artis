import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import { entries } from './official-entries';

export const extensions: typeof entries | undefined = entries;

export function eventPayload(payload: AgentRunEventPayload) {
  if (payload.type !== 'plugin') { return payload; }
  if (extensions) { return extensions.plugins.decodeDesignEvent(payload); }

  return { type: 'status' as const, status: payload.pluginId, message: payload.summary };
}
