import { downloadHTML } from '@/utils';
import {
  applyDesignSystemPatchToSourceState,
  resolveDesignSystemSourceState,
} from '@galacean/design-system';
import { HTML_CARD_DESIGN_MODE_PATCH_KIND } from '@galacean/design-system-ui';
import { ArtisItemType, generateGUID } from '@galacean/artis';
import type { Artis, CardItemSchema } from '@galacean/artis';

import {
  createUiAgentCardExtension,
  UI_AGENT_CARD_EXTENSION_KEY,
} from './agent-protocol';
import { DESIGN_SYSTEM_METADATA } from './agent-mock-data';
import { createDesignSystemCardSchema } from './design-system-card-schema';
import {
  DEFAULT_UI_AGENT_CARD_PHASE,
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
  UI_AGENT_CARD_TYPE,
} from './constants';
import { createDefaultDesignSystemSourceState } from './design-system-source';
import type { DesignSystemSourceState } from './design-system-source';
import {
  startInsertDesignAgentHtmlStreamMockFlow,
  startInsertDesignGoogleStitchHtmlStreamMockFlow,
} from './insert-design-flow';
import {
  createHtmlStreamDebugInitialDocument,
  createOrdinaryHtmlStreamDebugInitialDocument,
  createRealHtmlStreamDebugInitialDocument,
  createRealMeituanFinalHtmlDocument,
  DESIGN_SYSTEM_PATCH_EVENTS,
  startDesignSystemPatchMockFlow,
  startHtmlStreamDebugMockFlow,
  startOrdinaryHtmlStreamDebugMockFlow,
  startRealHtmlStreamDebugMockFlow,
} from './patch-flow';
import realMeituanDesignReport from './real-meituan-design-report.json';

type CardPosition = [number, number]

const DESIGN_SYSTEM_CARD_POSITION: CardPosition = [560, 420];
const HTML_STREAM_DEBUG_CARD_POSITION: CardPosition = [380, 220];
const ORDINARY_HTML_STREAM_DEBUG_CARD_POSITION: CardPosition = [1220, 220];
const REAL_HTML_STREAM_DEBUG_CARD_POSITION: CardPosition = [2060, 220];

export type DesignSystemDemoScenario = {
  key: string;
  label: string;
  run: (artis: Artis, options?: DesignSystemDemoActionOptions) => void;
}

export type DesignSystemDemoScenarioGroup = {
  key: string;
  label: string;
  scenarios: DesignSystemDemoScenario[];
}

export type DesignSystemDemoActionOptions = {
  notify?: (type: DesignSystemDemoNotificationType, content: string) => void;
}

export type DesignSystemDemoNotificationType = 'error' | 'success' | 'warning'

function showMessage (
  options: DesignSystemDemoActionOptions,
  type: DesignSystemDemoNotificationType,
  content: string,
): void {
  options.notify?.(type, content);
}

function createFinalDesignSystemSourceState (): DesignSystemSourceState {
  return DESIGN_SYSTEM_PATCH_EVENTS.reduce(
    (source, event) => applyDesignSystemPatchToSourceState(source, event) ?? source,
    createDefaultDesignSystemSourceState(),
  );
}

function createHtmlPatchCardInfo ({
  html,
  id,
  name,
  phase,
  position,
  requirementId,
  logicalViewport = { height: 900, width: 1440 },
}: {
  html: string;
  id: string;
  name: string;
  phase: typeof DEFAULT_UI_AGENT_CARD_PHASE | 'patching' | 'final';
  position: CardPosition;
  requirementId?: string;
  logicalViewport?: { height: number; width: number };
}): CardItemSchema {
  return {
    type: ArtisItemType.CARD,
    id,
    name,
    property: {
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      width: 760,
      height: 520,
      position,
    },
    extension: {
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'html-patch',
      ...(requirementId
        ? {
          [UI_AGENT_CARD_EXTENSION_KEY]: createUiAgentCardExtension({
            artifactType: 'html',
            id,
            requirementId,
          }),
        }
        : {}),
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: phase,
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
      htmlDocumentMode: 'view',
      htmlDocumentPhase: phase,
      ...(phase === 'final'
        ? {
          htmlDocumentSource: {
            agentHtml: html,
            logicalViewport,
            resolvedHtml: html,
            revision: 0,
          },
        }
        : { htmlDocumentPreview: html }),
      htmlLogicalViewport: logicalViewport,
    },
  };
}

function createCardItem (
  artis: Artis,
  cardInfo: CardItemSchema,
  errorMessage: string,
  options: DesignSystemDemoActionOptions,
): string | undefined {
  const command = artis.command.execute('item.create', { schemas: cardInfo });
  const id = command.createdIds[0];

  if (!id) {
    showMessage(options, 'error', errorMessage);

    return undefined;
  }

  artis.command.execute('selection.set', { newSelectedIds: [id] });

  return id;
}

function logInsertedDesignSystemInfo (id: string, cardInfo: CardItemSchema): void {
  console.log('[DesignSystemMenu] inserted design system info', {
    designSystemInfo: cardInfo,
    id,
  });
}

function logInsertedHtmlInfo (id: string, cardInfo: CardItemSchema): void {
  console.log('[DesignSystemMenu] inserted html info', {
    htmlInfo: cardInfo,
    id,
  });
}

export function insertDesignSystemPatchCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const source = createDefaultDesignSystemSourceState();
  const cardId = generateGUID();
  const cardInfo = createDesignSystemCardSchema({
    id: cardId,
    metadata: DESIGN_SYSTEM_METADATA,
    name: 'DesignSystem Preview 卡片',
    position: DESIGN_SYSTEM_CARD_POSITION,
    source,
  });
  const id = createCardItem(artis, cardInfo, 'DesignSystem 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedDesignSystemInfo(id, cardInfo);
  startDesignSystemPatchMockFlow(artis, id);
  showMessage(options, 'success', '已插入 DesignSystem 卡片，开始 patch front matter 和 markdown body');
}

export function insertHtmlStreamDebugCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const cardId = generateGUID();
  const cardInfo = createHtmlPatchCardInfo({
    html: createHtmlStreamDebugInitialDocument(),
    id: cardId,
    name: 'HTML Stream Debug 卡片',
    phase: DEFAULT_UI_AGENT_CARD_PHASE,
    position: HTML_STREAM_DEBUG_CARD_POSITION,
  });
  const id = createCardItem(artis, cardInfo, 'HTML Stream Debug 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedHtmlInfo(id, cardInfo);
  startHtmlStreamDebugMockFlow(artis, id);
  showMessage(options, 'success', '已插入 HTML Stream Debug 卡片，开始推送 snapshot');
}

export function insertOrdinaryHtmlStreamDebugCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const cardId = generateGUID();
  const cardInfo = createHtmlPatchCardInfo({
    html: createOrdinaryHtmlStreamDebugInitialDocument(),
    id: cardId,
    name: '普通 HTML Stream Debug 卡片',
    phase: DEFAULT_UI_AGENT_CARD_PHASE,
    position: ORDINARY_HTML_STREAM_DEBUG_CARD_POSITION,
  });
  const id = createCardItem(artis, cardInfo, '普通 HTML Stream Debug 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedHtmlInfo(id, cardInfo);
  startOrdinaryHtmlStreamDebugMockFlow(artis, id);
  showMessage(options, 'success', '已插入普通 HTML Stream Debug 卡片，开始推送 body snapshot');
}

export function insertFinalDesignSystemCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const cardId = generateGUID();
  const cardInfo = createDesignSystemCardSchema({
    id: cardId,
    metadata: DESIGN_SYSTEM_METADATA,
    name: 'Final DesignSystem Preview 卡片',
    position: DESIGN_SYSTEM_CARD_POSITION,
    source: createFinalDesignSystemSourceState(),
  });
  const id = createCardItem(artis, cardInfo, '最终 DesignSystem 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedDesignSystemInfo(id, cardInfo);
  showMessage(options, 'success', '已插入最终 DesignSystem 卡片');
}

export function startNaturalHtmlStreamScenario (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const flow = startInsertDesignAgentHtmlStreamMockFlow(artis);

  showMessage(options, 'success', `已开始模拟自然 HTML Stream：${flow.requirementId}`);
}

export function patchSelectedHtmlDesignMode (
  artis: Artis,
  action: 'enter' | 'exit' | 'save',
  options: DesignSystemDemoActionOptions = {},
): void {
  const selectedCardId = getSelectedItemId(artis);

  if (!selectedCardId) {
    showMessage(options, 'warning', '请先选中一个 Google Stitch HTML 卡片');

    return;
  }

  const handled = artis.htmlCard.patch(selectedCardId, {
    action,
    kind: HTML_CARD_DESIGN_MODE_PATCH_KIND,
  });

  if (!handled) {
    showMessage(options, 'warning', '当前选中卡片暂不支持 HTML designMode');

    return;
  }

  const actionLabel = action === 'enter'
    ? '已进入 HTML designMode'
    : action === 'save'
      ? '已保存 HTML designMode 修改'
      : '已退出 HTML designMode';

  showMessage(options, 'success', actionLabel);
}

function safeHtmlFileName (name: string | undefined): string {
  const normalized = (name || 'html-prototype')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'html-prototype';
}

export function exportSelectedHtmlCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const selectedCardId = getSelectedItemId(artis);

  if (!selectedCardId) {
    showMessage(options, 'warning', '请先选中一个 HTML 卡片');

    return;
  }

  const item = artis.item.getArtisItem(selectedCardId);
  const cardType = (item as { property?: { cardType?: unknown } } | undefined)?.property?.cardType;

  if (item?.type !== ArtisItemType.CARD || cardType !== UI_AGENT_CARD_TYPE.HTML.type) {
    showMessage(options, 'warning', '当前选中项不是 HTML 卡片');

    return;
  }

  const extension = artis.operations.getItemExtension(selectedCardId);
  const source = extension?.htmlDocumentSource as { agentHtml?: unknown } | undefined;
  const html = typeof source?.agentHtml === 'string' ? source.agentHtml : undefined;

  if (!html?.trim()) {
    showMessage(options, 'warning', '当前 HTML 卡片还没有可导出的内联 HTML');

    return;
  }

  downloadHTML(html, `${safeHtmlFileName(item.name)}.html`);
  showMessage(options, 'success', '已导出 HTML');
}

export function startGoogleStitchHtmlStreamScenario (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const flow = startInsertDesignGoogleStitchHtmlStreamMockFlow(artis);

  showMessage(options, 'success', `已开始模拟 Google Stitch HTML Stream：${flow.requirementId}`);
}

export function insertRealMeituanHtmlStreamScenario (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const requirementId = `REQ_real_meituan_${generateGUID()}`;
  const designSystemCardId = generateGUID();
  const designSystemCardInfo = createDesignSystemCardSchema({
    id: designSystemCardId,
    metadata: DESIGN_SYSTEM_METADATA,
    name: '真实美团 Design System 卡片',
    position: [1220, 820],
    requirementId,
    source: resolveDesignSystemSourceState({
      lint: realMeituanDesignReport,
      phase: 'final',
    }),
  });
  const insertedDesignSystemId = createCardItem(
    artis,
    designSystemCardInfo,
    '真实美团 Design System 卡片插入失败',
    options,
  );

  if (!insertedDesignSystemId) {
    return;
  }
  logInsertedDesignSystemInfo(insertedDesignSystemId, designSystemCardInfo);

  const cardId = generateGUID();
  const cardInfo = createHtmlPatchCardInfo({
    html: createRealHtmlStreamDebugInitialDocument(),
    id: cardId,
    name: '真实美团 HTML Chunk 卡片',
    phase: DEFAULT_UI_AGENT_CARD_PHASE,
    position: REAL_HTML_STREAM_DEBUG_CARD_POSITION,
    requirementId,
    logicalViewport: { height: 667, width: 375 },
  });
  const id = createCardItem(artis, cardInfo, '真实美团 HTML Chunk 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedHtmlInfo(id, cardInfo);
  startRealHtmlStreamDebugMockFlow(artis, id);
  showMessage(options, 'success', '已插入真实美团 HTML Chunk 卡片，开始重放生产分片');
}

export function insertFinalMeituanHtmlCard (
  artis: Artis,
  options: DesignSystemDemoActionOptions = {},
): void {
  const cardId = generateGUID();
  const cardInfo = createHtmlPatchCardInfo({
    html: createRealMeituanFinalHtmlDocument(),
    id: cardId,
    name: '真实美团最终 HTML 卡片',
    phase: 'final',
    position: REAL_HTML_STREAM_DEBUG_CARD_POSITION,
  });
  const id = createCardItem(artis, cardInfo, '真实美团最终 HTML 卡片插入失败', options);

  if (!id) {
    return;
  }

  logInsertedHtmlInfo(id, cardInfo);
  showMessage(options, 'success', '已直接插入真实美团最终 HTML 卡片');
}

function getSelectedItemId (artis: Artis): string | undefined {
  return artis.operations.getActiveItemIds()[0];
}

export const DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS: DesignSystemDemoScenarioGroup[] = [
  {
    key: 'cards-and-streams',
    label: '卡片与流式生成',
    scenarios: [
      { key: 'design-system-patch', label: 'DesignSystem 流式 Patch', run: insertDesignSystemPatchCard },
      { key: 'html-stream-debug', label: 'HTML Stream Debug', run: insertHtmlStreamDebugCard },
      { key: 'ordinary-html-stream', label: '普通 HTML Stream Debug', run: insertOrdinaryHtmlStreamDebugCard },
      { key: 'final-design-system', label: '最终 DesignSystem', run: insertFinalDesignSystemCard },
      { key: 'natural-agent-stream', label: '完整 Agent HTML Stream', run: startNaturalHtmlStreamScenario },
    ],
  },
  {
    key: 'selected-html-actions',
    label: '选中 HTML 操作',
    scenarios: [
      { key: 'design-mode-enter', label: '进入 HTML 编辑', run: (artis, options) => patchSelectedHtmlDesignMode(artis, 'enter', options) },
      { key: 'design-mode-save', label: '保存 HTML 编辑', run: (artis, options) => patchSelectedHtmlDesignMode(artis, 'save', options) },
      { key: 'design-mode-exit', label: '退出 HTML 编辑', run: (artis, options) => patchSelectedHtmlDesignMode(artis, 'exit', options) },
      { key: 'export-html', label: '导出选中 HTML', run: exportSelectedHtmlCard },
    ],
  },
  {
    key: 'production-cases',
    label: 'HTML Stream Cases',
    scenarios: [
      { key: 'google-stitch', label: 'Google Stitch：Burger King', run: startGoogleStitchHtmlStreamScenario },
      { key: 'real-meituan-stream', label: '生产 SSE：美团', run: insertRealMeituanHtmlStreamScenario },
      { key: 'real-meituan-final', label: '美团：直接插入最终 HTML', run: insertFinalMeituanHtmlCard },
    ],
  },
];
