import { describe, expect, it, vi } from 'vitest';
import { MAX_PROJECT_FILE_BYTES } from '@galacean/artis-app-protocol';
import { uploadAttachments } from './upload-attachments';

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
