import { isPluginPackageFile } from '@galacean/artis-app-protocol';
import type { DocumentDescriptor } from '@galacean/artis-app-protocol';
import type { DocumentContext, DocumentRenderer, DocumentRendererPlugin, DocumentRendererSelection, DocumentView } from './types.js';
import { DocumentDependencyError } from './errors.js';

/** Extract the lowercase extension of the entry file, keeping the leading dot. Returns an empty string on no match. */
export function documentExtension(entry: string): string {
  return entry.toLowerCase().match(/\.[a-z0-9_-]+$/)?.[0] ?? '';
}

/** Create an attachment view that can be used when no available renderer is found or when rendering fails. */
function attachment(context: DocumentContext, error?: unknown): DocumentView {
  return {
    kind: 'dom', mount: container => {
      const doc = container.ownerDocument;
      const filename = context.document.fileName ?? context.document.entry.split('/').pop() ?? context.document.entry;
      const extension = documentExtension(filename).slice(1).toUpperCase();
      const content = doc.createElement('section');

      content.className = 'document-attachment';
      const details = doc.createElement('div');

      details.className = 'document-attachment-details';
      const badge = doc.createElement('span');

      badge.className = 'document-attachment-badge';
      badge.textContent = extension || 'FILE';
      badge.setAttribute('aria-hidden', 'true');
      const title = doc.createElement('h3');

      title.className = 'document-attachment-title';
      title.textContent = context.document.title;
      const name = doc.createElement('div');

      name.className = 'document-attachment-name';
      name.dir = 'auto';
      name.textContent = filename;
      const size = context.document.files.find(file => file.path === context.document.entry)?.size;
      const metadata = doc.createElement('span');

      metadata.className = 'document-attachment-meta';
      const information = [extension || context.document.mediaType];

      if (size !== undefined && Number.isFinite(size) && size >= 0) {
        const unit = size < 1024 ? 0 : Math.min(3, Math.floor(Math.log(size) / Math.log(1024)));

        information.push(`${new Intl.NumberFormat(context.locale, { maximumFractionDigits: unit === 0 ? 0 : 1 }).format(size / 1024 ** unit)} ${['B', 'KiB', 'MiB', 'GiB'][unit]}`);
      }
      metadata.textContent = information.join(' · ');
      details.append(title, ...(context.document.title === filename ? [] : [name]), metadata);
      const download = doc.createElement('a');

      download.className = 'document-attachment-download';
      download.textContent = context.attachmentLabels?.downloadOriginal ?? '下载原文件';
      download.href = context.resources.url(context.document.entry);
      download.download = filename;
      download.target = '_blank';
      download.rel = 'noreferrer';
      const target = new URL(download.href, doc.baseURI);

      target.searchParams.set('download', '1');
      target.searchParams.set('name', download.download);
      download.href = target.href;
      const bundle = context.document.viewType && context.document.files.length > 1 ? context.archive : undefined;
      const packageFile = isPluginPackageFile(context.document.fileName ?? context.document.entry);

      if (bundle || packageFile) {
        const label = bundle ? download.textContent + ' · ZIP' : download.textContent;
        const generate = bundle ?? (async (signal: AbortSignal) =>
          new Blob([new Uint8Array(await context.resources.readBytes(context.document.entry, signal))], { type: 'application/json' }));

        download.textContent = label;
        download.onclick = event => {
          event.preventDefault();
          if (download.getAttribute('aria-busy') === 'true') { return; }
          download.setAttribute('aria-busy', 'true');
          download.textContent = '…';
          void generate(context.signal).then(blob => {
            if (context.signal.aborted) { return; }
            const url = URL.createObjectURL(blob);
            const link = doc.createElement('a');

            link.href = url;
            link.download = bundle ? filename.replace(/\.[^.]+$/, '') + '.zip' : filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            download.textContent = label;
          }).catch(() => {
            // If a dependency is lost, keep the entry file accessible.
            download.onclick = null;
            download.textContent = context.attachmentLabels?.downloadOriginal ?? '下载原文件';
          }).finally(() => download.removeAttribute('aria-busy'));
        };
      }
      const image = context.document.previewImage ? doc.createElement('img') : undefined;

      if (image) {
        image.src = context.resources.url(context.document.previewImage!);
        image.alt = context.document.title;
        image.className = 'document-attachment-preview';
      }
      content.append(badge, details, ...(image ? [image] : []));
      if (error) {
        const message = doc.createElement('p');

        message.className = 'document-attachment-error';
        message.textContent = error instanceof DocumentDependencyError
          ? context.attachmentLabels?.dependencyUnavailable ?? '预览所需的资源未包含在包内，请补齐依赖。原文件仍可下载。'
          : context.attachmentLabels?.previewUnavailable ?? '内容预览不可用，原文件仍可下载。';
        message.setAttribute('role', 'alert');
        content.append(message);
      }
      content.append(download);
      container.append(content);

      return () => content.remove();
    },
  };
}
/** Manages the registration, matching, and loading of renderers for a single host, with versioning of the registry independent of the document version. */
export class DocumentRendererRegistry {
  private defaults = new Map<string, DocumentRendererSelection>();
  private readonly plugins = new Map<string, DocumentRendererPlugin>();
  private readonly loaded = new Map<string, Promise<DocumentRenderer>>();
  private readonly listeners = new Set<() => void>();
  revision = 0;
  /** Register the plugin as the current host, and return the function to unregister it. */
  register(plugin: DocumentRendererPlugin): () => void {
    if (!plugin.id || this.plugins.has(plugin.id)) {
      throw new Error(`Duplicate document renderer: ${plugin.id}`);
    }
    this.plugins.set(plugin.id, plugin);
    this.changed();

    return () => {
      if (this.plugins.get(plugin.id) === plugin) {
        this.plugins.delete(plugin.id);
        this.loaded.delete(plugin.id);
        this.changed();
      }
    };
  }
  /** Remove plugin by ID; return false if not found. */
  unregister(id: string): boolean {
    if (!this.plugins.delete(id)) {
      return false;
    }
    this.loaded.delete(id);
    this.changed();

    return true;
  }
  /** Listen for changes to the registry and return the function to unsubscribe. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => { this.listeners.delete(listener); };
  }
  private changed(): void {
    this.revision++;
    for (const listener of this.listeners) {
      listener();
    }
  }
  /** Update the default reader mapping of the current host, keeping the document content and version unchanged. */
  setDefaults(defaults: ReadonlyMap<string, DocumentRendererSelection>): void {
    this.defaults = new Map(defaults);
    this.changed();
  }

  /** List available renderers based on media type, entry point, and view type. */
  candidates(document: Pick<DocumentDescriptor, 'mediaType' | 'entry' | 'viewType'>): DocumentRendererPlugin[] {
    const extension = documentExtension(document.entry);
    const generic = document.mediaType === 'application/octet-stream' || document.mediaType === '';

    return [...this.plugins.values()].filter(plugin => {
      if (plugin.target !== 'document' || !plugin.capabilities.read) { return false; }
      if (document.viewType && plugin.viewTypes?.includes(document.viewType)) { return true; }
      if (plugin.viewTypes && !plugin.manualOnly) { return false; }
      const mediaTypeMatches = plugin.mediaTypes.some(type => type === '*' || type === document.mediaType || type.endsWith('/*') && document.mediaType.startsWith(type.slice(0, -1)));
      const extensionMatches = plugin.extensions?.some(value => value.toLowerCase() === extension) === true;

      return mediaTypeMatches || (generic && extensionMatches);
    })
      .sort((left, right) => Number(!!right.viewTypes?.includes(document.viewType ?? '')) - Number(!!left.viewTypes?.includes(document.viewType ?? '')) || right.priority - left.priority || left.id.localeCompare(right.id));
  }
  /** Find non-third-party plugins that support editing, even if the document is opened as an attachment or by a third-party reader, allowing independent selection of the editor. */
  editor(document: Pick<DocumentDescriptor, 'mediaType' | 'entry' | 'viewType'>): DocumentRendererPlugin | undefined {
    return this.candidates(document).find(plugin => plugin.capabilities.edit && plugin.source !== 'third-party');
  }

  /** Combine document information with the current open preferences to render, returning `undefined` when not found. */
  select(document: Pick<DocumentDescriptor, 'mediaType' | 'entry' | 'viewType' | 'presentation' | 'fileName'>, selection: DocumentRendererSelection = {}): DocumentRendererPlugin | undefined {
    const generic = document.mediaType === 'application/octet-stream' || document.mediaType === '';
    const preference = (generic ? this.defaults.get(documentExtension(document.entry)) : undefined) ?? this.defaults.get(document.mediaType);

    // Extension packages are inert downloads, never preview or execute their payload on the canvas.
    if (isPluginPackageFile(document.fileName ?? document.entry)) { return undefined; }
    if (selection.mode === 'attachment') { return undefined; }
    const candidates = this.candidates(document);
    const explicit = candidates.find(plugin => plugin.id === selection.rendererId);

    if (explicit) { return explicit; }
    if (!selection.mode && document.presentation?.mode === 'attachment') { return undefined; }
    // A declared type identifies a business document. A generic JSON preference must not change it.
    const type = document.viewType;

    if (type) {
      const typed = candidates.find(plugin => plugin.viewTypes?.includes(type));

      if (typed) { return typed; }
      if (document.mediaType === 'application/json' || type.startsWith('user-')) { return undefined; }
    }
    if (selection.mode !== 'auto') {
      if (preference?.mode === 'attachment') { return undefined; }
      const preferred = candidates.find(plugin => plugin.id === preference?.rendererId);

      if (preferred) { return preferred; }
    }

    return candidates.find(plugin => plugin.manualOnly !== true);
  }
  /** Summarize the file types and capabilities supported by registered readers. */
  capabilities(): {
    id: string;
    version?: string;
    label: string;
    target: 'document';
    source: DocumentRendererPlugin['source'];
    mediaTypes: readonly string[];
    extensions?: readonly string[];
    read: boolean;
    edit: boolean;
    toolbar?: boolean;
  }[] {
    return [...this.plugins.values()].map(plugin => ({ id: plugin.id, version: plugin.version, label: plugin.label, target: plugin.target, source: plugin.source, mediaTypes: plugin.mediaTypes, extensions: plugin.extensions, ...plugin.capabilities }));
  }
  /** Load plugins on demand to reuse results for the same registration item. */
  async implementation(plugin: DocumentRendererPlugin): Promise<DocumentRenderer> {
    let pending = this.loaded.get(plugin.id);

    if (!pending) {
      pending = plugin.load();
      this.loaded.set(plugin.id, pending);
      void pending.catch(() => {
        if (this.loaded.get(plugin.id) === pending) {
          this.loaded.delete(plugin.id);
        }
      });
    }

    return pending;
  }
  /** Select and load the renderer to preview the document. Return to the attachment view when the document cannot be previewed. */
  async render(context: DocumentContext, selection: DocumentRendererSelection = {}): Promise<{
    view: DocumentView;
    rendererId?: string;
    error?: unknown;
  }> {
    const plugin = this.select(context.document, selection);

    if (!plugin) {
      return { view: attachment(context) };
    }
    try {
      const implementation = await this.implementation(plugin);
      const view = await implementation.render(context);

      if (context.signal.aborted) {
        throw context.signal.reason;
      }

      return { view, rendererId: plugin.id };
    } catch (error) {
      if (context.signal.aborted) {
        throw error;
      }

      const fallback = this.candidates(context.document).find(candidate =>
        candidate !== plugin && candidate.manualOnly !== true && (candidate.source === 'builtin' || candidate.source === 'official'));

      if (fallback) {
        try {
          const implementation = await this.implementation(fallback);
          const view = await implementation.render(context);

          return { view, rendererId: fallback.id, error };
        } catch {
          if (context.signal.aborted) { throw context.signal.reason; }
        }
      }

      return { view: attachment(context, error), error };
    }
  }
}
export { attachment as createAttachmentView };
