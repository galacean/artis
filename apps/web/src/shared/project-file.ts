import {
  DOCUMENT_CARD_TYPE,
  parseResourceReference,
  MAX_PROJECT_FILE_BYTES,
  MAX_ATTACHMENT_FILES,
  isProjectFileName,
} from '@galacean/artis-app-protocol';
import type { AssetAttachment } from '@galacean/artis-app-protocol';
import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import { LocalizedError } from './i18n';

export const PROJECT_FILE_CARD = DOCUMENT_CARD_TYPE;
export function projectFile(item: Pick<ItemSchema, 'extension'>): AssetAttachment | undefined {
  const file = item.extension?.artisFile as AssetAttachment | undefined;

  return file && typeof file.path === 'string' && parseResourceReference(file.path) &&
    typeof file.fileName === 'string' && typeof file.mimeType === 'string' && Number.isSafeInteger(file.size) && file.size >= 0 ? file : undefined;
}

export function validateProjectFiles(files: File[]): void {
  if (files.length > MAX_ATTACHMENT_FILES) { throw new LocalizedError('app:files.tooMany'); }
  for (const file of files) {
    if (file.size > MAX_PROJECT_FILE_BYTES) { throw new LocalizedError('app:files.tooLarge', { name: file.name }); }
    if (!isProjectFileName(file.name)) { throw new LocalizedError('app:files.invalidName', { name: file.name }); }
  }
}

export function projectFileSchema(asset: AssetAttachment, id: string, position: [number, number]): ItemSchema {
  return {
    id, type: ArtisItemType.CARD, name: asset.fileName, extension: { artisFile: asset },
    property: { cardType: PROJECT_FILE_CARD, width: 480, height: 320, position, autoHeight: false },
  };
}
