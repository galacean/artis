import type { AssetAttachment } from './media';
import { parseResourceReference } from './resources';

/** Identify the type identifier of a document card within the canvas element. */
export const DOCUMENT_CARD_TYPE = 'artis.document';
/** A single file within a document package, located using a relative path, has its content identified by a SHA256 hash. */
export type DocumentFile = {
  path: string;
  size: number;
  sha256: string;
  mediaType?: string;
};
/** Configure the presentation of the document on the canvas or reader. */
export type DocumentPresentation = {
  mode?: 'auto' | 'attachment';
};
/** Describe metadata for the document entry, name, media type, version, and file list. */
export type DocumentDescriptor = {
  documentId: string;
  revision: number;
  /** The content identifier of the entire document package. Use the SHA-256 hash for the integrity of a single file. */
  contentHash: string;
  title: string;
  /** The original file name displayed during download. The entry path may be generated based on the content hash internally. */
  fileName?: string;
  mediaType: string;
  /** The entry file's path within the document package should match the corresponding path in the file list. */
  entry: string;
  files: DocumentFile[];
  presentation?: DocumentPresentation;
  previewImage?: string;
  /** Specify the type of view needed by the document, to be matched by the host for reading. */
  viewType?: string;
};
/** The read-protected documents in the project, the media type of each file is confirmed by the server. */
export type ProjectDocument = Omit<DocumentDescriptor, 'files'> & { files: (DocumentFile & { mediaType: string })[] };
/** References from the canvas or project to document content. */
export type DocumentReference = Pick<DocumentDescriptor, 'documentId' | 'revision' | 'contentHash' | 'title' | 'mediaType'>;
/** One file modification request in the document editing request. */
export type DocumentEditChange = {
  kind: 'source';
  file: string;
  sha256: string;
  text: string;
} | {
  kind: 'element';
  file: string;
  sha256: string;
  selector: string;
  text?: string;
  styles?: Record<string, string>;
};
/** Collection of source files that are readable during document editing. */
export type DocumentSources = {
  documentId: string;
  revision: number;
  contentHash: string;
  entry: string;
  epoch: number;
  files: {
    path: string;
    sha256: string;
    text: string;
  }[];
};
/** The request used to submit document modifications to the project. */
export type DocumentEditRequest = {
  clientRequestId: string;
  expectedRevision: number;
  expectedHash: string;
  epoch: number;
  changes: DocumentEditChange[];
};

/** Check the format of the document media type using a regular expression. */
export const DOCUMENT_MEDIA_TYPE_PATTERN = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
/** Check whether the file path meets the document package path rule. */
export function isDocumentPath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 240 && !/[\\\0]/.test(value) && !value.startsWith('/') && value.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}
/** Determine whether a string conforms to the format of a document media type. */
export function isDocumentMediaType(value: string): boolean {
  return DOCUMENT_MEDIA_TYPE_PATTERN.test(value) && value.length <= 128;
}

/** Generate a unique identifier for the document to facilitate comparison or caching. */
export function documentKey(reference: Pick<DocumentReference, 'documentId' | 'revision' | 'contentHash'>): string {
  return `${reference.documentId}/${reference.revision}/${reference.contentHash}`;
}

/** Generate the interface cache key for the entire package based on the entry point and file list. File integrity should still be independently verified. */
export function documentPackageKey(entry: string, files: DocumentFile[]): string {
  const serialized = JSON.stringify([entry, ...files.map(file => [file.path, file.sha256, file.size]).sort((a, b) => String(a[0]) < String(b[0]) ? -1 : String(a[0]) > String(b[0]) ? 1 : 0)]);
  let value = 2166136261;

  for (let index = 0; index < serialized.length; index++) { value = Math.imul(value ^ serialized.charCodeAt(index), 16777619); }

  return `package-fnv1a-${(value >>> 0).toString(16)}`;
}

/** Extracting the canvas elements from the document description is possible. */
export type DocumentItem = { id?: string; name?: string; extension?: Record<string, unknown> };

type FileSource = { path: string; hash: string; size: number; mediaType: string };
type DocumentSource = { viewType?: string; source: string; mediaType: string; revision?: number; resources: FileSource[] };

function validFile(file: FileSource): boolean {
  return file !== null && typeof file === 'object' && isDocumentPath(file.path)
    && typeof file.hash === 'string' && /^[a-f0-9]{64}$/.test(file.hash)
    && Number.isSafeInteger(file.size) && file.size >= 0 && typeof file.mediaType === 'string';
}

/** Extracting project documents from uploaded cards or work area creations, returning undefined when no valid file information is available. */
export function describeDocument(item: DocumentItem): ProjectDocument | undefined {
  const { id, name, extension } = item;

  if (!id || !extension) { return undefined; }
  const upload = extension.artisFile as Partial<AssetAttachment> | undefined;
  const parsed = parseResourceReference(upload?.path);
  let source = extension.artisWorkspace as DocumentSource | undefined;
  let fileName: string | undefined;

  if (upload && parsed) {
    const entry = `references/${parsed.hash}${parsed.extension ? '.' + parsed.extension : ''}`;

    if (typeof upload.mimeType !== 'string' || typeof upload.size !== 'number') { return undefined; }
    fileName = typeof upload.fileName === 'string' ? upload.fileName : undefined;
    source = {
      source: entry, mediaType: upload.mimeType,
      resources: [{ path: entry, hash: parsed.hash, size: upload.size, mediaType: upload.mimeType }],
    };
  }
  if (!source || (source.revision !== undefined && (!Number.isSafeInteger(source.revision) || source.revision < 0))
    || typeof source.mediaType !== 'string' || !isDocumentPath(source.source)
    || !Array.isArray(source.resources) || !source.resources.every(validFile)) {
    return undefined;
  }
  const files = source.resources.map(({ path, hash, size, mediaType }) => ({ path, sha256: hash, size, mediaType }));
  const paths = new Set(files.map(file => file.path));

  if (!files.some(file => file.path === source.source && file.mediaType === source.mediaType) || paths.size !== files.length) { return undefined; }

  return {
    documentId: id, revision: source.revision ?? 0, contentHash: documentPackageKey(source.source, files),
    title: name ?? fileName ?? id, mediaType: source.mediaType, entry: source.source, files,
    ...(fileName ? { fileName } : {}),
    ...(typeof source.viewType === 'string' ? { viewType: source.viewType } : {}),
  };
}

/** Determine whether the document path belongs to an editable source file. The final scope is determined by the list returned by the project service. */
export function isEditableDocumentSource(path: string): boolean {
  return /^output\/.*\.(html?|css|md|txt)$/i.test(path);
}
