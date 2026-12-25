import { createHash, randomBytes } from 'node:crypto';
import { canonicalSerialize, isDocumentPath } from '@galacean/artis-app-protocol';
import type { CreateDocumentPreviewRequest, DocumentPreviewResponse } from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';

export type DocumentSnapshot = {
  projectId: string;
  entry: string;
  files: { path: string; hash: string; size: number; mediaType: string }[];
};
type Grant = { snapshot: DocumentSnapshot; snapshotId: string; expiresAt: number; scope: string };
const digest = (value: string): string => createHash('sha256').update(value).digest('hex');

/** Capabilities contain frozen resource references, never another copy of the files. */
export class DocumentPreviews {
  private readonly grants = new Map<string, Grant>();
  private readonly reuse = new Map<string, { token: string; expiresAt: number }>();
  constructor(private readonly now: () => number = Date.now, private readonly ttl = 8 * 60 * 60_000) {}

  issue(snapshot: DocumentSnapshot, request: CreateDocumentPreviewRequest): DocumentPreviewResponse {
    if (request.baseURL.length > 512) { throw new HTTPError(400, 'PREVIEW_INVALID', 'Preview service base is too long.'); }
    let base: URL;

    try { base = new URL(request.baseURL); } catch { throw new HTTPError(400, 'PREVIEW_INVALID', 'A valid service base URL is required.'); }
    if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || /[\s;']/.test(base.href)) { throw new HTTPError(400, 'PREVIEW_INVALID', 'Invalid preview service base.'); }
    const root = base.href.replace(/\/$/, '');
    const snapshotId = digest(canonicalSerialize(snapshot));
    const identity = `${root}:${snapshotId}`;

    this.prune();
    const previous = this.reuse.get(identity);
    let token = previous?.token;
    let expiresAt = previous?.expiresAt;

    if (token === undefined || expiresAt === undefined) {
      if (this.grants.size >= 1024) { throw new HTTPError(429, 'PREVIEW_BUSY', 'Too many document previews are open.'); }
      token = randomBytes(32).toString('base64url');
      expiresAt = this.now() + this.ttl;
      const scope = `${root}/v1/document-previews/${token}/${snapshotId}/files/`;

      this.grants.set(digest(token), { snapshot: structuredClone(snapshot), snapshotId, expiresAt, scope });
      this.reuse.set(identity, { token, expiresAt });
    }

    return { protocolVersion: 1, snapshotId, entryURL: `${root}/v1/document-previews/${token}/${snapshotId}/files/${snapshot.entry.split('/').map(encodeURIComponent).join('/')}`, expiresAt };
  }

  resolve(token: string, snapshotId: string, filePath: string): { grant: Grant; file: DocumentSnapshot['files'][number] } {
    this.prune();
    const grant = this.grants.get(digest(token));

    if (!grant || grant.snapshotId !== snapshotId) { throw new HTTPError(401, 'PREVIEW_EXPIRED', 'This document preview expired. Reopen the document.'); }
    if (!isDocumentPath(filePath)) { throw new HTTPError(400, 'PREVIEW_PATH_INVALID', 'Invalid document path.'); }
    const file = grant.snapshot.files.find(file => file.path === filePath);

    if (!file) { throw new HTTPError(404, 'PREVIEW_FILE_MISSING', 'The file is not part of this document snapshot.'); }

    return { grant, file };
  }

  private prune(): void {
    for (const [key, value] of this.grants) { if (value.expiresAt <= this.now()) { this.grants.delete(key); } }
    for (const [key, value] of this.reuse) { if (value.expiresAt <= this.now()) { this.reuse.delete(key); } }
  }
}
