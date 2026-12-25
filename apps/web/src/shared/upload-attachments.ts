import type { AssetAttachment } from '@galacean/artis-app-protocol';
import type { AppClient } from './api/app-client';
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
