import { translate as t } from '../../../shared/i18n';
import { mediaKindFromPath as sharedMediaKindFromPath } from '../../../shared/project-asset';

export type MediaKind = 'image' | 'video' | 'audio'

export type UserAttachment = { path: string; url: string; kind: MediaKind }

export { projectAssetURL } from '../../../shared/project-asset';

export function mediaKindFromPath (path: string): MediaKind | undefined {
  const kind = sharedMediaKindFromPath(path);

  if (kind === 'image' || kind === 'video' || kind === 'audio') {
    return kind;
  }

  return undefined;
}

export function titleForId (id: string): string {
  const shortId = id.length > 12 ? `${id.slice(0, 8)}…` : id;

  return t('chat:userAttachments.element', { value1: shortId });
}
