import { describe, expect, it } from 'vitest';
import { describeDocument, documentPackageKey, isDocumentPath } from '../src/document';

const hash = 'a'.repeat(64);
const file = { path: 'output/site/index.html', size: 10, mediaType: 'text/html', hash };
const work = { revision: 2, source: file.path, mediaType: file.mediaType, resources: [file] };

describe('document descriptors', () => {
  it('describes uploads without exposing an installation or a renderer choice', () => {
    const upload = { fileName: 'draft.docx', mimeType: 'application/octet-stream', size: 5, path: 'artis-resource:' + hash + '.docx' };
    const entry = 'references/' + hash + '.docx';
    const files = [{ path: entry, size: 5, sha256: hash, mediaType: upload.mimeType }];

    expect(describeDocument({ id: 'doc', name: 'Draft', extension: { artisFile: upload } })).toEqual({
      documentId: 'doc', title: 'Draft', fileName: upload.fileName, revision: 0, mediaType: upload.mimeType,
      entry, files, contentHash: documentPackageKey(entry, files),
    });
  });

  it('identifies the whole file set independently of order', () => {
    const style = { ...file, mediaType: 'text/css', path: 'output/site/style.css' };
    const describeFiles = (resources: typeof file[]) => describeDocument({ id: 'site', extension: { artisWorkspace: { ...work, resources } } });
    const first = describeFiles([file, style]);

    expect(first).toMatchObject({ documentId: 'site', revision: 2, entry: file.path });
    expect(describeFiles([style, file])?.contentHash).toBe(first?.contentHash);
    expect(describeFiles([file, { ...style, hash: 'b'.repeat(64) }])?.contentHash).not.toBe(first?.contentHash);
    for (const invalid of [[style], [file, file], [file, { ...style, path: '../style.css' }], [{ ...file, hash: 'invalid' }]]) {
      expect(describeFiles(invalid)).toBeUndefined();
    }
    expect(isDocumentPath(null)).toBe(false);
    expect(describeDocument({ id: 'text' })).toBeUndefined();
  });
});
