import { createRoot } from 'react-dom/client';
import type { CardHTML, CardHTMLRootConfig, CardTypeConfig } from '@galacean/artis';
import type { CardItem } from '@galacean/artis';
import { prepareHtmlForCanvas } from '@galacean/design-system-ui';
import { MARKDOWN_DESIGN_PRESETS } from '@/ui-design-system/markdown/markdown-design-presets';
import { createMarkdownDesignContent, createMarkdownDesignShell, createMarkdownDesignState } from '@/ui-design-system/markdown/markdown-design-shell';
import autoHeightFeedbackReproHTML from '../../../resources/html-card-regressions/design-1790041773578.html?raw';
import { createDesktopPreviewShell, createMobilePreviewShell } from '../html-shell';
import { CardReactIframeOverlayDemo } from './html-card-demos/card-react-iframe-overlay-demo';
import { CardReactOverlayDemo } from './html-card-demos/card-react-overlay-demo';
import { createDesktopPrototypeHTML } from './html-card-demos/desktop-prototype-html-demo';
import { createMobilePrototypeHTML } from './html-card-demos/mobile-prototype-html-demo';
import { TAILWIND_AUTHORING_HTML } from './html-card-demos/tailwind-authoring-html-demo';

export const DEMO_CARD_TYPE_ICON_URL = 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*F2wVS7x0MfIAAAAAQBAAAAgAev-aAQ/original';

type MarkdownDesignState = ReturnType<typeof createMarkdownDesignState>

const reactRoots = new WeakMap<HTMLElement, ReturnType<typeof createRoot>>();
const markdownStates = new Map<string, MarkdownDesignState>();
const htmlCache = new Map<string, CardHTML>();
const htmlRootReviewConfig: CardHTMLRootConfig = {
  className: 'sdk-app-html-root-rounded-review',
  style: {
    overflow: 'hidden',
  },
};

const autoHeightFeedbackReproCanvasHTML = prepareHtmlForCanvas(autoHeightFeedbackReproHTML, {
  logicalViewport: { width: 1440, height: 900 },
});
const tailwindAuthoringCanvasHTML = prepareHtmlForCanvas(TAILWIND_AUTHORING_HTML, {
  logicalViewport: { width: 1200, height: 760 },
});

const flowCardTypeConfigs: CardTypeConfig[] = [
  {
    type: 'flowCardHeightOffScaleOn',
    label: '流式卡片 H-/S+',
    iconUrl: DEMO_CARD_TYPE_ICON_URL,
    autoHeight: false,
    autoScale: true,
    html: createFlowCardHTML,
  },
  {
    type: 'flowCardHeightOffScaleOff',
    label: '流式卡片 H-/S-',
    iconUrl: DEMO_CARD_TYPE_ICON_URL,
    autoHeight: false,
    autoScale: false,
    html: createFlowCardHTML,
  },
  {
    type: 'flowCardHeightOnScaleOn',
    label: '流式卡片 H+/S+',
    iconUrl: DEMO_CARD_TYPE_ICON_URL,
    autoHeight: true,
    autoScale: true,
    html: createFlowCardHTML,
  },
  {
    type: 'flowCardHeightOnScaleOff',
    label: '流式卡片 H+/S-',
    iconUrl: DEMO_CARD_TYPE_ICON_URL,
    autoHeight: true,
    autoScale: false,
    html: createFlowCardHTML,
  },
];

export function createDemoCardTypeConfigs (): CardTypeConfig[] {
  return [
    {
      type: 'prototype',
      label: '原型图',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      html: createPrototypeHTML,
    },
    {
      type: 'tailwindAuthoringDemo',
      label: 'Tailwind 编辑验证',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      html: () => ({
        content: {
          kind: 'inline',
          html: tailwindAuthoringCanvasHTML,
          sandbox: 'allow-scripts allow-same-origin',
        },
      }),
    },
    {
      type: 'preview',
      label: '预览图',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      html: createPreviewHTML,
    },
    {
      type: 'previewReadonly',
      label: '预览图(不可编辑)',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      editable: false,
      html: createPreviewHTML,
    },
    {
      type: 'previewEditable',
      label: '预览图(可编辑)',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      html: createPreviewHTML,
    },
    ...flowCardTypeConfigs,
    {
      type: 'autoHeightFeedbackRepro',
      label: 'AutoHeight 反馈复现',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      autoHeight: true,
      autoScale: true,
      html: () => ({
        content: {
          kind: 'inline',
          html: autoHeightFeedbackReproCanvasHTML,
          sandbox: 'allow-scripts allow-same-origin',
        },
      }),
    },
    {
      type: 'markdown',
      label: 'Markdown',
      iconUrl: DEMO_CARD_TYPE_ICON_URL,
      autoHeight: true,
      html: createMarkdownHTML,
    },
  ];
}

function createPreviewHTML (item: CardItem): CardHTML | undefined {
  const variant = item.getExtension('cardHTMLVariant');

  switch (variant) {
    case 'react-overlay':
      return getCachedCardHTML(item, variant, createReactOverlayHTML);
    case 'react-iframe-overlay':
      return getCachedCardHTML(item, variant, createReactIframeOverlayHTML);
    case 'document':
      return getCachedCardHTML(item, variant, createDocumentHTML);
    case 'editable-false-table':
      return getCachedCardHTML(item, variant, createEditableFalseTableHTML);
    case 'web-clip':
      return getCachedCardHTML(item, variant, () => createWebClipHTML(item));
    default:
      return undefined;
  }
}

function createFlowCardHTML (item: CardItem): CardHTML | undefined {
  const variant = item.getExtension('flowCardVariant') ?? 'default';

  return getCachedCardHTML(item, `flowCard:${variant}`, () => createFlowCardContentHTML(item));
}

function createPrototypeHTML (item: CardItem): CardHTML | undefined {
  const variant = item.getExtension('prototypeVariant');

  switch (variant) {
    case 'mobile':
      return getCachedCardHTML(item, variant, () => ({
        shell: createMobilePreviewShell(),
        content: {
          kind: 'inline',
          html: createMobilePrototypeHTML(),
        },
      }));
    case 'desktop':
      return getCachedCardHTML(item, variant, () => ({
        shell: createDesktopPreviewShell(),
        content: {
          kind: 'inline',
          html: createDesktopPrototypeHTML(),
        },
      }));
    default:
      return undefined;
  }
}

function createMarkdownHTML (item: CardItem): CardHTML | undefined {
  const presetKey = item.getExtension('markdownPresetKey');
  const preset = MARKDOWN_DESIGN_PRESETS.find(preset => preset.key === presetKey) ?? MARKDOWN_DESIGN_PRESETS[0];

  if (!preset) {
    return undefined;
  }

  const markdown = (item.getExtension('markdown') as string) ?? preset.markdown;
  const cacheKey = `${item.id}:${preset.key}`;
  let state = markdownStates.get(cacheKey);

  if (!state) {
    state = createMarkdownDesignState(preset, markdown);
    markdownStates.set(cacheKey, state);
  }

  return getCachedCardHTML(item, `markdown:${preset.key}`, () => ({
    shell: createMarkdownDesignShell(state),
    content: createMarkdownDesignContent(state),
  }));
}

function getCachedCardHTML (item: CardItem, variant: string, create: () => CardHTML | undefined): CardHTML | undefined {
  const cacheKey = `${item.id}:${variant}`;

  if (htmlCache.has(cacheKey)) {
    return htmlCache.get(cacheKey);
  }

  const html = withHTMLRootReviewConfig(create());

  if (html) {
    htmlCache.set(cacheKey, html);
  }

  return html;
}

function withHTMLRootReviewConfig (html: CardHTML | undefined): CardHTML | undefined {
  if (!html) {
    return html;
  }

  return {
    ...html,
    root: htmlRootReviewConfig,
  };
}

function createFlowCardContentHTML (item: CardItem): CardHTML {
  const config = flowCardTypeConfigs.find(config => config.type === item.cardType);
  const autoHeight = config?.autoHeight === true;
  const autoScale = config?.autoScale !== false;
  const title = 'Flow Card / autoHeight';

  return {
    content: {
      kind: 'inline',
      html: `
        <div class="flow-card">
          <div class="title">${escapeHTML(title)}</div>
          <div class="meta">
            <span>autoHeight=${String(autoHeight)}</span>
            <span>autoScale=${String(autoScale)}</span>
          </div>
          <div contenteditable="true" style="padding: 16px 0;">双击卡片进入编辑，然后在这里输入多行内容。

继续输入新行。autoHeight=true 时 CardItem.height 会自动跟随；autoScale=false 时内容会按显示尺寸重新排版。</textarea>
        </div>
        <style>
          * { box-sizing: border-box; }
          html, body { width: 100%; margin: 0; }
          body {
            min-height: 0;
            font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            color: #102039;
            background: transparent;
          }
          .flow-card {
            width: 100%;
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 16px;
            background: linear-gradient(135deg, #ffffff 0%, #eef6ff 100%);
          }
          .title {
            font-size: 18px;
            line-height: 1.2;
            font-weight: 700;
          }
          .meta {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            font-size: 12px;
            line-height: 1.3;
            color: #315276;
          }
          .meta span {
            border: 1px solid #b7d7ff;
            border-radius: 999px;
            padding: 3px 8px;
            background: #f7fbff;
          }
        </style>
      `,
      cleanup: () => {
        console.log('Flow HTML Card content cleanup');
      },
    },
  };
}

function escapeHTML (value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;');
}

function createReactOverlayHTML (): CardHTML {
  return {
    content: {
      kind: 'dom',
      render: container => {
        const root = createRoot(container);

        reactRoots.set(container, root);
        root.render(<CardReactOverlayDemo />);
      },
      cleanup: container => {
        reactRoots.get(container)?.unmount();
        reactRoots.delete(container);
        console.log('React HTML Card content cleanup');
      },
    },
  };
}

function createReactIframeOverlayHTML (): CardHTML {
  return {
    content: {
      kind: 'dom',
      target: 'iframe',
      render: container => {
        const root = createRoot(container);

        reactRoots.set(container, root);
        root.render(<CardReactIframeOverlayDemo />);
      },
      cleanup: container => {
        reactRoots.get(container)?.unmount();
        reactRoots.delete(container);
        console.log('React Iframe HTML Card content cleanup');
      },
    },
  };
}

function createEditableFalseTableHTML (): CardHTML {
  return {
    content: {
      kind: 'dom',
      render: container => {
        container.innerHTML = `
          <div class="table-card">
            <div class="table-title">Editable=false / contenteditable table</div>
            <table data-artis-html-interaction-zone="subtree" aria-label="Editable table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Owner</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td contenteditable="true">Review card hittest</td>
                  <td contenteditable="true">Design ArtisSDK</td>
                  <td contenteditable="true">Testing</td>
                </tr>
                <tr>
                  <td contenteditable="true">Resize handles</td>
                  <td contenteditable="true">Canvas layer</td>
                  <td contenteditable="true">Pending</td>
                </tr>
                <tr>
                  <td contenteditable="true">Right click</td>
                  <td contenteditable="true">Gesture layer</td>
                  <td contenteditable="true">Compare</td>
                </tr>
              </tbody>
            </table>
          </div>
          <style>
            .table-card {
              box-sizing: border-box;
              width: 100%;
              height: 100%;
              padding: 18px;
              border: 2px solid #1f7a5c;
              background: linear-gradient(135deg, #f6fffb 0%, #ffffff 55%, #eef7ff 100%);
              font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
              color: #123127;
            }
            .table-title {
              margin-bottom: 12px;
              font-size: 17px;
              font-weight: 700;
              line-height: 1.2;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
              overflow: hidden;
              border: 1px solid #9fcbbd;
              background: #fff;
            }
            th,
            td {
              min-width: 0;
              padding: 10px;
              border: 1px solid #c7ded6;
              font-size: 13px;
              line-height: 1.35;
              vertical-align: top;
              word-break: break-word;
            }
            th {
              color: #0f513e;
              background: #ddf4ec;
              text-align: left;
            }
            td[contenteditable="true"] {
              cursor: text;
              outline: none;
            }
            td[contenteditable="true"]:focus {
              box-shadow: inset 0 0 0 2px #1f7a5c;
              background: #f2fffa;
            }
          </style>
        `;
      },
      cleanup: container => {
        container.innerHTML = '';
      },
    },
  };
}

function createDocumentHTML (): CardHTML {
  return {
    content: {
      kind: 'document',
      entry: 'index.html',
      files: {
        'index.html': `
          <!doctype html>
          <html>
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              <link rel="stylesheet" href="./styles/card.css" />
            </head>
            <body>
              <main class="page">
                <p class="eyebrow">AI Generated Page</p>
                <h1>Document Card</h1>
                <p id="copy"></p>
                <button id="count">点击 0</button>
              </main>
              <script type="module" src="./scripts/main.js"></script>
            </body>
          </html>
        `,
        'styles/card.css': `
          * { box-sizing: border-box; }
          html, body { width: 100%; height: 100%; margin: 0; }
          body { font-family: Inter, system-ui, sans-serif; color: #172033; }
          .page {
            width: 100%;
            height: 100%;
            display: grid;
            align-content: center;
            gap: 10px;
            padding: 22px;
            background: radial-gradient(circle at 90% 20%, #ffe9a3 0, transparent 28%), linear-gradient(135deg, #e9fff7, #ffffff 52%, #eef3ff);
          }
          .eyebrow { margin: 0; color: #0f8f68; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
          h1 { margin: 0; font-size: 28px; line-height: 1.05; }
          #copy { margin: 0; font-size: 14px; line-height: 1.5; }
          button { width: max-content; border: 0; border-radius: 6px; padding: 8px 12px; color: #fff; background: #172033; cursor: pointer; }
        `,
        'scripts/message.js': `
          export const message = '多文件 HTML / CSS / JS 已通过 iframe document runtime 挂载。'
        `,
        'scripts/main.js': `
          import { message } from './message.js'

          const copy = document.querySelector('#copy')
          const button = document.querySelector('#count')
          let count = 0

          copy.textContent = message
          button.addEventListener('click', () => {
            count += 1
            button.textContent = '点击 ' + count
          })
        `,
      },
      cleanup: () => {
        console.log('Document HTML Card content cleanup');
      },
    },
  };
}

function createWebClipHTML (item: CardItem): CardHTML | undefined {
  const pageUrl = item.getExtension('pageUrl');
  const inlineHtml = item.getExtension('inlineHtml');

  if (typeof pageUrl !== 'string' || typeof inlineHtml !== 'string') {
    return undefined;
  }

  return {
    content: {
      kind: 'inline',
      html: createClippedCardHTML(pageUrl, inlineHtml),
    },
  };
}

function createClippedCardHTML (sourcePageUrl: string, inlineHtml: string): string {
  const pageUrl = escapeHTMLAttribute(sourcePageUrl);

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <base href="${pageUrl}" />
    <style>
      html, body { width: 100%; height: 100%; margin: 0; }
      body { overflow: auto; background: transparent; }
      .artis-web-clip-stage { box-sizing: border-box; min-width: 100%; min-height: 100%; padding: 0; }
      .artis-web-clip-stage * { box-sizing: border-box; }
    </style>
  </head>
  <body>
    <div class="artis-web-clip-stage">${inlineHtml}</div>
  </body>
</html>`;
}

function escapeHTMLAttribute (value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
