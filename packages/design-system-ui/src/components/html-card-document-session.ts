import { applyOrDispatchDesignSystemRuntimePayload } from '@galacean/design-system';
import type { DesignSystemRuntimePayload } from '@galacean/design-system';
import {
  HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
} from '../utils/html-preview-runtime';
import {
  applyHtmlStreamImageReplacementsToDocument,
  applyHtmlStreamImageReplacementsToHtml,
  applyHtmlStreamImageReplacementsToHtmlString,
} from '../utils/html-stream-image-replacements';
import {
  buildHtmlPrototypePatchRuntimeScript,
  createHtmlStreamDocumentWriter,
} from '../utils/html-stream-patch-runtime';
import type { HtmlStreamDocumentWriter } from '../utils/html-stream-patch-runtime';
import { prepareHtmlForExport } from '../utils/html-runtime-documents';
import {
  createHtmlDesignModeDocument,
  serializeCanonicalHtmlFromWindow,
} from '../utils/html-design-mode';
import { prepareHtmlForCanvas } from '../utils/html-runtime-documents';

/** The preview window and refresh functions for accessing the application when applying inline content patches are available. */
export type HtmlCardInlineContentPatchContext = {
  contentWindow?: Window | null;
  refresh?: () => void;
}

/** Embedding content into HTML with patching and cleanup callbacks. */
export type HtmlCardInlineContent = {
  allowAnchorNavigation?: boolean;
  cleanup?: () => void;
  html: string;
  kind: 'inline';
  patch: (
    patch: unknown,
    context?: HtmlCardInlineContentPatchContext,
  ) => boolean | undefined;
  sandbox?: boolean | string;
}

/** HTML card internal layout dimensions, independent of its display scaling on the canvas. */
export type HtmlCardLogicalViewport = {
  height: number;
  width: number;
}

/** Load the HTML, theme, and viewport information used for the card preview. */
export type HtmlCardDocumentSource = {
  agentHtml: string;
  designRuntimePayload?: DesignSystemRuntimePayload;
  logicalViewport: HtmlCardLogicalViewport;
  resolvedHtml: string;
  revision: number;
}

/** The mode determines how cards are displayed or edited. */
export type HtmlCardDocumentMode = 'edit' | 'view'

/** Send data to the host to save the document source changes. */
export type HtmlCardDocumentSourceChange = (source: HtmlCardDocumentSource) => void

/** Manage session options for HTML card previews, scripts, and source documents synchronization. */
export type CreateHtmlCardDocumentSessionOptions = {
  logicalViewport: HtmlCardLogicalViewport;
  mode: HtmlCardDocumentMode;
  onSourceChange?: HtmlCardDocumentSourceChange;
  patchEventName?: string;
  previewHtml: string;
  runtimeScriptUrl?: string;
  sandbox?: boolean | string;
  source?: HtmlCardDocumentSource;
}

/** Manages the preview, incremental modification, and cleanup of a single HTML card. */
export type HtmlCardDocumentSession = {
  content: HtmlCardInlineContent;
  dispose: () => void;
  exportHtml: (options: { mode: 'agent-source' | 'resolved' }) => string;
  getMode: () => HtmlCardDocumentMode;
  getSource: () => HtmlCardDocumentSource;
  saveEdits: (targetWindow: Window) => boolean;
  render: (context?: { refresh?: () => void }) => void;
  setMode: (
    mode: HtmlCardDocumentMode,
    context?: { refresh?: () => void },
  ) => void;
}

type HtmlPatchRecord = Record<string, unknown>
type RenderSession = {
  completed: boolean;
  writer: HtmlStreamDocumentWriter;
}

function isRecord (value: unknown): value is HtmlPatchRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cloneSource (source: HtmlCardDocumentSource): HtmlCardDocumentSource {
  return {
    ...source,
    designRuntimePayload: source.designRuntimePayload
      ? structuredClone(source.designRuntimePayload)
      : undefined,
    logicalViewport: { ...source.logicalViewport },
  };
}

function normalizeViewport (viewport: HtmlCardLogicalViewport): HtmlCardLogicalViewport {
  if (!Number.isFinite(viewport.width) || viewport.width <= 0 ||
      !Number.isFinite(viewport.height) || viewport.height <= 0) {
    throw new Error('HTML card logicalViewport must contain positive dimensions');
  }

  return { height: viewport.height, width: viewport.width };
}

function readReplacements (patch: HtmlPatchRecord): Record<string, string> {
  if (!isRecord(patch.replacements)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(patch.replacements)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function isDesignSystemRuntimePatch (patch: HtmlPatchRecord): boolean {
  return isRecord(patch.tailwindConfig);
}

function afterDocumentParsed (targetWindow: Window, task: () => void): void {
  if (targetWindow.document.readyState !== 'loading') {
    task();

    return;
  }
  targetWindow.document.addEventListener('DOMContentLoaded', task, { once: true });
}

function getSameOriginDocument (targetWindow: Window | null | undefined): Document | undefined {
  try {
    return targetWindow?.document;
  } catch {
    return undefined;
  }
}

function createThemedEditDocument (source: HtmlCardDocumentSource): string {
  const themedSource = prepareHtmlForExport(source.resolvedHtml, {
    designRuntimePayload: source.designRuntimePayload,
  });
  const editDocument = createHtmlDesignModeDocument(themedSource, source.logicalViewport);

  return editDocument;
}

function dispatchHtmlCardPatchEvent (
  targetWindow: Window | null,
  eventName: string,
  payload: unknown,
): boolean {
  try {
    if (!targetWindow || typeof targetWindow.postMessage !== 'function') {
      return false;
    }
    targetWindow.postMessage({
      payload,
      source: HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
      type: eventName,
    }, '*');

    return true;
  } catch {
    return false;
  }
}

/** Create a session to synchronize HTML source documents with the preview. */
export function createHtmlCardDocumentSession ({
  logicalViewport,
  mode,
  onSourceChange,
  patchEventName = HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  previewHtml,
  runtimeScriptUrl,
  sandbox,
  source: initialSource,
}: CreateHtmlCardDocumentSessionOptions): HtmlCardDocumentSession {
  const source: HtmlCardDocumentSource = initialSource ? cloneSource(initialSource) : {
    agentHtml: '',
    logicalViewport: normalizeViewport(logicalViewport),
    resolvedHtml: '',
    revision: 0,
  };

  source.logicalViewport = normalizeViewport(logicalViewport);
  const renderSessions = new WeakMap<Window, RenderSession>();
  let disposed = false;
  let currentMode = mode;

  const notifySourceChange = () => onSourceChange?.(cloneSource(source));
  const acceptRevision = (patch: HtmlPatchRecord) =>
    Number.isInteger(patch.revision) && patch.revision === source.revision + 1;

  const getRenderSession = (targetWindow: Window): RenderSession => {
    const current = renderSessions.get(targetWindow);

    if (current) {
      return current;
    }
    const created = {
      completed: false,
      writer: createHtmlStreamDocumentWriter({
        document: targetWindow.document,
        runtimeScript: buildHtmlPrototypePatchRuntimeScript({
          eventName: patchEventName,
          logicalViewport: source.logicalViewport,
          messageSource: HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
          minRevealMs: 640,
          runtimeScriptUrl,
        }),
      }),
    };

    if (source.agentHtml) {
      created.writer.push(source.agentHtml);
    }
    renderSessions.set(targetWindow, created);

    return created;
  };

  const content: HtmlCardInlineContent = {
    kind: 'inline',
    html: source.resolvedHtml
      ? currentMode === 'edit'
        ? createThemedEditDocument(source)
        : prepareHtmlForCanvas(source.resolvedHtml, {
          designRuntimePayload: source.designRuntimePayload,
          logicalViewport: source.logicalViewport,
        })
      : previewHtml,
    patch: (patch, context = {}) => {
      if (disposed || !isRecord(patch)) {
        return false;
      }
      const targetWindow = context.contentWindow;

      if (patch.kind === 'html-stream-chunk' && typeof patch.htmlChunk === 'string') {
        if (!targetWindow || !acceptRevision(patch)) {
          return false;
        }
        const renderSession = getRenderSession(targetWindow);
        const replacements = readReplacements(patch);

        source.agentHtml += patch.htmlChunk;
        source.resolvedHtml += patch.htmlChunk;
        if (Object.keys(replacements).length > 0) {
          source.resolvedHtml = applyHtmlStreamImageReplacementsToHtmlString(
            source.resolvedHtml,
            replacements,
          );
        }
        renderSession.writer.push(patch.htmlChunk);
        applyHtmlStreamImageReplacementsToDocument(targetWindow.document, replacements);
        source.revision = patch.revision as number;
        notifySourceChange();

        return true;
      }

      if (patch.kind === 'html-stream-complete') {
        if (!targetWindow || !acceptRevision(patch)) {
          return false;
        }
        const renderSession = getRenderSession(targetWindow);

        renderSession.writer.complete();
        renderSession.completed = true;
        source.revision = patch.revision as number;
        notifySourceChange();

        return true;
      }

      if (patch.kind === 'html-stream-finalize') {
        if (!source.agentHtml && !source.resolvedHtml) {
          return false;
        }
        const replacements = readReplacements(patch);
        const renderSession = targetWindow
          ? renderSessions.get(targetWindow)
          : undefined;

        if (renderSession && !renderSession.completed) {
          renderSession.writer.complete();
          renderSession.completed = true;
        }
        source.resolvedHtml = applyHtmlStreamImageReplacementsToHtml(
          source.resolvedHtml,
          replacements,
        );
        if (targetWindow) {
          afterDocumentParsed(targetWindow, () => {
            applyHtmlStreamImageReplacementsToDocument(targetWindow.document, replacements)
              .forEach(element => targetWindow.__HM_HTML_STREAM_BRUSH__?.enqueue?.(element));
            targetWindow.document.querySelectorAll('template[data-hm-html-pictures]')
              .forEach(template => {
                template.remove();
              });
            targetWindow.__HM_HTML_STREAM_BRUSH__?.finalize?.();
          });
        }
        notifySourceChange();

        return true;
      }

      if (isDesignSystemRuntimePatch(patch)) {
        const payload = patch as Parameters<
          typeof applyOrDispatchDesignSystemRuntimePayload
        >[2];
        const handled = applyOrDispatchDesignSystemRuntimePayload(
          getSameOriginDocument(targetWindow),
          targetWindow ?? null,
          payload,
        );

        if (handled) {
          source.designRuntimePayload = structuredClone(payload);
          notifySourceChange();
        }

        return handled;
      }

      return dispatchHtmlCardPatchEvent(targetWindow ?? null, patchEventName, patch);
    },
    cleanup: () => {
      disposed = true;
    },
    sandbox,
  };

  return {
    content,
    dispose: () => {
      disposed = true;
    },
    exportHtml: ({ mode }) => mode === 'agent-source'
      ? source.agentHtml
      : prepareHtmlForExport(source.resolvedHtml, {
        designRuntimePayload: source.designRuntimePayload,
      }),
    getMode: () => currentMode,
    getSource: () => cloneSource(source),
    saveEdits: targetWindow => {
      if (currentMode !== 'edit') {
        return false;
      }
      const html = serializeCanonicalHtmlFromWindow(targetWindow);

      if (!html) {
        return false;
      }
      source.resolvedHtml = html;
      notifySourceChange();

      return true;
    },
    render: (context = {}) => {
      if (!source.resolvedHtml) {
        return;
      }
      content.html = currentMode === 'edit'
        ? createThemedEditDocument(source)
        : prepareHtmlForCanvas(source.resolvedHtml, {
          designRuntimePayload: source.designRuntimePayload,
          logicalViewport: source.logicalViewport,
        });
      context.refresh?.();
    },
    setMode: (nextMode, context = {}) => {
      if (nextMode === currentMode) {
        return;
      }
      currentMode = nextMode;
      if (source.resolvedHtml) {
        content.html = nextMode === 'edit'
          ? createThemedEditDocument(source)
          : prepareHtmlForCanvas(source.resolvedHtml, {
            designRuntimePayload: source.designRuntimePayload,
            logicalViewport: source.logicalViewport,
          });
        context.refresh?.();
      }
    },
  };
}
