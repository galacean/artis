import { RESOURCE_REFERENCE_TOKEN_PATTERN } from '@galacean/artis-app-protocol';
import { ArtisItemType } from '@galacean/artis';
import type { CardHTML, CardItem, CardTypeConfig, ItemSchema } from '@galacean/artis';
import { createHtmlStreamLoadingShellDocument } from '@galacean/design-system-ui';
import { streamDraft } from './stream.js';
import type { DesignSystemRef, UIArtifactDocumentResponse, UIArtifactRef, UIArtifactSummary, UIDraftPreviewResponse } from '../protocol.js';
import { annotationReceiver, designSurface } from './annotations.js';
import type { AnnotationHost } from './annotations.js';

/** The extension key for saving UI design metadata into the canvas element. */
export const UI_DESIGN_EXTENSION_KEY = 'uiDesign';
/** Identify the type identifier of an HTML interface artwork card. */
export const UI_HTML_CARD_TYPE = 'agent.ui.html';
/** Identify the type identifier of the preview card in the design system. */
export const UI_DESIGN_SYSTEM_CARD_TYPE = 'agent.ui.design-system';

/** The interface can export to HTML, Markdown, or ZIP. */
export type UIArtifactExportFormat = 'html' | 'markdown' | 'zip'

/** Associate the canvas card with the design workflow and the work. */
export type UIDesignCardReference = {
  schemaVersion: 1;
  artifactRef: UIArtifactRef;
  kind: 'html' | 'design-system';
  logicalViewport: { width: number; height: number };
  draftWorkflowId?: string;
  designSystemRef?: DesignSystemRef;
  title?: string;
}

/** The interface displays the actual document content. */
export type ResolvedUIArtifactDocument = UIArtifactDocumentResponse['artifact'];

type UIImageArtifactReference = Omit<UIDesignCardReference, 'kind'> & { kind: 'image' };

/** Design the card for current document, version, and display status. */
export type UIDesignCardDocumentState = {
  draft?: UIDraftPreviewResponse;
  artifact?: ResolvedUIArtifactDocument;
  error?: string;
}

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' blob:",
  "style-src 'unsafe-inline' data: blob:",
  'img-src data: blob:',
  'font-src data: blob:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

type MessageKey =
  | 'canvas:canvasTextSizeSelect.fontSize'
  | 'canvas:canvasRichText.color'
  | 'canvas:canvasTextToolbar.bold'
  | 'canvas:canvasSelectionToolbar.alignment'
  | 'canvas:canvasSelectionToolbar.leftAligned'
  | 'canvas:canvasSelectionToolbar.rightAligned'
  | 'canvas:canvasTextToolbar.centerAlignment'
  | 'canvas:uiDesignCard.designSpecification'
  | 'canvas:uiDesignCard.designSpecificationIsMissingDesignMdAnd'
  | 'canvas:uiDesignCard.prototypeDraft'
  | 'canvas:uiDesignCard.prototypeEntryFileIsMissingOrInvalid'
  | 'canvas:uiDesignCard.uiCanvasCardReferenceIsInvalidTry'
  | 'canvas:uiDesignCard.uiProductIsNotLoadedTryAgain'
  | 'canvas:uiDesignCard.uiProductLoadingFailedRefreshProjectAnd'
  | 'canvas:uiDesignCard.uiProductVersionOrContentVerificationFailed'
  | 'canvas:uiDesignCard.uiPrototype';

/** Check if the input can be used as a reference for a design card. */
export function isUIDesignCardReference (value: unknown): value is UIDesignCardReference {
  return isUIArtifactReference(value) && value.kind !== 'image';
}

function isUIArtifactReference (value: unknown): value is UIDesignCardReference | UIImageArtifactReference {
  if (!isRecord(value) || value.schemaVersion !== 1 ||
    (value.kind !== 'html' && value.kind !== 'design-system' && value.kind !== 'image') ||
    !isPositiveDimensionPair(value.logicalViewport) ||
    !isArtifactRef(value.artifactRef) ||
    Object.keys(value).some(key => !['schemaVersion', 'artifactRef', 'kind', 'logicalViewport', 'designSystemRef', 'title', 'draftWorkflowId'].includes(key))) {
    return false;
  }
  if (value.title !== undefined && (typeof value.title !== 'string' || value.title.length > 256)) {
    return false;
  }
  if (value.draftWorkflowId !== undefined &&
    (typeof value.draftWorkflowId !== 'string' || value.draftWorkflowId.length === 0 || value.draftWorkflowId.length > 128)) {
    return false;
  }
  if (value.designSystemRef !== undefined &&
    (!isRecord(value.designSystemRef) || typeof value.designSystemRef.id !== 'string' ||
      !/^(?:builtin:|project:)[A-Za-z0-9._-]{1,128}$/.test(value.designSystemRef.id) ||
      !Number.isInteger(value.designSystemRef.revision) || Number(value.designSystemRef.revision) < 1 ||
      typeof value.designSystemRef.contentHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.designSystemRef.contentHash) ||
      Object.keys(value.designSystemRef).some(key => !['id', 'revision', 'contentHash'].includes(key)))) {
    return false;
  }

  return true;
}

/** Check if the canvas element is a recognized design card. */
export function isUIDesignCardSchema (item: ItemSchema): boolean {
  const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

  return item.type === ArtisItemType.CARD &&
    (item.property.cardType === UI_HTML_CARD_TYPE || item.property.cardType === UI_DESIGN_SYSTEM_CARD_TYPE) &&
    isUIDesignCardReference(extension);
}

function isArtifactRef (value: unknown): value is UIArtifactRef {
  return isRecord(value) &&
    typeof value.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value.id) &&
    Number.isInteger(value.revision) && Number(value.revision) > 0 &&
    typeof value.contentHash === 'string' && /^[a-f0-9]{64}$/.test(value.contentHash);
}

function isPositiveDimensionPair (value: unknown): value is { width: number; height: number } {
  return isRecord(value) &&
    typeof value.width === 'number' && Number.isInteger(value.width) && value.width > 0 && value.width <= 8192 &&
    typeof value.height === 'number' && Number.isInteger(value.height) && value.height > 0 && value.height <= 8192;
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Create an adapter that converts the design system into a card layout on the canvas. */
export function createDesignCards({ t, getLocale, appPath, projectAssetURL }: {
  t(key: MessageKey, values?: Record<string, string | number>): string;
  getLocale(): string;
  appPath(path: string): string;
  projectAssetURL(projectId: string, reference: string): string | undefined;
}) {
  function uiArtifactCacheKey (projectId: string, reference: UIArtifactRef): string {
    return `${projectId}/${reference.id}/${reference.revision}/${reference.contentHash}`;
  }

  function withUIArtifactAttachLock<T> (
    inFlight: Map<string, Promise<T>>,
    key: string,
    attach: () => Promise<T>,
  ): Promise<T> {
    const existing = inFlight.get(key);

    if (existing) {
      return existing;
    }
    const promise = Promise.resolve().then(attach).then(
      result => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }

        return result;
      },
      error => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }

        throw error;
      },
    );

    inFlight.set(key, promise);

    return promise;
  }

  function collectUIDesignCardReferences (items: ItemSchema[]): UIArtifactRef[] {
    const references = new Map<string, UIArtifactRef>();

    for (const item of items) {
      if (item.type !== ArtisItemType.CARD || (item.property.cardType !== UI_HTML_CARD_TYPE && item.property.cardType !== UI_DESIGN_SYSTEM_CARD_TYPE)) {
        continue;
      }
      const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

      if (isUIDesignCardReference(extension) && !extension.draftWorkflowId) {
        references.set(uiArtifactCacheKey('', extension.artifactRef), extension.artifactRef);
      }
    }

    return [...references.values()];
  }

  function isUIArtifactAttached (items: ItemSchema[], reference: UIArtifactRef): boolean {
    return items.some(item => {
      if (item.type === ArtisItemType.SPRITE) {
        const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

        return isUIArtifactReference(extension) && extension.kind === 'image' &&
          extension.artifactRef.id === reference.id &&
          extension.artifactRef.revision === reference.revision &&
          extension.artifactRef.contentHash === reference.contentHash;
      }
      if (item.type !== ArtisItemType.CARD ||
        (item.property.cardType !== UI_HTML_CARD_TYPE && item.property.cardType !== UI_DESIGN_SYSTEM_CARD_TYPE)) {
        return false;
      }

      const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

      return isUIDesignCardReference(extension) &&
        extension.artifactRef.id === reference.id &&
        extension.artifactRef.revision === reference.revision &&
        extension.artifactRef.contentHash === reference.contentHash;
    });
  }

  function isUIDraftCardSchema (item: ItemSchema): boolean {
    const extension = item.extension?.[UI_DESIGN_EXTENSION_KEY];

    return isUIDesignCardSchema(item) && isUIDesignCardReference(extension) && Boolean(extension.draftWorkflowId);
  }

  function createUIDraftCardReference (workflowId: string, logicalViewport: { width: number; height: number }, stateVersion = 1): UIDesignCardReference {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,121}$/.test(workflowId) || !isPositiveDimensionPair(logicalViewport) || !Number.isInteger(stateVersion) || stateVersion < 0) {
      throw new Error('UI draft card input is invalid.');
    }

    return {
      schemaVersion: 1,
      artifactRef: { id: `draft-${workflowId}`, revision: Math.max(1, stateVersion), contentHash: '0'.repeat(64) },
      kind: 'html',
      logicalViewport,
      title: t('canvas:uiDesignCard.prototypeDraft'),
      draftWorkflowId: workflowId,
    };
  }

  function createUIDraftCardSchema (
    workflowId: string,
    logicalViewport: { width: number; height: number },
    position: [number, number],
    id: string,
    stateVersion = 1,
  ): ItemSchema {
    if (!position.every(Number.isFinite) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
      throw new Error('UI draft card position or id is invalid.');
    }

    return {
      type: ArtisItemType.CARD,
      id,
      name: t('canvas:uiDesignCard.prototypeDraft'),
      extension: { [UI_DESIGN_EXTENSION_KEY]: createUIDraftCardReference(workflowId, logicalViewport, stateVersion) },
      property: {
        cardType: UI_HTML_CARD_TYPE,
        width: logicalViewport.width,
        height: logicalViewport.height,
        position,
        autoHeight: false,
      },
    };
  }

  function createUIDraftCardDocument (preview: UIDraftPreviewResponse): ResolvedUIArtifactDocument {
    const reference = createUIDraftCardReference(preview.workflowId, preview.logicalViewport, preview.stateVersion);
    const loadingShell = createHtmlStreamLoadingShellDocument({
      logicalViewport: preview.logicalViewport,
      lang: getLocale(),
      dir: 'ltr',
      pageId: preview.workflowId,
      pageTitle: t('canvas:uiDesignCard.prototypeDraft'),
    });
    const loadingSurface = '<section class="hm-generator-loading-card" data-loading-layout="full-card" aria-hidden="true"></section>';
    const streamedContent = preview.content
      ? loadingShell.replace(loadingSurface, preview.content)
      : loadingShell;
    const content = preview.status === 'running' ? streamedContent : preview.content;

    return {
      artifactRef: reference.artifactRef,
      kind: 'html',
      renderer: 'html',
      title: t('canvas:uiDesignCard.prototypeDraft'),
      entry: 'index.html',
      files: {
        'index.html': content,
      },
    };
  }

  function getUIDraftCardWorkflowId (item: ItemSchema): string | undefined {
    const reference = item.extension?.[UI_DESIGN_EXTENSION_KEY];

    return isUIDraftCardSchema(item) && isUIDesignCardReference(reference) ? reference.draftWorkflowId : undefined;
  }

  function canReplaceUIArtifactCard (item: ItemSchema, artifact: UIArtifactSummary, workflowId?: string): boolean {
    if (artifact.kind === 'image' ||
        item.type !== ArtisItemType.CARD ||
        (item.property.cardType !== UI_HTML_CARD_TYPE && item.property.cardType !== UI_DESIGN_SYSTEM_CARD_TYPE)) {
      return false;
    }
    const reference = item.extension?.[UI_DESIGN_EXTENSION_KEY];

    return isUIDesignCardReference(reference) && (reference.draftWorkflowId
      ? workflowId !== undefined && reference.draftWorkflowId === workflowId && artifact.kind === 'html'
      :
      reference.artifactRef.id === artifact.id &&
      reference.kind === artifact.kind);
  }

  function findAttachedUIArtifact (items: ItemSchema[], reference: UIArtifactRef): ItemSchema | undefined {
    return items.find(item => item.id && isUIArtifactAttached([item], reference));
  }

  function createUIDesignCardTypes (
    projectId: string,
    documents: ReadonlyMap<string, UIDesignCardDocumentState>,
    host: AnnotationHost,
  ): CardTypeConfig[] {
    return [
      createCardType(UI_HTML_CARD_TYPE, t('canvas:uiDesignCard.uiPrototype'), 'html', projectId, documents, host),
      createCardType(UI_DESIGN_SYSTEM_CARD_TYPE, t('canvas:uiDesignCard.designSpecification'), 'design-system', projectId, documents, host),
    ];
  }

  function createUIDesignCardSchema (
    artifact: UIArtifactSummary,
    logicalViewport: { width: number; height: number },
    position: [number, number],
    id: string,
  ): ItemSchema {
    if (artifact.kind === 'image') {
      throw new Error('Visual artifacts are not supported as HTML Canvas cards.');
    }
    if (!isPositiveDimensionPair(logicalViewport) ||
      (artifact.kind === 'html' && artifact.renderer !== 'html') ||
      (artifact.kind === 'design-system' && artifact.renderer !== 'design-system') ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(artifact.id) ||
      !Number.isInteger(artifact.revision) || artifact.revision < 1 ||
      !/^[a-f0-9]{64}$/.test(artifact.contentHash) ||
      !artifact.title || artifact.title.length > 256 ||
      position.length !== 2 || !position.every(Number.isFinite) ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
      throw new Error('UI artifact Canvas card input is invalid.');
    }
    const kind = artifact.kind;
    const reference = createUIDesignCardReference(artifact, logicalViewport);

    return {
      type: ArtisItemType.CARD,
      id,
      name: artifact.title,
      extension: {
        [UI_DESIGN_EXTENSION_KEY]: reference,
        artisPublished: reference.artifactRef,
      },
      property: {
        cardType: kind === 'html' ? UI_HTML_CARD_TYPE : UI_DESIGN_SYSTEM_CARD_TYPE,
        width: logicalViewport.width,
        height: logicalViewport.height,
        position,
        autoHeight: false,
      },
    } satisfies ItemSchema;
  }

  async function attachUIImageArtifact (options: {
    artifact: UIArtifactSummary;
    logicalViewport: { width: number; height: number };
    getItems: () => ItemSchema[];
    loadImage: () => Promise<string>;
    createItem: (schema: ItemSchema) => Promise<void>;
    flush: () => Promise<void>;
    assertWritable: () => void;
    createId: () => string;
  }): Promise<string> {
    options.assertWritable();
    const existing = findAttachedUIArtifact(options.getItems(), options.artifact);

    if (existing?.id) {
      await options.flush();

      return existing.id;
    }
    const reference: UIImageArtifactReference = {
      schemaVersion: 1,
      artifactRef: { id: options.artifact.id, revision: options.artifact.revision, contentHash: options.artifact.contentHash },
      kind: 'image',
      title: options.artifact.title,
      logicalViewport: options.logicalViewport,
    };
    const id = options.createId();

    if (options.artifact.kind !== 'image' || options.artifact.renderer !== 'image' ||
      !isUIArtifactReference(reference) || !options.artifact.title.trim() ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id)) {
      throw new Error('UI image artifact input is invalid.');
    }
    const image = await options.loadImage();

    options.assertWritable();
    const items = options.getItems();
    const attachedDuringRead = findAttachedUIArtifact(items, options.artifact);

    if (attachedDuringRead?.id) {
      await options.flush();

      return attachedDuringRead.id;
    }
    const rightmost = items.reduce((right, item) => {
      const property = item.property;

      return 'position' in property && Array.isArray(property.position) &&
        typeof property.position[0] === 'number' && 'width' in property && typeof property.width === 'number'
        ? Math.max(right, property.position[0] + property.width) : right;
    }, 0);

    await options.createItem({
      type: ArtisItemType.SPRITE,
      id,
      name: options.artifact.title,
      extension: { [UI_DESIGN_EXTENSION_KEY]: reference },
      property: {
        image,
        sizeMode: 'auto',
        position: [rightmost + 80, 80],
      },
    });
    options.assertWritable();
    await options.flush();

    return id;
  }

  async function attachUIArtifactCard (options: {
    artifact: UIArtifactSummary;
    logicalViewport: { width: number; height: number };
    getItems: () => ItemSchema[];
    loadDocument: (reference: UIArtifactRef) => Promise<ResolvedUIArtifactDocument>;
    cacheDocument: (artifact: ResolvedUIArtifactDocument) => void;
    createItem: (schema: ItemSchema) => Promise<void>;
    targetItemId?: string;
    targetDraftWorkflowId?: string;
    updateItem: (itemId: string, reference: UIDesignCardReference, name: string) => Promise<void>;
    flush: () => Promise<void>;
    assertWritable: () => void;
    createId: () => string;
  }): Promise<string> {
    options.assertWritable();
    const existing = findAttachedUIArtifact(options.getItems(), options.artifact);

    if (existing?.id) {
      await options.flush();

      return existing.id;
    }
    const document = await options.loadDocument(options.artifact);

    options.assertWritable();
    const items = options.getItems();
    const attachedDuringRead = findAttachedUIArtifact(items, options.artifact);

    if (attachedDuringRead?.id) {
      await options.flush();

      return attachedDuringRead.id;
    }
    options.cacheDocument(document);
    const replaceTarget = options.targetItemId
      ? items.find(item => item.id === options.targetItemId && canReplaceUIArtifactCard(item, options.artifact, options.targetDraftWorkflowId))
      : undefined;

    if (replaceTarget?.id) {
      const previousReference = replaceTarget.extension?.[UI_DESIGN_EXTENSION_KEY];
      const name = isUIDesignCardReference(previousReference) && replaceTarget.name === previousReference.title
        ? options.artifact.title
        : replaceTarget.name ?? options.artifact.title;

      await options.updateItem(replaceTarget.id, createUIDesignCardReference(options.artifact, options.logicalViewport), name);
      options.assertWritable();
      await options.flush();

      return replaceTarget.id;
    }
    const rightmost = items.reduce((right, item) => {
      const property = item.property;

      if (!('position' in property) || !('width' in property) ||
        !Array.isArray(property.position) || typeof property.position[0] !== 'number' ||
        typeof property.width !== 'number') {
        return right;
      }

      return Math.max(right, property.position[0] + property.width);
    }, 0);
    const schema = createUIDesignCardSchema(
      options.artifact,
      options.logicalViewport,
      [rightmost + 80, 80],
      options.createId(),
    );

    await options.createItem(schema);
    options.assertWritable();
    await options.flush();

    return schema.id!;
  }

  function createUIDesignCardReference (
    artifact: UIArtifactSummary,
    logicalViewport: { width: number; height: number },
  ): UIDesignCardReference {
    if (artifact.kind === 'image') {
      throw new Error('Visual artifacts cannot be referenced by UI Canvas cards.');
    }

    return {
      schemaVersion: 1,
      artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
      kind: artifact.kind,
      logicalViewport,
      title: artifact.title,
    };
  }

  function createUIArtifactCardDocument (artifact: ResolvedUIArtifactDocument, projectId?: string): CardHTML {
    if (artifact.kind === 'design-system') {
      const markdown = artifact.files['DESIGN.md'];

      if (markdown === undefined) {
        return createErrorDocument(t('canvas:uiDesignCard.designSpecificationIsMissingDesignMdAnd'));
      }
      const escaped = escapeHTML(markdown);

      return {
        content: {
          kind: 'document',
          entry: 'index.html',
          files: {
            'index.html': `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHTML(artifact.title)}</title></head><body><main><h1>${escapeHTML(artifact.title)}</h1><pre>${escaped}</pre></main></body></html>`,
          },
          sandbox: '',
        },
      };
    }
    const entry = artifact.entry ?? 'index.html';
    const source = artifact.files[entry];

    if (source === undefined || !isSafeHTMLEntry(entry)) {
      return createErrorDocument(t('canvas:uiDesignCard.prototypeEntryFileIsMissingOrInvalid'));
    }
    const files = { ...artifact.files, [entry]: secureUIArtifactHTML(source, projectId) };

    return {
      content: {
        kind: 'document',
        entry,
        files,
        sandbox: 'allow-scripts',
        allowAnchorNavigation: false,
      },
    };
  }

  function createUIArtifactCardErrorDocument (message: string): CardHTML {
    return createErrorDocument(message);
  }

  async function loadUIDesignCardDocuments (
    projectId: string,
    items: ItemSchema[],
    load: (reference: UIArtifactRef, signal: AbortSignal) => Promise<ResolvedUIArtifactDocument>,
    signal: AbortSignal,
  ): Promise<Map<string, UIDesignCardDocumentState>> {
    const references = collectUIDesignCardReferences(items);
    const documents = new Map<string, UIDesignCardDocumentState>();

    for (let index = 0; index < references.length; index += 4) {
      const batch = references.slice(index, index + 4);

      await Promise.all(batch.map(async reference => {
        const key = uiArtifactCacheKey(projectId, reference);

        try {
          const artifact = await load(reference, signal);

          documents.set(key, { artifact });
        } catch (error) {
          if (signal.aborted) {
            throw error;
          }
          documents.set(key, {
            error: error instanceof Error ? error.message : t('canvas:uiDesignCard.uiProductLoadingFailedRefreshProjectAnd'),
          });
        }
      }));
    }

    return documents;
  }

  function createCardType (
    type: string,
    label: string,
    kind: UIDesignCardReference['kind'],
    projectId: string,
    documents: ReadonlyMap<string, UIDesignCardDocumentState>,
    host: AnnotationHost,
  ): CardTypeConfig {
    // SDK queries html() for layout as well as mounting. Reuse the registration
    // for a mounted revision so pan/zoom cannot detach an open preview.
    const mounted = new Map<string, { artifact: ResolvedUIArtifactDocument; document: CardHTML }>();

    return {
      type,
      label,
      iconUrl: appPath('brand/artis-mark-light.svg'),
      autoHeight: false,
      autoScale: false,
      editable: kind === 'html',
      focusMode: 'fit',
      html: (item: CardItem) => {
        const extension = item.getExtension(UI_DESIGN_EXTENSION_KEY);

        if (!isUIDesignCardReference(extension) || extension.kind !== kind) {
          return createErrorDocument(t('canvas:uiDesignCard.uiCanvasCardReferenceIsInvalidTry'));
        }

        const state = documents.get(uiArtifactCacheKey(projectId, extension.artifactRef));

        if (!state?.artifact) {
          return createErrorDocument(state?.error ?? t('canvas:uiDesignCard.uiProductIsNotLoadedTryAgain'));
        }
        const { artifact } = state;

        if (artifact.kind !== kind ||
          artifact.artifactRef.id !== extension.artifactRef.id ||
          artifact.artifactRef.revision !== extension.artifactRef.revision ||
          artifact.artifactRef.contentHash !== extension.artifactRef.contentHash) {
          return createErrorDocument(t('canvas:uiDesignCard.uiProductVersionOrContentVerificationFailed'));
        }

        const cached = mounted.get(item.id);

        if (cached?.artifact === artifact) { return cached.document; }
        const document = createUIArtifactCardDocument(artifact, projectId);

        if (state.draft) { return streamDraft(document, state.draft); }
        const { content } = document;

        if (content.kind === 'document' && content.sandbox === 'allow-scripts') {
          const registration = host.annotations(item.id).registerSurface(designSurface(() => host.artis()?.htmlCard.getWindow(item.id), {
            color: t('canvas:canvasRichText.color'), size: t('canvas:canvasTextSizeSelect.fontSize'),
            bold: t('canvas:canvasTextToolbar.bold'), align: t('canvas:canvasSelectionToolbar.alignment'),
            left: t('canvas:canvasSelectionToolbar.leftAligned'), right: t('canvas:canvasSelectionToolbar.rightAligned'),
            center: t('canvas:canvasTextToolbar.centerAlignment'),
          }, artifact.artifactRef.contentHash));

          content.files[content.entry] += annotationReceiver;
          mounted.set(item.id, { artifact, document });
          content.cleanup = () => {
            if (mounted.get(item.id)?.document === document) { mounted.delete(item.id); }
            registration.dispose();
          };
        }

        return document;
      },
    };
  }

  function secureUIArtifactHTML (html: string, projectId?: string): string {
    const imageOrigins = new Set<string>();
    const mediaOrigins = new Set<string>();
    const resolvedHTML = projectId
      ? html.replace(RESOURCE_REFERENCE_TOKEN_PATTERN, reference => {
        const url = projectAssetURL(projectId, reference);

        if (!url) {
          return reference;
        }
        const origin = new URL(url).origin;

        imageOrigins.add(origin);
        mediaOrigins.add(origin);

        return url;
      })
      : html;
    const withoutOverrides = resolvedHTML.replace(/<(?:base|meta)\b[^>]*>/gi, tag => {
      if (/^<base\b/i.test(tag) || /\bhttp-equiv\b/i.test(tag)) {
        return '';
      }

      return tag;
    });
    const imageSources = [...imageOrigins].join(' ');
    const mediaSources = [...mediaOrigins].join(' ');
    const contentSecurityPolicy = CSP
      .replace('img-src data: blob:', `img-src data: blob:${imageSources ? ` ${imageSources}` : ''}`)
      .replace('media-src data: blob:', `media-src data: blob:${mediaSources ? ` ${mediaSources}` : ''}`);
    const policy = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}">`;
    const head = /<head\b[^>]*>/i;

    return head.test(withoutOverrides)
      ? withoutOverrides.replace(head, match => `${match}${policy}`)
      : `${policy}${withoutOverrides}`;
  }

  function createErrorDocument (message: string): CardHTML {
    return {
      content: {
        kind: 'document',
        entry: 'index.html',
        files: {
          'index.html': `<!doctype html><html><head><meta charset="utf-8"></head><body><main role="status">${escapeHTML(message)}</main></body></html>`,
        },
        sandbox: '',
      },
    };
  }

  function isSafeHTMLEntry (entry: string): boolean {
    return /^[A-Za-z0-9._/-]+\.html$/i.test(entry) &&
      entry.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..');
  }

  function escapeHTML (value: string): string {
    return value.replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character]!);
  }

  return {
    isUIDesignCardReference,
    uiArtifactCacheKey,
    withUIArtifactAttachLock,
    collectUIDesignCardReferences,
    isUIArtifactAttached,
    isUIDesignCardSchema,
    isUIDraftCardSchema,
    createUIDraftCardReference,
    createUIDraftCardSchema,
    createUIDraftCardDocument,
    getUIDraftCardWorkflowId,
    canReplaceUIArtifactCard,
    createUIDesignCardTypes,
    createUIDesignCardSchema,
    attachUIImageArtifact,
    attachUIArtifactCard,
    createUIArtifactCardDocument,
    createUIArtifactCardErrorDocument,
    loadUIDesignCardDocuments,
    secureUIArtifactHTML,
  };
}
