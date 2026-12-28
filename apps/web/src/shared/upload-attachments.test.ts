import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { MAX_PROJECT_FILE_BYTES } from '@galacean/artis-app-protocol';
import { prepareRunAttachments, uploadAttachments } from './upload-attachments';

describe('uploadAttachments', () => {
  it('uploads mixed files sequentially without base64 conversion', async () => {
    const first = new File(['first'], 'notes.txt', { type: 'text/plain' });
    const second = new File(['second'], 'brief.pdf', { type: 'application/pdf' });
    const firstAsset = { id: 'first' };
    const secondAsset = { id: 'second' };
    const uploadProjectFile = vi.fn()
      .mockResolvedValueOnce({ asset: firstAsset })
      .mockResolvedValueOnce({ asset: secondAsset });

    const result = await uploadAttachments({ uploadProjectFile }, 'project-1', [first, second]);

    expect(result).toEqual([firstAsset, secondAsset]);
    expect(uploadProjectFile).toHaveBeenNthCalledWith(1, 'project-1', first);
    expect(uploadProjectFile).toHaveBeenNthCalledWith(2, 'project-1', second);
  });

  it('checks the whole batch before uploading', async () => {
    const uploadProjectFile = vi.fn();
    const large = new File(['text'], 'huge.zip');

    Object.defineProperty(large, 'size', { value: MAX_PROJECT_FILE_BYTES + 1 });
    await expect(uploadAttachments({ uploadProjectFile }, 'project-1', [new File(['hello'], 'good.md'), large])).rejects.toThrow('huge.zip');
    expect(uploadProjectFile).not.toHaveBeenCalled();
  });
});

describe('prepareRunAttachments', () => {
  const files = Array.from({ length: 8 }, (_, i) => new File(['test'], i + '.txt'));
  const ref = { fileName: 'image.png', path: 'image', size: 2, mimeType: 'image/png' };
  const uploadProjectFile = vi.fn(async (_: string, file: File) => ({ protocolVersion: PROTOCOL_VERSION, asset: { ...ref, path: file.name } }));

  it('rejects over-budget batches before the first upload', async () => {
    const client = { uploadProjectFile };

    await expect(prepareRunAttachments(client, 'p', files, [], true)).rejects.toMatchObject({
      key: 'chat:mark.attachmentLimit', params: { limit: 7 },
    });
    await expect(prepareRunAttachments(client, 'p', files.slice(1), [ref], true)).rejects.toMatchObject({ key: 'chat:mark.attachmentLimit' });
    await expect(prepareRunAttachments(client, 'p', files, [ref], false)).rejects.toMatchObject({ key: 'app:files.tooMany' });
    expect(uploadProjectFile).not.toHaveBeenCalled();
  });

  it('counts shared references once and reserves a slot only for an actual preview', async () => {
    const client = { uploadProjectFile };

    expect(await prepareRunAttachments(client, 'p', files.slice(2), [ref, ref], true)).toHaveLength(7);
    expect(await prepareRunAttachments(client, 'p', files.slice(1), [], true)).toHaveLength(7);
    expect(await prepareRunAttachments(client, 'p', files, [], false)).toHaveLength(8);
  });
});
