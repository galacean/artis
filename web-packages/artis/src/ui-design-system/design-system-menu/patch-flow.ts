import {
  applyDesignSystemPatchToSourceState,
} from '@galacean/design-system';
import {
  applyHtmlStreamImageReplacementsToHtmlString,
  createHtmlStreamPatchesFromChunks,
} from '@galacean/design-system-ui';
import type { HtmlPatchContent, HtmlStreamPatchContent } from '@galacean/design-system-ui';
import type { Artis } from '@galacean/artis';
import {
  createHtmlStreamLoadingPreviewDocument,
  renderHtmlPrototypeInitialDocument,
} from './demo-html-prototype';
import {
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
} from './constants';
import { HTML_CARD_SIZE } from './agent-mock-data';
import { GOOGLE_STITCH_BURGER_KING_HTML } from './google-stitch-burger-king-html';
import {
  REAL_MEITUAN_HTML_STREAM_CHUNKS,
  REAL_MEITUAN_HTML_STREAM_REPLACEMENTS,
} from './real-html-stream-fixture';
import realMeituanDesignReport from './real-meituan-design-report.json';
import { createDefaultDesignSystemSourceState, createDesignSystemSourceExtension } from './design-system-source';
import type { DesignSystemPatchEvent, DesignSystemSourceState } from './design-system-source';

const PATCH_INTERVAL_MS = 920;
const REAL_HTML_STREAM_INITIAL_DELAY_MS = 4000;
const REAL_HTML_STREAM_PATCH_INTERVAL_MS = 12000;
const HTML_STREAM_DEBUG_PAGE_ID = 'html-stream-debug';
const HTML_STREAM_DEBUG_TITLE = 'HTML Stream Debug';
const ORDINARY_HTML_STREAM_DEBUG_PAGE_ID = 'ordinary-html-stream-debug';
const ORDINARY_HTML_STREAM_DEBUG_TITLE = '普通 HTML Stream Debug';
const REAL_HTML_STREAM_DEBUG_PAGE_ID = 'real-meituan-html-stream-debug';
const REAL_HTML_STREAM_DEBUG_TITLE = '真实美团 HTML Chunk Stream';
const GOOGLE_STITCH_HTML_STREAM_PAGE_ID = 'google-stitch-burger-king-stream';
const patchTimers = new Map<string, {
  interval?: number;
  timeout: number;
}>();

export const DESIGN_SYSTEM_PATCH_EVENTS: DesignSystemPatchEvent[] = [
  {
    phase: 'prefill',
    reset: true,
  },
  {
    phase: 'patching',
    frontMatter: {
      name: 'Aurora Runtime',
      colors: {
        primary: '#1457ff',
        'on-primary': '#ffffff',
        'primary-container': '#dfe7ff',
        'on-primary-container': '#071f63',
      },
    },
    markdownBody: '# Design System for Aurora Runtime',
    markdownBodyMode: 'replace',
  },
  {
    phase: 'patching',
    frontMatter: {
      colors: {
        secondary: '#12a88a',
        'on-secondary': '#ffffff',
        'secondary-container': '#d8fff4',
        'on-secondary-container': '#00382f',
        tertiary: '#ffb02e',
        'on-tertiary': '#261700',
        'tertiary-container': '#fff0c9',
        'on-tertiary-container': '#4c2d00',
        surface: '#fbfcff',
        'surface-container': '#eef3fb',
        'on-surface': '#172033',
        outline: '#7b8495',
      },
    },
  },
  {
    phase: 'patching',
    frontMatter: {
      typography: {
        'headline-lg': {
          fontFamily: 'Alibaba PuHuiTi',
          fontSize: '64px',
          fontWeight: '700',
          lineHeight: '72px',
        },
        'body-md': {
          fontFamily: 'Alibaba PuHuiTi',
          fontSize: '17px',
          fontWeight: '400',
          lineHeight: '28px',
        },
        'label-md': {
          fontFamily: 'Alibaba PuHuiTi',
          fontSize: '14px',
          fontWeight: '700',
          lineHeight: '20px',
        },
      },
      rounded: {
        sm: '6px',
        DEFAULT: '10px',
        md: '12px',
        lg: '16px',
        xl: '22px',
        full: '999px',
      },
    },
  },
  {
    phase: 'patching',
    markdownBody: '> Category: AI design operation\n> Surface: web editor\n> Patch stream keeps front matter tokens and markdown prose moving independently.',
    markdownBodyMode: 'append',
  },
  {
    phase: 'patching',
    frontMatter: {
      spacing: {
        unit: '8px',
        gutter: '24px',
        'margin-desktop': '56px',
      },
      components: {
        'button-primary': {
          backgroundColor: '{colors.primary}',
          textColor: '{colors.on-primary}',
          typography: '{typography.label-md}',
          rounded: '{rounded.DEFAULT}',
          height: '44px',
        },
      },
    },
    markdownBody: '## Components\n\nPrimary actions, compact controls, palettes, and status surfaces share the same semantic roles.',
    markdownBodyMode: 'append',
  },
  {
    phase: 'final',
    markdownBody: '## Runtime Notes\n\nThe card is now editable from the right ThemePalette while preserving the patched markdown source.',
    markdownBodyMode: 'append',
  },
];

const HTML_STREAM_DEBUG_REPORT = {
  designMd: '# HTML Stream Debug\n\nFocused stream snapshot fixture for brush and append-only structural diff validation.',
  tokens: {
    colors: {
      primary: '#1769ff',
      secondary: '#18a58b',
      tertiary: '#ffb02e',
      background: '#f6f8fb',
      surface: '#ffffff',
      'on-surface': '#172033',
      outline: '#748091',
    },
  },
};

export function createHtmlStreamDebugInitialDocument (): string {
  return renderHtmlPrototypeInitialDocument({
    agentEmpty: true,
    logicalViewport: HTML_CARD_SIZE,
    minPatchRevealMs: 640,
    pageId: HTML_STREAM_DEBUG_PAGE_ID,
    pageTitle: HTML_STREAM_DEBUG_TITLE,
    report: HTML_STREAM_DEBUG_REPORT,
  });
}

export const HTML_STREAM_DEBUG_PATCHES = createHtmlStreamPatchesFromChunks([
  `<!doctype html><html><body><div id="hm-page" class="hm-page" data-page-id="${HTML_STREAM_DEBUG_PAGE_ID}"><header class="hm-header"><strong>Stream Debug</strong></header><main class="hm-main"><section class="hm-hero"><h1>Append-only stream</h1></section><section class="hm-sections">`,
  '<article class="hm-section"><h2>Alpha</h2><p>The first structural unit is appended.</p></article>',
  '<article class="hm-section"><h2>Beta</h2><p>The second structural unit follows without rewriting Alpha.</p></article></section></main><footer class="hm-footer">Complete</footer></div></body></html>',
], {
  pageId: HTML_STREAM_DEBUG_PAGE_ID,
});

export function createOrdinaryHtmlStreamDebugInitialDocument (): string {
  return renderHtmlPrototypeInitialDocument({
    agentEmpty: true,
    logicalViewport: HTML_CARD_SIZE,
    minPatchRevealMs: 640,
    pageId: ORDINARY_HTML_STREAM_DEBUG_PAGE_ID,
    pageTitle: ORDINARY_HTML_STREAM_DEBUG_TITLE,
    report: HTML_STREAM_DEBUG_REPORT,
  });
}

export const ORDINARY_HTML_STREAM_DEBUG_PATCHES = createHtmlStreamPatchesFromChunks([
  '<!doctype html><html class="light" lang="en"><body><nav><strong>BURGER KING</strong><button>Order Now</button></nav><main><section class="hero"><h1>Flame-Grilled Since 1954</h1></section><section><h2>Trending Now</h2><div class="grid">',
  '<article class="tile"><strong>Whopper</strong><span>First ordinary card.</span><button>Add</button></article>',
  '<article class="tile"><strong>Fiery Nuggets</strong><span>Second ordinary card.</span><button>Add</button></article></div></section></main><footer>Complete</footer></body></html>',
], {
  pageId: ORDINARY_HTML_STREAM_DEBUG_PAGE_ID,
});

export const REAL_HTML_STREAM_DEBUG_EVENTS: HtmlPatchContent[] = [
  ...createHtmlStreamPatchesFromChunks(REAL_MEITUAN_HTML_STREAM_CHUNKS, {
    pageId: REAL_HTML_STREAM_DEBUG_PAGE_ID,
  }),
  {
    artifactType: 'html',
    done: true,
    kind: 'html-stream-finalize',
    pageId: REAL_HTML_STREAM_DEBUG_PAGE_ID,
    replacements: REAL_MEITUAN_HTML_STREAM_REPLACEMENTS,
  },
];

export function createRealHtmlStreamDebugInitialDocument (): string {
  return createHtmlStreamLoadingPreviewDocument({
    logicalViewport: HTML_CARD_SIZE,
    minPatchRevealMs: 640,
    pageId: REAL_HTML_STREAM_DEBUG_PAGE_ID,
    pageTitle: REAL_HTML_STREAM_DEBUG_TITLE,
    report: realMeituanDesignReport,
  });
}

export function createRealMeituanFinalHtmlDocument (): string {
  return applyHtmlStreamImageReplacementsToHtmlString(
    REAL_MEITUAN_HTML_STREAM_CHUNKS.join(''),
    REAL_MEITUAN_HTML_STREAM_REPLACEMENTS,
  );
}

function extractHtmlPart (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[1] ?? fallback;
}

function extractHtmlElement (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[0] ?? fallback;
}

export function createGoogleStitchHtmlStreamCanonicalInitialDocument (): string {
  return createGoogleStitchHtmlDocumentFromBodyContent('');
}

export function createGoogleStitchHtmlStreamCanonicalFinalDocument (): string {
  return GOOGLE_STITCH_BURGER_KING_HTML;
}

function createGoogleStitchHtmlDocumentFromBodyContent (bodyContent: string): string {
  const stitchHead = extractHtmlPart(GOOGLE_STITCH_BURGER_KING_HTML, /<head[^>]*>([\s\S]*?)<\/head>/i);
  const stitchHtmlOpen = extractHtmlElement(GOOGLE_STITCH_BURGER_KING_HTML, /<html[^>]*>/i, '<html>');
  const stitchBodyOpen = extractHtmlElement(GOOGLE_STITCH_BURGER_KING_HTML, /<body[^>]*>/i, '<body>');

  return `<!doctype html>
${stitchHtmlOpen}
  <head>
${stitchHead}
  </head>
  ${stitchBodyOpen}
${bodyContent}
  </body>
</html>`;
}

function splitHtmlAtMarkers (html: string, markers: string[]): string[] {
  const boundaries = markers.map(marker => {
    const index = html.indexOf(marker);

    if (index < 0) {
      throw new Error(`HTML stream marker not found: ${marker}`);
    }

    return index;
  });

  return [...boundaries, html.length].map((end, index) => (
    html.slice(index === 0 ? 0 : boundaries[index - 1], end)
  )).filter(Boolean);
}

export const GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES: HtmlStreamPatchContent[] = createHtmlStreamPatchesFromChunks(
  splitHtmlAtMarkers(GOOGLE_STITCH_BURGER_KING_HTML, [
    '<main class="overflow-x-hidden">',
    '<!-- Promotional Banner: $5 Your Way Meal -->',
    '<!-- Trending Now (Fiery Menu) -->',
    '<!-- Local Favorites Section -->',
    '<!-- Royal Perks CTA -->',
    '<!-- Footer -->',
  ]),
  { pageId: GOOGLE_STITCH_HTML_STREAM_PAGE_ID },
);

export function startHtmlStreamDebugMockFlow (artis: Artis, cardId: string): void {
  startPatchFlow({
    cardId,
    events: HTML_STREAM_DEBUG_PATCHES,
    onHandled: event => {
      artis.operations.setItemExtension(cardId, {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: event.kind === 'html-stream-complete' ? 'final' : 'patching',
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: event.pageId,
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.streamRevision]: event.revision,
      });
    },
    patch: event => artis.htmlCard.patch(cardId, event),
  });
}

export function startOrdinaryHtmlStreamDebugMockFlow (artis: Artis, cardId: string): void {
  startPatchFlow({
    cardId,
    events: ORDINARY_HTML_STREAM_DEBUG_PATCHES,
    onHandled: event => {
      artis.operations.setItemExtension(cardId, {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: event.kind === 'html-stream-complete' ? 'final' : 'patching',
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: event.pageId,
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.streamRevision]: event.revision,
      });
    },
    patch: event => artis.htmlCard.patch(cardId, event),
  });
}

export function startRealHtmlStreamDebugMockFlow (artis: Artis, cardId: string): void {
  startPatchFlow({
    cardId,
    events: REAL_HTML_STREAM_DEBUG_EVENTS,
    initialDelayMs: REAL_HTML_STREAM_INITIAL_DELAY_MS,
    intervalMs: REAL_HTML_STREAM_PATCH_INTERVAL_MS,
    onHandled: event => {
      artis.operations.setItemExtension(cardId, {
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: 'done' in event && event.done ? 'final' : 'patching',
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: event.pageId,
        [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
        ...('revision' in event
          ? { [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.streamRevision]: event.revision }
          : {}),
      });
    },
    patch: event => artis.htmlCard.patch(cardId, event),
  });
}

export function startDesignSystemPatchMockFlow (artis: Artis, cardId: string): void {
  let currentSource = createDefaultDesignSystemSourceState();
  let nextSource: DesignSystemSourceState | undefined;

  startPatchFlow({
    cardId,
    events: DESIGN_SYSTEM_PATCH_EVENTS,
    onHandled: () => {
      if (!nextSource) {
        return;
      }

      currentSource = nextSource;
      nextSource = undefined;
      artis.operations.setItemExtension(cardId, {
        ...createDesignSystemSourceExtension(currentSource),
      });
    },
    patch: event => {
      const patchedSource = applyDesignSystemPatchToSourceState(currentSource, event);

      if (!patchedSource) {
        return false;
      }

      nextSource = patchedSource;
      artis.htmlCard.patch(cardId, event);

      return true;
    },
  });
}

function startPatchFlow<T> ({
  cardId,
  events,
  initialDelayMs = 480,
  intervalMs = PATCH_INTERVAL_MS,
  onHandled,
  patch,
}: {
  cardId: string;
  events: T[];
  initialDelayMs?: number;
  intervalMs?: number;
  onHandled?: (event: T) => void;
  patch: (event: T) => boolean;
}): void {
  stopPatchMockFlow(cardId);
  if (events.length === 0) {
    return;
  }

  let cursor = 0;
  let missedPatches = 0;
  const sendPatch = () => {
    const event = events[cursor];

    if (event === undefined) {
      return;
    }

    const handled = patch(event);

    if (!handled) {
      missedPatches += 1;
      if (missedPatches > 6) {
        stopPatchMockFlow(cardId);
      }

      return;
    }

    cursor += 1;
    missedPatches = 0;
    onHandled?.(event);
    if (cursor >= events.length) {
      stopPatchMockFlow(cardId);
    }
  };

  const timer: { interval?: number; timeout: number } = {
    timeout: window.setTimeout(() => {
      sendPatch();
      if (patchTimers.has(cardId) && cursor < events.length) {
        timer.interval = window.setInterval(sendPatch, intervalMs);
      }
    }, initialDelayMs),
  };

  patchTimers.set(cardId, timer);
}

export function stopDesignSystemPatchMockFlow (cardId: string): void {
  stopPatchMockFlow(cardId);
}

export function stopHtmlStreamDebugMockFlow (cardId: string): void {
  stopPatchMockFlow(cardId);
}

function stopPatchMockFlow (cardId: string): void {
  const timer = patchTimers.get(cardId);

  if (timer === undefined) {
    return;
  }

  window.clearTimeout(timer.timeout);
  if (timer.interval !== undefined) {
    window.clearInterval(timer.interval);
  }
  patchTimers.delete(cardId);
}
