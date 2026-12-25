import { parseDesignMd } from '@galacean/design-system';
import { createDesignSystemCardContent, createHtmlCardDocumentController } from '@galacean/design-system-ui';
import type {
  DesignSystemUiLanguage,
  HtmlCardDocumentMode,
  HtmlCardDocumentPhase,
  HtmlCardDocumentSource,
} from '@galacean/design-system-ui';
import { ArtisItemType, isCardItem } from '@galacean/artis';
import type {
  Artis,
  CardHTML,
  CardItem,
  CardTypeConfig,
} from '@galacean/artis';

import { STITCH_HTML_PATCH_RUNTIME_EVENT, UI_AGENT_CARD_TYPE } from './constants';
import { createHtmlStreamLoadingPreviewDocument } from './demo-html-prototype';
import {
  createDesignSystemSourceExtension,
  getDesignSystemSourceState,
} from './design-system-source';
import { resolveFontStylesheetUrls } from '../../../../font-stylesheets';

export function getDesignSystemParsedAndTheme (item: CardItem) {
  const source = getDesignSystemSourceState(item);
  const parsed = parseDesignMd(source.lint);

  return {
    markdownBody: source.markdownBody,
    parsed,
    phase: source.phase,
    source,
    theme: source.theme,
  };
}

function createDesignSystemCardHTML (
  item: CardItem,
  language?: DesignSystemUiLanguage,
): CardHTML {
  const source = getDesignSystemSourceState(item);

  return {
    root: {
      className: 'web-ds-card-root',
      style: { overflow: 'hidden' },
    },
    content: createDesignSystemCardContent({
      cardId: item.id,
      language,
      resolveFontStylesheetUrls,
      source,
      onSourceChange: nextSource => {
        item.setExtensions(createDesignSystemSourceExtension(nextSource));
      },
    }),
  };
}

function createHtmlPatchCardHTML (item: CardItem): CardHTML {
  const preview = item.getExtension('htmlDocumentPreview');
  const logicalViewport = item.getExtension('htmlLogicalViewport') as
    | { height?: unknown; width?: unknown }
    | undefined;

  if (typeof logicalViewport?.height !== 'number' ||
      typeof logicalViewport.width !== 'number') {
    throw new Error('HTML card requires htmlLogicalViewport');
  }
  const normalizedLogicalViewport = {
    height: logicalViewport.height,
    width: logicalViewport.width,
  };
  const phase = item.getExtension('htmlDocumentPhase') as HtmlCardDocumentPhase;
  const mode = item.getExtension('htmlDocumentMode') as HtmlCardDocumentMode;

  if (!['prefill', 'patching', 'final'].includes(phase) ||
      !['view', 'edit'].includes(mode)) {
    throw new Error('HTML card requires canonical document phase and mode');
  }
  const session = createHtmlCardDocumentController({
    initialSnapshot: {
      mode,
      phase,
      source: item.getExtension('htmlDocumentSource') as
        | HtmlCardDocumentSource
        | undefined,
    },
    logicalViewport: normalizedLogicalViewport,
    onSnapshotChange: ({ mode, phase, source }) => {
      item.setExtensions({
        htmlDocumentMode: mode,
        htmlDocumentPhase: phase,
        htmlDocumentSource: source,
      });
    },
    patchEventName: STITCH_HTML_PATCH_RUNTIME_EVENT,
    previewHtml: typeof preview === 'string'
      ? preview
      : createHtmlStreamLoadingPreviewDocument({
        logicalViewport: normalizedLogicalViewport,
        pageId: item.id || 'html-card',
        pageTitle: item.name || 'HTML Preview',
      }),
    sandbox: 'allow-scripts allow-same-origin',
  });

  return {
    root: {
      className: 'web-ds-html-card-root',
      style: { overflow: 'hidden' },
    },
    content: session.content,
  };
}

export function createDesignSystemDemoCardTypeConfigs (
  options: { getLanguage?: () => DesignSystemUiLanguage } = {},
): CardTypeConfig[] {
  return [
    {
      type: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      label: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.label,
      iconUrl: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.icon,
      autoHeight: true,
      autoScale: false,
      html: item => createDesignSystemCardHTML(item, options.getLanguage?.()),
    },
    {
      type: UI_AGENT_CARD_TYPE.HTML.type,
      label: UI_AGENT_CARD_TYPE.HTML.label,
      iconUrl: UI_AGENT_CARD_TYPE.HTML.icon,
      autoHeight: true,
      autoHeightAnchor: 'top',
      html: item => createHtmlPatchCardHTML(item),
    },
  ];
}

export function registerDesignSystemDemoCardTypes (
  registry: Pick<
    Artis['htmlCard']['registry'],
    'has' | 'registerMany' | 'unregister'
  >,
  options: { getLanguage?: () => DesignSystemUiLanguage } = {},
): number {
  const configs = createDesignSystemDemoCardTypeConfigs(options);

  configs.forEach(config => {
    if (registry.has(config.type)) {
      registry.unregister(config.type);
    }
  });

  return registry.registerMany(configs);
}

/** 重新解析并挂载画布中所有 DesignSystem 卡片。 */
export function refreshDesignSystemDemoCards (artis: Artis): number {
  let refreshedCount = 0;

  artis.element.getSchemas().forEach(schema => {
    if (!schema.id ||
        schema.type !== ArtisItemType.CARD ||
        schema.property.cardType !== UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type) {
      return;
    }
    if (artis.htmlCard.refresh(schema.id)) {
      refreshedCount++;
    }
  });

  return refreshedCount;
}

export function isDesignSystemCardItem (item: unknown): item is CardItem {
  return isCardItem(item) && item.cardType === UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type;
}
