import {
  HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  renderHtmlPreviewPatchEffectCss,
} from './html-preview-runtime';
import { buildHtmlPrototypePatchRuntimeScript } from './html-stream-patch-runtime';

/** Define the viewport and appearance for the logic view before the first HTML fragment. */
export type CreateHtmlStreamLoadingShellDocumentOptions = {
  logicalViewport: {
    height: number;
    width: number;
  };
  minPatchRevealMs?: number;
  pageId?: string;
  pageTitle: string;
  lang: string;
  dir: 'ltr' | 'rtl';
  patchEventName?: string;
  patchMessageSource?: string;
  runtimeScriptUrl?: string;
}

function escapeHtml (value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;');
}

/** Display a neutral placeholder page before receiving a stream patch. The theme is applied by the host. */
export function createHtmlStreamLoadingShellDocument ({
  logicalViewport,
  minPatchRevealMs = 640,
  pageId = 'html-preview',
  pageTitle,
  lang,
  dir,
  patchEventName = HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  patchMessageSource = HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  runtimeScriptUrl,
}: CreateHtmlStreamLoadingShellDocumentOptions): string {
  const patchRuntimeScript = buildHtmlPrototypePatchRuntimeScript({
    eventName: patchEventName,
    logicalViewport,
    messageSource: patchMessageSource,
    minRevealMs: minPatchRevealMs,
    runtimeScriptUrl,
  });

  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}" dir="${dir === 'rtl' ? 'rtl' : 'ltr'}">`,
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(pageTitle)}</title>`,
    '<style id="hm-generator-loading-style">',
    'html,body{margin:0;width:100%;height:100%;background:#fff;}',
    'body{overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}',
    '.hm-page{position:relative;width:100%;height:100%;min-height:100%;overflow:hidden;background:radial-gradient(58% 58% at 0% 0%,rgba(132,91,255,.14) 0%,rgba(132,91,255,0) 62%),radial-gradient(64% 60% at 100% 100%,rgba(47,102,255,.13) 0%,rgba(47,102,255,0) 68%),linear-gradient(180deg,#fff 0%,#f7f9fd 100%);}',
    '.hm-generator-loading-card{position:absolute;inset:0;box-sizing:border-box;width:100%;height:100%;overflow:hidden;}',
    '.hm-generator-loading-card::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 0%,rgba(255,255,255,.06) 35%,rgba(255,255,255,.78) 50%,rgba(255,255,255,.06) 65%,transparent 100%);transform:translateX(-120%);animation:hmGeneratorScan 1.4s ease-in-out infinite;}',
    renderHtmlPreviewPatchEffectCss(),
    '@keyframes hmGeneratorScan{0%{transform:translateX(-120%);}100%{transform:translateX(120%);}}',
    '</style>',
    patchRuntimeScript,
    '</head>',
    '<body>',
    `<main id="hm-page" class="hm-page" data-page-id="${escapeHtml(pageId)}" data-agent-empty-html="true">`,
    '<section class="hm-generator-loading-card" data-loading-layout="full-card" aria-hidden="true"></section>',
    '</main>',
    '</body>',
    '</html>',
  ].join('');
}
