export type {
  DocumentDescriptor, DocumentFile, DocumentPresentation, DocumentReference, DocumentEditChange, DocumentEditRequest, DocumentSources,
} from '@galacean/artis-app-protocol';
export { documentKey, documentPackageKey, isDocumentPath, isDocumentMediaType } from '@galacean/artis-app-protocol';
export * from './types.js';
export type * from './annotation.js';
export * from './errors.js';
export * from './resources.js';
export * from './registry.js';
export * from './mount.js';
export { createDocumentFileUrlFactory, normalizeDocumentFiles, transformHTMLDocument } from './html.js';
