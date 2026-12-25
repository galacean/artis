import { createHtmlCardDocumentSession } from './html-card-document-session';
import type {
  CreateHtmlCardDocumentSessionOptions,
  HtmlCardDocumentMode,
  HtmlCardDocumentSession,
  HtmlCardDocumentSource,
  HtmlCardLogicalViewport,
} from './html-card-document-session';

/** The type of patch used when switching to the HTML card design mode. */
export const HTML_CARD_DESIGN_MODE_PATCH_KIND = 'html-design-mode';

/** Distinguish between the initial placeholder, streaming update, and final document stages. */
export type HtmlCardDocumentPhase = 'prefill' | 'patching' | 'final'

/** Record the current mode, generation stage, and recoverable document source. */
export type HtmlCardDocumentSnapshot = {
  mode: HtmlCardDocumentMode;
  phase: HtmlCardDocumentPhase;
  source?: HtmlCardDocumentSource;
}

/** Provide snapshot read access for saving and restoring cards on the document session. */
export type HtmlCardDocumentController = HtmlCardDocumentSession & {
  getSnapshot: () => HtmlCardDocumentSnapshot;
}

/** Initial snapshot, logical viewport, and change listeners are required when restoring an HTML card. */
export type CreateHtmlCardDocumentControllerOptions = Pick<
  CreateHtmlCardDocumentSessionOptions,
  'patchEventName' | 'runtimeScriptUrl' | 'sandbox'
> & {
  initialSnapshot: HtmlCardDocumentSnapshot;
  logicalViewport: HtmlCardLogicalViewport;
  onSnapshotChange?: (snapshot: HtmlCardDocumentSnapshot) => void;
  previewHtml: string;
}

type PatchRecord = Record<string, unknown>

function isRecord (value: unknown): value is PatchRecord {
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

function cloneSnapshot (snapshot: HtmlCardDocumentSnapshot): HtmlCardDocumentSnapshot {
  return {
    ...snapshot,
    source: snapshot.source ? cloneSource(snapshot.source) : undefined,
  };
}

function hasPreviewRuntimeArtifacts (html: string): boolean {
  return html.includes('id="hm-generator-loading-style"') ||
    html.includes('data-loading-layout="full-card"') ||
    html.includes('id="hm-html-prototype-patch-runtime"') ||
    html.includes('data-hm-stream-runtime');
}

function normalizeSnapshot (
  snapshot: HtmlCardDocumentSnapshot,
  logicalViewport: HtmlCardLogicalViewport,
): HtmlCardDocumentSnapshot {
  if (snapshot.mode === 'edit' && snapshot.phase !== 'final') {
    throw new Error('HTML card edit mode requires final phase');
  }
  if (snapshot.phase === 'prefill') {
    return { mode: snapshot.mode, phase: snapshot.phase };
  }
  if (!snapshot.source) {
    throw new Error(`HTML card ${snapshot.phase} snapshot requires source`);
  }
  const source = cloneSource(snapshot.source);

  if (snapshot.phase === 'final' &&
      !source.agentHtml && !source.resolvedHtml) {
    throw new Error('HTML card final snapshot requires HTML content');
  }
  source.logicalViewport = { ...logicalViewport };
  if (snapshot.phase === 'final' && source.agentHtml &&
      hasPreviewRuntimeArtifacts(source.resolvedHtml)) {
    source.resolvedHtml = source.agentHtml;
  }

  return { ...snapshot, source };
}

function isStreamPatch (patch: PatchRecord): boolean {
  return patch.kind === 'html-stream-chunk' ||
    patch.kind === 'html-stream-complete' ||
    patch.kind === 'html-stream-finalize';
}

/** Create an HTML card controller that tracks changes to snapshots and documents. */
export function createHtmlCardDocumentController ({
  initialSnapshot,
  logicalViewport,
  onSnapshotChange,
  patchEventName,
  previewHtml,
  runtimeScriptUrl,
  sandbox,
}: CreateHtmlCardDocumentControllerOptions): HtmlCardDocumentController {
  let snapshot = normalizeSnapshot(initialSnapshot, logicalViewport);
  let inTransaction = false;
  let sourceChanged = false;
  const emit = () => onSnapshotChange?.(cloneSnapshot(snapshot));
  const session = createHtmlCardDocumentSession({
    logicalViewport,
    mode: snapshot.mode,
    onSourceChange: source => {
      snapshot = { ...snapshot, source };
      if (inTransaction) {
        sourceChanged = true;
      } else {
        emit();
      }
    },
    patchEventName,
    previewHtml,
    runtimeScriptUrl,
    sandbox,
    source: snapshot.source,
  }) as HtmlCardDocumentController;
  const patch = session.content.patch;
  const setMode = session.setMode;

  const commit = (next: HtmlCardDocumentSnapshot) => {
    const changed = sourceChanged || next.phase !== snapshot.phase ||
      next.mode !== snapshot.mode;

    snapshot = next;
    sourceChanged = false;
    if (changed) {
      emit();
    }
  };

  session.content.patch = (value, context = {}) => {
    if (!isRecord(value)) {
      return false;
    }
    const designModeAction = value.kind === HTML_CARD_DESIGN_MODE_PATCH_KIND
      ? value.action
      : undefined;

    if (designModeAction === 'enter' || designModeAction === 'exit' ||
        designModeAction === 'save') {
      if (snapshot.phase !== 'final') {
        return false;
      }
      inTransaction = true;
      if (designModeAction === 'save' &&
          (!context.contentWindow || !session.saveEdits(context.contentWindow))) {
        inTransaction = false;
        sourceChanged = false;

        return false;
      }
      const mode = designModeAction === 'enter' ? 'edit' : 'view';

      setMode(mode, { refresh: context.refresh });
      inTransaction = false;
      commit({ ...snapshot, mode });

      return true;
    }

    inTransaction = true;
    const handled = patch(value, context);

    inTransaction = false;
    if (handled === false) {
      sourceChanged = false;

      return false;
    }
    if (!isStreamPatch(value)) {
      commit(snapshot);

      return handled;
    }
    if (value.kind === 'html-stream-finalize') {
      setMode('view');
      session.render({ refresh: context.refresh });
      commit({ ...snapshot, mode: 'view', phase: 'final' });
    } else {
      commit({ ...snapshot, phase: 'patching' });
    }

    return handled;
  };
  session.setMode = (mode, context) => {
    const changed = mode !== snapshot.mode;

    setMode(mode, context);
    if (changed) {
      snapshot = { ...snapshot, mode };
      emit();
    }
  };
  session.getSnapshot = () => cloneSnapshot(snapshot);

  return session;
}
