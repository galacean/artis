import type { ProjectRecord } from '@galacean/artis-app-protocol';
import type { IconName } from '../../components/icon';

export const PROJECT_TONE_COUNT = 5;

export type ProjectVisual = {
  /** Hue index for `.project-tone-N` classes, derived from a stable project id hash. */
  tone: number;
  icon: IconName;
}

function hashString (value: string): number {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash;
}

export function projectVisual (project: Pick<ProjectRecord, 'id' | 'canvasSavedAt' | 'conversationCount'>): ProjectVisual {
  const hasCanvas = Boolean(project.canvasSavedAt);
  const hasConversation = (project.conversationCount ?? 0) > 0;

  return {
    tone: hashString(project.id) % PROJECT_TONE_COUNT,
    icon: hasCanvas ? 'layers' : hasConversation ? 'comment' : 'inbox',
  };
}
