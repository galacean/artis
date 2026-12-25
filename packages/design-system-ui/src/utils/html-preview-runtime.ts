type JsonRecord = Record<string, unknown>

/** The stage for generating HTML prototype preview behavior. */
export type HtmlPrototypePhase = 'prefill' | 'patching' | 'final'

/** Pass the event name to the preview runtime for prototype patches. */
export const HTML_PROTOTYPE_PATCH_RUNTIME_EVENT = 'huamei:html-prototype-patch';
/** Identify the source identifier of HTML prototype patch messages. */
export const HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE = 'artis-design-system-ui-html-card-preview';
/** The HTML prototype is prepared to receive events when a patch is applied. */
export const HTML_PROTOTYPE_PATCH_READY_EVENT = 'huamei:html-prototype-patch-ready';
/** @hidden */
export const HTML_PROTOTYPE_PATCH_RUNTIME_SCRIPT_ID = 'hm-html-prototype-patch-runtime';

/** @hidden */
export function hasHtmlPrototypePatchRuntimeSource (html: string): boolean {
  return html.includes(`id="${HTML_PROTOTYPE_PATCH_RUNTIME_SCRIPT_ID}"`) ||
    html.includes(`id='${HTML_PROTOTYPE_PATCH_RUNTIME_SCRIPT_ID}'`);
}

/** Append HTML patch content to the card. */
export type HtmlStreamChunkContent = {
  kind: 'html-stream-chunk';
  artifactType: 'html';
  pageId: string;
  revision: number;
  htmlChunk: string;
  replacements?: Record<string, string>;
}

/** Indicate that the HTML content has been received. */
export type HtmlStreamCompleteContent = {
  kind: 'html-stream-complete';
  artifactType: 'html';
  pageId: string;
  revision: number;
  done: true;
}

/** Switch the data to use for the final document from the streaming preview. */
export type HtmlStreamFinalizeContent = {
  kind: 'html-stream-finalize';
  artifactType: 'html';
  pageId: string;
  replacements: Record<string, string>;
  done: true;
}

/** Incremental update content to be passed to HTML preview. */
export type HtmlPatchContent = HtmlStreamChunkContent | HtmlStreamCompleteContent | HtmlStreamFinalizeContent

/** The message structure for notifying a preview application of a patch. */
export type HtmlPrototypePatchEvent = {
  phase: HtmlPrototypePhase;
  patchContent: HtmlPatchContent;
}

function isRecord (value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Check if the received content is a stream of HTML fragments. */
export function isHtmlStreamChunkContent (value: unknown): value is HtmlStreamChunkContent {
  return (
    isRecord(value) &&
    value.kind === 'html-stream-chunk' &&
    value.artifactType === 'html' &&
    typeof value.pageId === 'string' &&
    typeof value.revision === 'number' &&
    typeof value.htmlChunk === 'string'
  );
}

/** Check if the received content indicates that HTML has been fully received. */
export function isHtmlStreamCompleteContent (value: unknown): value is HtmlStreamCompleteContent {
  return isRecord(value) &&
    value.kind === 'html-stream-complete' &&
    value.artifactType === 'html' &&
    typeof value.pageId === 'string' &&
    typeof value.revision === 'number' &&
    value.done === true;
}

/** Check if the received content is an end-of-document patch. */
export function isHtmlStreamFinalizeContent (value: unknown): value is HtmlStreamFinalizeContent {
  return isRecord(value) &&
    value.kind === 'html-stream-finalize' &&
    value.artifactType === 'html' &&
    typeof value.pageId === 'string' &&
    value.done === true &&
    isRecord(value.replacements) &&
    Object.values(value.replacements).every(url => typeof url === 'string' && url.length > 0);
}

/** @hidden */
export function shouldApplyHtmlStreamRevision (
  previousRevision: number | undefined,
  nextRevision: number,
): boolean {
  if (!Number.isFinite(nextRevision)) {
    return false;
  }

  return nextRevision > (previousRevision ?? 0);
}

/** @hidden */
export function renderHtmlPreviewPatchEffectCss (): string {
  return [
    '.hm-patch-effect-host { position: relative; }',
    '.hm-patch-pending-reveal { position: relative; overflow: hidden; opacity: 0; filter: blur(7px); transform: translateY(10px) scale(.992); clip-path: inset(0 100% 0 0 round 12px); }',
    '.hm-patch-revealing { animation: hmPatchContentReveal var(--hm-patch-reveal-ms, .62s) cubic-bezier(.18,.84,.22,1) both; will-change: opacity, filter, transform, clip-path; }',
    '.hm-patch-loader { position: absolute; inset: 0; z-index: 20; display: grid; place-items: center; overflow: hidden; border-radius: inherit; background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface, #fff) 72%, transparent), color-mix(in srgb, var(--hm-primary-container, #eef4ff) 58%, transparent)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hm-surface, #fff) 62%, transparent); pointer-events: none; }',
    '.hm-patch-loader-floating { position: fixed; inset: auto; top: 0; left: 0; width: 0; height: 0; z-index: 2147483000; contain: layout paint; }',
    '.hm-patch-loader-waiting { background: transparent; box-shadow: none; opacity: .72; }',
    '.hm-patch-loader.is-exiting { animation: hmPatchLoaderExit .24s ease-out both; }',
    '.hm-patch-loader-sheen { position: absolute; inset: -30% -70%; background: linear-gradient(105deg, transparent 0%, color-mix(in srgb, var(--hm-surface, #fff) 12%, transparent) 38%, color-mix(in srgb, var(--hm-surface, #fff) 88%, transparent) 50%, color-mix(in srgb, var(--hm-primary, #1457ff) 12%, transparent) 62%, transparent 100%); transform: translateX(-52%); animation: hmPatchSweep 1.08s ease-in-out infinite; }',
    '.hm-patch-loader-waiting .hm-patch-loader-sheen { opacity: .24; }',
    '.hm-patch-brush-cursor { position: fixed; top: 0; left: 0; z-index: 2147483001; width: 96px; height: 72px; opacity: 0; overflow: visible; transform: translate3d(-9999px, -9999px, 0); transition: opacity .16s ease; pointer-events: none; will-change: transform, opacity; }',
    '.hm-patch-brush-cursor.is-visible { opacity: 1; }',
    '.hm-patch-brush-cursor::before { position: absolute; left: 12px; top: 32px; width: 58px; height: 2px; content: ""; border-radius: var(--hm-radius-full, 999px); background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--hm-secondary, #12d6b5) 42%, transparent), transparent); opacity: 0; transform: rotate(-10deg); filter: blur(.4px); transition: opacity .14s ease; }',
    '.hm-patch-brush-cursor.is-traveling::before { opacity: .9; }',
    '.hm-patch-brush-cursor.is-traveling .hm-patch-brush { animation: hmPatchBrushTravel .42s ease-in-out infinite; }',
    '.hm-patch-brush-cursor.is-orbiting .hm-patch-brush { animation: hmPatchBrushOrbit 1.18s cubic-bezier(.45,.05,.25,1) infinite; }',
    '.hm-patch-brush-cursor.is-waiting .hm-patch-brush { animation: hmPatchBrushOrbit 1.34s cubic-bezier(.45,.05,.25,1) infinite; }',
    '.hm-patch-brush { position: absolute; top: 50%; left: 50%; z-index: 3; width: 44px; height: 10px; border-radius: var(--hm-radius-full, 999px) var(--hm-radius-sm, 5px) var(--hm-radius-sm, 5px) var(--hm-radius-full, 999px); background: linear-gradient(90deg, var(--hm-inverse-surface, #121826) 0 14%, var(--hm-primary, #345dff) 15% 52%, var(--hm-secondary, #12d6b5) 53% 77%, var(--hm-surface, #f8fbff) 78% 100%); box-shadow: 0 4px 9px color-mix(in srgb, var(--hm-inverse-surface, #121826) 18%, transparent), 0 0 0 1px color-mix(in srgb, var(--hm-surface, #fff) 78%, transparent), -10px 1px 12px color-mix(in srgb, var(--hm-secondary, #12d6b5) 16%, transparent); transform: translate(-22px, -5px) rotate(-12deg); transform-origin: 78% 50%; pointer-events: none; will-change: transform; }',
    '.hm-patch-brush::before { position: absolute; top: 1px; right: -9px; width: 13px; height: 8px; clip-path: polygon(0 0, 100% 50%, 0 100%); content: ""; background: var(--hm-inverse-surface, #111827); }',
    '@keyframes hmPatchContentReveal { 0% { opacity: 0; filter: blur(8px); transform: translateY(10px) scale(.992); clip-path: inset(0 100% 0 0 round 12px); } 48% { opacity: .86; filter: blur(2px); } 100% { opacity: 1; filter: blur(0); transform: translateY(0) scale(1); clip-path: inset(0 0 0 0 round 0); } }',
    '@keyframes hmPatchLoaderExit { 0% { opacity: 1; transform: scale(1); visibility: visible; } 100% { opacity: 0; visibility: hidden; } }',
    '@keyframes hmPatchSweep { 0% { transform: translateX(-52%); } 100% { transform: translateX(52%); } }',
    '@keyframes hmPatchBrushTravel { 0% { transform: translate(-22px, -5px) rotate(8deg) scale(.98); } 50% { transform: translate(-18px, -8px) rotate(19deg) scale(1.03); } 100% { transform: translate(-22px, -5px) rotate(8deg) scale(.98); } }',
    '@keyframes hmPatchBrushOrbit { 0% { transform: translate(var(--hm-patch-brush-orbit-x-0, -52px), var(--hm-patch-brush-orbit-y-0, -18px)) rotate(-24deg) scale(.94); } 18% { transform: translate(var(--hm-patch-brush-orbit-x-1, -22px), var(--hm-patch-brush-orbit-y-1, -26px)) rotate(18deg) scale(1.04); } 36% { transform: translate(var(--hm-patch-brush-orbit-x-2, 24px), var(--hm-patch-brush-orbit-y-2, -20px)) rotate(36deg) scale(.98); } 54% { transform: translate(var(--hm-patch-brush-orbit-x-3, 40px), var(--hm-patch-brush-orbit-y-3, -2px)) rotate(8deg) scale(1.03); } 72% { transform: translate(var(--hm-patch-brush-orbit-x-4, 8px), var(--hm-patch-brush-orbit-y-4, 11px)) rotate(-22deg) scale(.97); } 88% { transform: translate(var(--hm-patch-brush-orbit-x-5, -34px), var(--hm-patch-brush-orbit-y-5, 6px)) rotate(-39deg) scale(1.02); } 100% { transform: translate(var(--hm-patch-brush-orbit-x-0, -52px), var(--hm-patch-brush-orbit-y-0, -18px)) rotate(-24deg) scale(.94); } }',
  ].join('\n');
}
