import { createHash, randomBytes } from 'node:crypto';
import type { Readable } from 'node:stream';
import path from 'node:path';
import { isResourceReference, validateGeScene } from '@galacean/artis-app-protocol';
import type { MediaSurface } from '@galacean/artis-app-protocol';

const DEFAULT_MAX_OUTPUT_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_INPUT_BYTES = 25 * 1024 * 1024;
const DEFAULT_MAX_VIDEO_BYTES = 300 * 1024 * 1024;
const DEFAULT_MAX_EFFECT_BYTES = 50 * 1024 * 1024;

type MediaFormat = { extension: string; mimeType: string }

export interface MediaResourceRepository {
  save(projectId: string, bytes: Buffer, mimeType: string, fileName: string, origin: string, owner?: string): Promise<{ path: string; fileName: string; mimeType: string; size: number }>;
  release(projectId: string, reference: string, owner: string): Promise<void>;
  open(projectId: string, reference: string): Promise<{ path: string; mimeType: string; size: number }>;
  read(projectId: string, reference: string): Promise<{ bytes: Buffer; mimeType: string }>;
}

function detectFormat (bytes: Buffer): MediaFormat | undefined {
  if (bytes.subarray(0, 6).toString('ascii') === 'GIF87a' || bytes.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { extension: 'gif', mimeType: 'image/gif' };
  }
  if (bytes.subarray(0, 4).toString('ascii') === '8BPS' && bytes[4] === 0 && bytes[5] === 1) {
    return { extension: 'psd', mimeType: 'application/vnd.adobe.photoshop' };
  }
  if (bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return { extension: 'zip', mimeType: 'application/zip' };
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { extension: 'png', mimeType: 'image/png' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { extension: 'jpg', mimeType: 'image/jpeg' };
  }
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { extension: 'webp', mimeType: 'image/webp' };
  }
  if (bytes.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = bytes.subarray(8, 12).toString('ascii');

    if (brand === 'qt  ') {
      return { extension: 'mov', mimeType: 'video/quicktime' };
    }

    return { extension: 'mp4', mimeType: 'video/mp4' };
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { extension: 'webm', mimeType: 'video/webm' };
  }
  if (bytes.subarray(0, 3).toString('ascii') === 'ID3' || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    return { extension: 'mp3', mimeType: 'audio/mpeg' };
  }
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { extension: 'wav', mimeType: 'audio/wav' };
  }
  if (isGeJSON(bytes)) {
    return { extension: 'json', mimeType: 'application/json' };
  }

  return undefined;
}

function safeOriginalFileName (originalFileName: string, fallback: string): string {
  const name = [...path.basename(originalFileName).normalize('NFC')]
    .map(character => {
      const codePoint = character.codePointAt(0)!;

      return /[\\/:*?"<>|]/.test(character) || codePoint < 32 || codePoint === 127 ? '_' : character;
    })
    .join('')
    .slice(0, 255);

  return name || fallback;
}

/** The protocol layer centrally identifies the GE JSON format. */
function isGeJSON (bytes: Buffer): boolean {
  if (bytes.length > DEFAULT_MAX_EFFECT_BYTES) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(bytes.toString('utf8'));

    return validateGeScene(parsed).length === 0;
  } catch {
    return false;
  }
}

export type MediaOutputOptions = {
  maxOutputBytes?: number;
  maxInputBytes?: number;
  maxVideoBytes?: number;
  maxEffectBytes?: number;
};

export class MediaOutputStore {
  private readonly previews = new Map<string, Map<string, Buffer>>();
  private readonly salt = randomBytes(32);
  private previewBytes = 0;
  private readonly previewExpirations = new Map<string, NodeJS.Timeout>();
  private readonly maxOutputBytes: number;
  private readonly maxInputBytes: number;
  private readonly maxVideoBytes: number;
  private readonly maxEffectBytes: number;
  constructor (private readonly resources: MediaResourceRepository, options: MediaOutputOptions = {}) {
    this.maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    this.maxInputBytes = options.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES;
    this.maxVideoBytes = options.maxVideoBytes ?? DEFAULT_MAX_VIDEO_BYTES;
    this.maxEffectBytes = options.maxEffectBytes ?? DEFAULT_MAX_EFFECT_BYTES;
  }

  async save (projectId: string, taskId: string, bytes: Buffer, surface: MediaSurface): Promise<{ path: string; mimeType: string; size: number }> {
    if (bytes.length === 0 || bytes.length > this.maxOutputBytes) {
      throw new Error('Generated media has an invalid size.');
    }
    const format = detectFormat(bytes);

    if (!format) {
      throw new Error('Generated media has an unsupported or invalid MIME signature.');
    }
    if (!format.mimeType.startsWith(`${surface}/`)) {
      throw new Error(`Generated media does not match the requested ${surface} surface.`);
    }

    return this.resources.save(projectId, bytes, format.mimeType, `${taskId}.${format.extension}`, 'generated', taskId);
  }

  async releaseGeneratedTaskResource(projectId: string, reference: string, taskId: string): Promise<void> {
    await this.resources.release(projectId, reference, taskId);
  }

  async saveCanvasRender (projectId: string, runId: string, input: Readable): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(runId)) {
      throw new Error('Canvas render runId is invalid.');
    }
    const chunks: Buffer[] = [];
    let size = 0;

    for await (const chunk of input) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);

      size += bytes.length;
      if (size > Math.min(this.maxInputBytes, 8_000_000)) {
        throw new Error('Canvas render exceeds the image size limit.');
      }
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks);
    const format = detectFormat(bytes);

    if (format?.mimeType !== 'image/png' || size === 0) {
      throw new Error('Canvas render must be a PNG image.');
    }
    const scope = JSON.stringify([projectId, runId]);
    const previews = this.previews.get(scope) ?? new Map<string, Buffer>();
    const digest = createHash('sha256').update(this.salt).update(scope).update(bytes).digest('hex');
    const reference = 'artis-preview:' + digest;

    if (!previews.has(reference)) {
      const total = [...previews.values()].reduce((sum, item) => sum + item.length, 0);

      if (this.previewBytes + size > 256_000_000 || total + size > 64_000_000 || previews.size >= 64) { throw new Error('Canvas preview budget exceeded.'); }
      this.previewBytes += size;
      previews.set(reference, bytes);
      this.previews.set(scope, previews);
    }

    // A late background upload may arrive after the run has already finished.
    clearTimeout(this.previewExpirations.get(scope));
    this.previewExpirations.set(scope, setTimeout(() => this.releasePreviews(projectId, runId), 30 * 60_000).unref());

    return { path: reference, fileName: 'canvas-render.png', mimeType: 'image/png', size };
  }

  releasePreviews(projectId: string, runId: string): void {
    const scope = JSON.stringify([projectId, runId]);

    for (const image of this.previews.get(scope)?.values() ?? []) { this.previewBytes -= image.length; }
    this.previews.delete(scope);
    clearTimeout(this.previewExpirations.get(scope));
    this.previewExpirations.delete(scope);
  }

  preview(projectId: string, runId: string, reference: string): Buffer | undefined {
    return this.previews.get(JSON.stringify([projectId, runId]))?.get(reference);
  }

  async retainPreview(projectId: string, runId: string, reference: string): Promise<string> {
    const bytes = this.preview(projectId, runId, reference);

    if (!bytes) { throw new Error('Canvas preview is unavailable for this run.'); }

    return (await this.resources.save(projectId, bytes, 'image/png', 'canvas.png', 'render', reference)).path;
  }

  async readInput (projectId: string, reference: string): Promise<{ bytes: Buffer; mimeType: string }> {
    if (isResourceReference(reference)) {
      const resource = await this.resources.read(projectId, reference);

      if (resource.bytes.length > this.maxInputBytes || !detectFormat(resource.bytes)?.mimeType.startsWith('image/')) {
        throw new Error('Media input is not a supported image or exceeds its limit.');
      }

      return resource;
    }
    throw new Error('Media input must be a project resource reference.');
  }

  async openResource(projectId: string, reference: string): Promise<{ path: string; mimeType: string; size: number } | undefined> {
    if (!isResourceReference(reference)) { return undefined; }
    try { return await this.resources.open(projectId, reference); } catch { return undefined; }
  }
  async saveExportStream (projectId: string, originalFileName: string, input: Readable): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    return this.saveUploadStream(projectId, originalFileName, input, 'exports');
  }

  async saveUploadStream (projectId: string, originalFileName: string, input: Readable, bucket: 'uploads' | 'exports' = 'uploads'): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    const chunks: Buffer[] = []; let size = 0;

    for await (const chunk of input) {
      const bytes = Buffer.from(chunk as Uint8Array) as Buffer;

      size += bytes.length; if (size > this.maxVideoBytes) { throw new Error('Uploaded asset exceeds the size limit.'); } chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks); const format = detectFormat(bytes);

    if (!format || size === 0 || bucket === 'uploads' && !['png', 'jpg', 'webp', 'mp4', 'mov', 'webm', 'mp3', 'wav', 'json'].includes(format.extension) || bucket === 'exports' && !['png', 'jpg', 'webp', 'mp4', 'gif', 'json', 'psd', 'zip'].includes(format.extension)) { throw new Error('The file format is not supported.'); }
    const limit = bucket === 'exports' && format.extension !== 'json' ? this.maxVideoBytes : format.mimeType.startsWith('image/') ? this.maxInputBytes : format.mimeType.startsWith('video/') ? this.maxVideoBytes : this.maxEffectBytes;

    if (size > limit) { throw new Error('Uploaded asset exceeds the size limit.'); }

    return this.resources.save(projectId, bytes, format.mimeType, safeOriginalFileName(originalFileName, `resource.${format.extension}`), bucket);
  }

  async saveUpload (projectId: string, originalFileName: string, bytes: Buffer): Promise<{ path: string; fileName: string; mimeType: string; size: number }> {
    const { Readable } = await import('node:stream');

    return this.saveUploadStream(projectId, originalFileName, Readable.from([bytes]));
  }
}
