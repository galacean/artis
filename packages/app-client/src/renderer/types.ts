import type { DocumentDescriptor, DocumentEditRequest, DocumentSources } from '@galacean/artis-app-protocol';

/** Specify whether the renderer faces the document or the canvas element. */
export type RendererTarget = 'document' | 'canvas-item';
/** Distinguish between built-in, official, and third-party renderers. */
export type RendererSource = 'builtin' | 'official' | 'third-party';
/** Access the declared document resources in the package by accessing the list by package path. */
export interface DocumentResources {
  url(file: string): string;
  /** Host provides an HTTP entry point, resolving relative paths within the same document snapshot. */
  previewURL?(signal?: AbortSignal): Promise<string>;
  readBytes(file: string, signal?: AbortSignal): Promise<Uint8Array>;
  readText(file: string, signal?: AbortSignal): Promise<string>;
}
/** Provide the documentation, access to resources, and cancellation signals to the renderer. */
export type DocumentContext = {
  document: DocumentDescriptor;
  resources: DocumentResources;
  signal: AbortSignal;
  annotation?: import('./annotation.js').ViewerAnnotations;
  /** Only for this presentation; not written into the document or renderer preferences. */
  locale?: string;
  config?: Readonly<import('@galacean/artis-app-protocol').PluginValues>;
  /** By hosting multiple file works, it is unrelated to the current reader. */
  archive?(signal: AbortSignal): Promise<Blob>;
  attachmentLabels?: {
    downloadOriginal: string;
    previewUnavailable: string;
    dependencyUnavailable?: string;
  };
  /** Notify the host when a mounting operation fails, and have the host replace the preview and proceed with cleanup. */
  reportError?(error: Error): void;
};
/** The renderer is handed over to the host for mounting, with the view description selected by type. */
export type DocumentView = {
  kind: 'image' | 'video';
  url: string;
} | {
  kind: 'html';
  entry: string;
  files: Record<string, string>;
  sandbox?: string;
} | {
  kind: 'html-url';
  url: string;
  sandbox?: string;
} | {
  kind: 'dom';
  mount(container: HTMLElement): void | (() => void) | Promise<void | (() => void)>;
};
/** The document editor requests a host to provide an interface for reading and writing files. Storage, authorization, baseline checks, and transactions are handled by the host. */
export interface DocumentEditHost {
  resources(document: DocumentDescriptor): DocumentResources;
  sources(revision: number, signal?: AbortSignal): Promise<DocumentSources>;
  document(revision: number, signal?: AbortSignal): Promise<DocumentDescriptor>;
  latest(signal?: AbortSignal): Promise<DocumentDescriptor>;
  commit(request: DocumentEditRequest): Promise<{
    revision: number;
  }>;
}
/** Expand the host editing capabilities to be used by the editor, based on the reading context. */
export type DocumentEditorContext = DocumentContext & {
  host: DocumentEditHost;
  /** Host can update permissions locally; editing is disabled, but selected content remains editable. */
  readOnly?: { subscribe(listener: () => void): () => void; getSnapshot(): boolean };
  onDirty(value: boolean): void;
  onBusy?(value: boolean): void;
};
/** The implementation for creating document views or editing interfaces after plugin loading. */
export type DocumentRenderer = {
  render(context: DocumentContext): DocumentView | Promise<DocumentView>;
  editor?(context: DocumentEditorContext): DocumentView | Promise<DocumentView>;
};
/** Declare renderer identity, target, file types, priority, and capabilities for automatic matching. */
export type RendererManifest = {
  id: string;
  version?: string;
  label: string;
  target: RendererTarget;
  source: RendererSource;
  priority: number;
  viewTypes?: readonly string[];
  mediaTypes: readonly string[];
  extensions?: readonly string[];
  capabilities: {
    read: boolean;
    edit: boolean;
    toolbar?: boolean;
  };
};
/** The renderer declares the file types and capabilities it supports, and loads specific implementations as needed. */
export type DocumentRendererPlugin = RendererManifest & {
  target: 'document';
  /** Only the ones listed in the open mode will be automatically selected after the user explicitly associates them. */
  manualOnly?: boolean;
  load(): Promise<DocumentRenderer>;
};
/** Open the preference for this document to enable the renderer. */
export type DocumentRendererSelection = {
  rendererId?: string;
  mode?: 'auto' | 'attachment';
};
