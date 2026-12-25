import { MAX_ATTACHMENT_FILES, type AssetAttachment } from '@galacean/artis-app-protocol';
import type { AppClient } from './api/app-client';
import { LocalizedError } from './i18n';
import { validateProjectFiles } from './project-file';

export async function uploadAttachments (client: Pick<AppClient, 'uploadProjectFile'>, projectId: string, files: File[]): Promise<AssetAttachment[]> {
  validateProjectFiles(files);
  const attachments: AssetAttachment[] = [];

  for (const file of files) {
    const uploaded = await client.uploadProjectFile(projectId, file);

    attachments.push(uploaded.asset);
  }

  return attachments;
}

function uniqueAttachments(assets: AssetAttachment[]) {
  return assets.filter((file, index) => assets.findIndex(other => other.path === file.path) === index);
}

/** Count existing assets once by path. Each local file needs a slot before its upload starts. */
export async function prepareRunAttachments(
  client: Pick<AppClient, 'uploadProjectFile'>, projectId: string,
  files: File[], existing: AssetAttachment[], hasPreview: boolean,
): Promise<AssetAttachment[]> {
  const known = uniqueAttachments(existing);
  const limit = MAX_ATTACHMENT_FILES - (hasPreview ? 1 : 0);

  if (known.length + files.length > limit) {
    throw hasPreview ? new LocalizedError('chat:mark.attachmentLimit', { limit }) : new LocalizedError('app:files.tooMany');
  }
  const uploaded = await uploadAttachments(client, projectId, files);

  return uniqueAttachments([...uploaded, ...known]);
}
