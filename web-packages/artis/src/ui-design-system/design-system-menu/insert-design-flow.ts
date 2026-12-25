import {
  applyDesignSystemPatchToSourceState,
  createDesignSystemLintArtifactFromMarkdown,
  resolveDesignSystemSourceState,
} from '@galacean/design-system';
import type { DesignSystemSourceState } from '@galacean/design-system';
import { createHtmlStreamPatchController } from '@galacean/design-system-ui';
import type { HtmlStreamPatchController, HtmlStreamPatchContent } from '@galacean/design-system-ui';
import { generateGUID, ArtisItemType } from '@galacean/artis';
import type { Artis, CardItemSchema } from '@galacean/artis';
import {
  renderHtmlPrototypeFinalDocument,
  renderHtmlPrototypeInitialDocument,
} from './demo-html-prototype';
import {
  AGENT_DESIGN_REPORT,
  AGENT_HTML_PAGES,
  DESIGN_SYSTEM_METADATA,
  GOOGLE_STITCH_DESIGN_REPORT,
  GOOGLE_STITCH_HTML_PAGES,
  HTML_CARD_SIZE,
} from './agent-mock-data';
import { createAgentExtension } from './agent-protocol';
import type { AgentArtifactMetadata, AgentHtmlPage, RuntimeDesignSystemPatchEvent } from './agent-protocol';
import {
  createDesignSystemPatchEvents,
} from './agent-patch-events';
import {
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
  UI_AGENT_CARD_TYPE,
} from './constants';
import {
  createDesignSystemSourceExtension,
} from './design-system-source';
import {
  createGoogleStitchHtmlStreamCanonicalInitialDocument,
  GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES,
} from './patch-flow';

type CardPosition = [number, number]

const AGENT_INSERT_STEP_INTERVAL_MS = 1400;
const AGENT_HTML_PREFILL_INTERVAL_MS = 650;
const GOOGLE_STITCH_HTML_STREAM_PATCH_INTERVAL_MS = 1800;
const AGENT_HTML_STREAM_CHUNK_INTERVAL_MS = 320;
const AGENT_HTML_STREAM_CHUNK_SIZE = 1200;
const HTML_CARD_START_POSITION: CardPosition = [1180, 440];
const HTML_CARD_HORIZONTAL_STEP = 820;

type InsertDesignAgentMockDesignReport = {
  designMd: string;
  pageBriefs: unknown[];
  tokens: unknown;
}

type InsertDesignAgentMockDataset = {
  designReport: InsertDesignAgentMockDesignReport;
  htmlNamePrefix: string;
  mockKind: string;
  pages: AgentHtmlPage[];
  requirementPrefix: string;
}

const DEFAULT_AGENT_MOCK_DATASET: InsertDesignAgentMockDataset = {
  designReport: AGENT_DESIGN_REPORT,
  htmlNamePrefix: 'Agent HTML',
  mockKind: 'agent-insert-design',
  pages: AGENT_HTML_PAGES,
  requirementPrefix: 'REQ_insert_design',
};

const STREAM_AGENT_MOCK_DATASET: InsertDesignAgentMockDataset = {
  ...DEFAULT_AGENT_MOCK_DATASET,
  htmlNamePrefix: 'Agent HTML Stream',
  mockKind: 'agent-insert-design-stream',
  requirementPrefix: 'REQ_insert_design_stream',
};

const STITCH_STREAM_AGENT_MOCK_DATASET: InsertDesignAgentMockDataset = {
  designReport: GOOGLE_STITCH_DESIGN_REPORT,
  htmlNamePrefix: 'Google Stitch HTML Stream',
  mockKind: 'agent-insert-google-stitch-html-stream',
  pages: GOOGLE_STITCH_HTML_PAGES,
  requirementPrefix: 'REQ_google_stitch_html_stream',
};

function createBlankDesignSystemSourceState (): DesignSystemSourceState {
  return resolveDesignSystemSourceState({
    frontMatter: {},
    markdownBody: '',
    phase: 'prefill',
  });
}

function createDesignReportSourceState (
  designReport: InsertDesignAgentMockDataset['designReport'],
): DesignSystemSourceState {
  return resolveDesignSystemSourceState({
    lint: createDesignSystemLintArtifactFromMarkdown(designReport.designMd),
    phase: 'final',
  });
}

function createDesignSystemCardInfo ({
  id,
  mockKind,
  requirementId,
  source,
}: {
  id: string;
  mockKind: string;
  requirementId: string;
  source: DesignSystemSourceState;
}): CardItemSchema {
  return {
    type: ArtisItemType.CARD,
    id,
    name: 'Agent DesignSystem 生成卡片',
    property: {
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      width: DESIGN_SYSTEM_METADATA.width,
      height: DESIGN_SYSTEM_METADATA.height,
      position: [520, 440],
    },
    extension: {
      ...createAgentExtension({
        artifactType: 'design-system',
        id,
        metadata: DESIGN_SYSTEM_METADATA,
        phase: source.phase,
        requirementId,
      }),
      ...createDesignSystemSourceExtension(source),
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: mockKind,
    },
  };
}

function createHtmlMetadata (
  page: AgentHtmlPage,
  index: number,
  pageCount: number,
): AgentArtifactMetadata {
  return {
    ...HTML_CARD_SIZE,
    ...(page.layout ? { layout: page.layout } : {}),
    layoutBlueprint: page.layoutBlueprint,
    pageIndex: index,
    pageCount,
    pageTitle: page.pageTitle,
  };
}

function createHtmlCardPosition (index: number): CardPosition {
  return [
    HTML_CARD_START_POSITION[0] + index * HTML_CARD_HORIZONTAL_STEP,
    HTML_CARD_START_POSITION[1],
  ];
}

function createEmptyAgentHtmlDocument (
  page: AgentHtmlPage,
  designReport: InsertDesignAgentMockDataset['designReport'],
): string {
  return renderHtmlPrototypeInitialDocument({
    agentEmpty: true,
    logicalViewport: HTML_CARD_SIZE,
    pageId: page.pageId,
    pageTitle: page.pageTitle,
    report: designReport,
  });
}

function createFinalAgentHtmlDocument (
  page: AgentHtmlPage,
  designReport: InsertDesignAgentMockDataset['designReport'],
): string {
  return renderHtmlPrototypeFinalDocument({
    logicalViewport: HTML_CARD_SIZE,
    page,
    report: designReport,
  });
}

function createStreamAgentHtmlDocument (
  page: AgentHtmlPage,
  designReport: InsertDesignAgentMockDataset['designReport'],
): string {
  return createFinalAgentHtmlDocument(page, designReport);
}

function createHtmlCardInfo ({
  id,
  index,
  dataset,
  page,
  requirementId,
}: {
  id: string;
  index: number;
  dataset: InsertDesignAgentMockDataset;
  page: AgentHtmlPage;
  requirementId: string;
}): CardItemSchema {
  const metadata = createHtmlMetadata(page, index, dataset.pages.length);

  return {
    type: ArtisItemType.CARD,
    id,
    name: `${dataset.htmlNamePrefix} ${index + 1} - ${page.pageTitle}`,
    property: {
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      width: metadata.width,
      height: metadata.height,
      position: createHtmlCardPosition(index),
    },
    extension: {
      ...createAgentExtension({
        artifactType: 'html',
        id,
        metadata,
        pageId: page.pageId,
        phase: 'prefill',
        requirementId,
      }),
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: `${dataset.mockKind}-html`,
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: 'prefill',
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: page.pageId,
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
      htmlDocumentMode: 'view',
      htmlDocumentPhase: 'prefill',
      htmlDocumentPreview: createEmptyAgentHtmlDocument(page, dataset.designReport),
      htmlLogicalViewport: { height: metadata.height, width: metadata.width },
    },
  };
}

function createGoogleStitchHtmlCardInfo ({
  id,
  index,
  dataset,
  page,
  requirementId,
}: {
  id: string;
  index: number;
  dataset: InsertDesignAgentMockDataset;
  page: AgentHtmlPage;
  requirementId: string;
}): CardItemSchema {
  const metadata = createHtmlMetadata(page, index, dataset.pages.length);

  return {
    type: ArtisItemType.CARD,
    id,
    name: `${dataset.htmlNamePrefix} ${index + 1} - ${page.pageTitle}`,
    property: {
      cardType: UI_AGENT_CARD_TYPE.HTML.type,
      width: metadata.width,
      height: metadata.height,
      position: createHtmlCardPosition(index),
    },
    extension: {
      ...createAgentExtension({
        artifactType: 'html',
        id,
        metadata,
        pageId: page.pageId,
        phase: 'prefill',
        requirementId,
      }),
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: `${dataset.mockKind}-html`,
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: 'prefill',
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: page.pageId,
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
      htmlDocumentMode: 'view',
      htmlDocumentPhase: 'prefill',
      htmlDocumentPreview: createGoogleStitchHtmlStreamCanonicalInitialDocument(),
      htmlLogicalViewport: { height: metadata.height, width: metadata.width },
    },
  };
}

function updateDesignSystemCard ({
  artis,
  cardId,
  patch,
  requirementId,
  source,
}: {
  artis: Artis;
  cardId: string;
  patch: RuntimeDesignSystemPatchEvent;
  requirementId: string;
  source: DesignSystemSourceState;
}): DesignSystemSourceState {
  const nextSource = applyDesignSystemPatchToSourceState(source, patch.patchContent) ?? source;

  artis.htmlCard.patch(cardId, patch.patchContent);
  artis.operations.setItemExtension(cardId, {
    ...createAgentExtension({
      artifactType: 'design-system',
      id: cardId,
      metadata: DESIGN_SYSTEM_METADATA,
      patchContent: patch.patchContent,
      phase: nextSource.phase,
      requirementId,
    }),
    ...createDesignSystemSourceExtension(nextSource),
  });
  console.log('[DesignSystemMenu] agent design system patch info', {
    cardId,
    patchInfo: patch,
    requirementId,
  });

  return nextSource;
}

function updateGoogleStitchHtmlStreamPatch ({
  artis,
  cardId,
  dataset,
  index,
  page,
  requirementId,
  patch,
}: {
  artis: Artis;
  cardId: string;
  dataset: InsertDesignAgentMockDataset;
  index: number;
  page: AgentHtmlPage;
  requirementId: string;
  patch: HtmlStreamPatchContent;
}): void {
  const complete = patch.kind === 'html-stream-complete';
  const phase = complete ? 'final' : 'patching';

  artis.operations.setItemExtension(cardId, {
    ...createAgentExtension({
      artifactType: 'html',
      id: cardId,
      metadata: createHtmlMetadata(page, index, dataset.pages.length),
      pageId: patch.pageId,
      patchContent: patch,
      phase,
      requirementId,
    }),
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: phase,
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: patch.pageId,
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.streamRevision]: patch.revision,
  });
  artis.htmlCard.patch(cardId, patch);
  console.log('[DesignSystemMenu] agent google stitch stream patch info', {
    cardId,
    htmlInfo: patch,
    requirementId,
  });
}

function finalizeHtmlCard ({
  artis,
  cardId,
  dataset,
  index,
  page,
  requirementId,
  streamRevision,
}: {
  artis: Artis;
  cardId: string;
  dataset: InsertDesignAgentMockDataset;
  index: number;
  page: AgentHtmlPage;
  requirementId: string;
  streamRevision?: number;
}): void {
  artis.operations.setItemExtension(cardId, {
    ...createAgentExtension({
      artifactType: 'html',
      id: cardId,
      metadata: createHtmlMetadata(page, index, dataset.pages.length),
      pageId: page.pageId,
      phase: 'final',
      requirementId,
    }),
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.phase]: 'final',
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.pageId]: page.pageId,
    [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.patchRevision]: Date.now(),
    ...(streamRevision !== undefined ? { [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.streamRevision]: streamRevision } : {}),
  });
  console.log('[DesignSystemMenu] agent final html info', {
    cardId,
    htmlInfo: {
      pageId: page.pageId,
      phase: 'final',
      requirementId,
    },
  });
}

function splitHtmlStreamChunks (html: string): string[] {
  const chunks: string[] = [];

  for (let index = 0; index < html.length; index += AGENT_HTML_STREAM_CHUNK_SIZE) {
    chunks.push(html.slice(index, index + AGENT_HTML_STREAM_CHUNK_SIZE));
  }

  return chunks;
}

function createHtmlStreamController ({
  artis,
  cardId,
  onComplete,
  page,
}: {
  artis: Artis;
  cardId: string;
  onComplete?: () => void;
  page: AgentHtmlPage;
}): HtmlStreamPatchController {
  return createHtmlStreamPatchController({
    onComplete,
    pageId: page.pageId,
    patch: payload => {
      return artis.htmlCard.patch(cardId, payload);
    },
  });
}

export type InsertDesignAgentMockFlow = {
  cancel: () => void;
  requirementId: string;
}

function createScheduler () {
  const timers = new Set<number>();

  return {
    cancel: () => {
      timers.forEach(timer => window.clearTimeout(timer));
      timers.clear();
    },
    schedule: (delay: number, task: () => void): void => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        task();
      }, delay);

      timers.add(timer);
    },
  };
}

function createCardItem (artis: Artis, cardInfo: CardItemSchema): string | undefined {
  const command = artis.command.execute(
    'item.create',
    { schemas: cardInfo },
  );

  return command.createdIds[0];
}

function selectItem (artis: Artis, id: string): void {
  artis.command.execute('selection.set', { newSelectedIds: [id] });
}

export function startInsertDesignAgentHtmlStreamMockFlow (artis: Artis): InsertDesignAgentMockFlow {
  const scheduler = createScheduler();
  const streamControllers = new Set<HtmlStreamPatchController>();
  const dataset = STREAM_AGENT_MOCK_DATASET;
  const requirementId = `${dataset.requirementPrefix}_${generateGUID()}`;
  const designSystemCardId = `UI_CARD_design_system_${requirementId}`;
  const blankSource = createBlankDesignSystemSourceState();
  const fullSource = createDesignReportSourceState(dataset.designReport);
  let currentDesignSystemSource = blankSource;

  const designSystemCardInfo = createDesignSystemCardInfo({
    id: designSystemCardId,
    mockKind: dataset.mockKind,
    requirementId,
    source: blankSource,
  });
  const insertedDesignSystemCardId = createCardItem(artis, designSystemCardInfo);

  if (insertedDesignSystemCardId) {
    selectItem(artis, insertedDesignSystemCardId);
  }
  console.log('[DesignSystemMenu] agent stream prefill design system info', {
    designSystemInfo: designSystemCardInfo,
    id: insertedDesignSystemCardId,
    requirementId,
  });

  createDesignSystemPatchEvents(fullSource).forEach((patch, index) => {
    scheduler.schedule(AGENT_INSERT_STEP_INTERVAL_MS * (index + 1), () => {
      currentDesignSystemSource = updateDesignSystemCard({
        artis,
        cardId: designSystemCardId,
        patch,
        requirementId,
        source: currentDesignSystemSource,
      });
    });
  });

  const htmlCardInfos = dataset.pages.map((page, index) => ({
    cardId: `UI_CARD_html_${requirementId}_${page.pageId}`,
    index,
    page,
  }));
  const htmlPrefillStart = AGENT_INSERT_STEP_INTERVAL_MS * 4;

  htmlCardInfos.forEach(({ cardId, index, page }) => {
    scheduler.schedule(htmlPrefillStart + AGENT_HTML_PREFILL_INTERVAL_MS * index, () => {
      const cardInfo = createHtmlCardInfo({
        dataset,
        id: cardId,
        index,
        page,
        requirementId,
      });
      const insertedHtmlCardId = createCardItem(artis, cardInfo);

      if (insertedHtmlCardId) {
        selectItem(artis, insertedHtmlCardId);
      }
      console.log('[DesignSystemMenu] agent stream prefill html info', {
        htmlInfo: cardInfo,
        id: insertedHtmlCardId,
        requirementId,
      });
    });
  });

  let streamDelay = htmlPrefillStart + AGENT_HTML_PREFILL_INTERVAL_MS * dataset.pages.length + AGENT_INSERT_STEP_INTERVAL_MS;

  htmlCardInfos.forEach(({ cardId, index, page }) => {
    let streamRevision = 0;
    const controller = createHtmlStreamController({
      artis,
      cardId,
      onComplete: () => {
        streamRevision += 1;
      },
      page,
    });

    streamControllers.add(controller);
    const html = createStreamAgentHtmlDocument(page, dataset.designReport);

    splitHtmlStreamChunks(html).forEach(chunk => {
      scheduler.schedule(streamDelay, () => {
        controller.push(chunk);
        streamRevision += 1;
      });
      streamDelay += AGENT_HTML_STREAM_CHUNK_INTERVAL_MS;
    });
    scheduler.schedule(streamDelay, () => {
      controller.complete();
      streamControllers.delete(controller);
      finalizeHtmlCard({
        artis,
        cardId,
        dataset,
        index,
        page,
        requirementId,
        streamRevision,
      });
    });
    streamDelay += AGENT_INSERT_STEP_INTERVAL_MS;
  });

  return {
    cancel: () => {
      scheduler.cancel();
      streamControllers.forEach(controller => {
        controller.cancel();
      });
      streamControllers.clear();
    },
    requirementId,
  };
}

export function startInsertDesignGoogleStitchHtmlStreamMockFlow (artis: Artis): InsertDesignAgentMockFlow {
  const scheduler = createScheduler();
  const dataset = STITCH_STREAM_AGENT_MOCK_DATASET;
  const requirementId = `${dataset.requirementPrefix}_${generateGUID()}`;
  const designSystemCardId = `UI_CARD_design_system_${requirementId}`;
  const blankSource = createBlankDesignSystemSourceState();
  const fullSource = createDesignReportSourceState(dataset.designReport);
  let currentDesignSystemSource = blankSource;

  const designSystemCardInfo = createDesignSystemCardInfo({
    id: designSystemCardId,
    mockKind: dataset.mockKind,
    requirementId,
    source: blankSource,
  });
  const insertedDesignSystemCardId = createCardItem(artis, designSystemCardInfo);

  if (insertedDesignSystemCardId) {
    selectItem(artis, insertedDesignSystemCardId);
  }
  console.log('[DesignSystemMenu] agent google stitch prefill design system info', {
    designSystemInfo: designSystemCardInfo,
    id: insertedDesignSystemCardId,
    requirementId,
  });

  createDesignSystemPatchEvents(fullSource).forEach((patch, index) => {
    scheduler.schedule(AGENT_INSERT_STEP_INTERVAL_MS * (index + 1), () => {
      currentDesignSystemSource = updateDesignSystemCard({
        artis,
        cardId: designSystemCardId,
        patch,
        requirementId,
        source: currentDesignSystemSource,
      });
    });
  });

  const htmlCardInfos = dataset.pages.map((page, index) => ({
    cardId: `UI_CARD_html_${requirementId}_${page.pageId}`,
    index,
    page,
  }));
  const htmlPrefillStart = AGENT_INSERT_STEP_INTERVAL_MS * 4;

  htmlCardInfos.forEach(({ cardId, index, page }) => {
    scheduler.schedule(htmlPrefillStart + AGENT_HTML_PREFILL_INTERVAL_MS * index, () => {
      const cardInfo = createGoogleStitchHtmlCardInfo({
        dataset,
        id: cardId,
        index,
        page,
        requirementId,
      });
      const insertedHtmlCardId = createCardItem(artis, cardInfo);

      if (insertedHtmlCardId) {
        selectItem(artis, insertedHtmlCardId);
      }
      console.log('[DesignSystemMenu] agent google stitch prefill html info', {
        htmlInfo: cardInfo,
        id: insertedHtmlCardId,
        requirementId,
      });
    });
  });

  let streamDelay = htmlPrefillStart + AGENT_HTML_PREFILL_INTERVAL_MS * dataset.pages.length + AGENT_INSERT_STEP_INTERVAL_MS;

  htmlCardInfos.forEach(({ cardId, index, page }) => {
    GOOGLE_STITCH_HTML_STREAM_DEBUG_PATCHES.forEach(patch => {
      scheduler.schedule(streamDelay, () => {
        updateGoogleStitchHtmlStreamPatch({
          artis,
          cardId,
          dataset,
          index,
          page,
          requirementId,
          patch,
        });
      });
      streamDelay += GOOGLE_STITCH_HTML_STREAM_PATCH_INTERVAL_MS;
    });
    streamDelay += AGENT_INSERT_STEP_INTERVAL_MS;
  });

  return {
    cancel: scheduler.cancel,
    requirementId,
  };
}

export const __INSERT_DESIGN_AGENT_MOCK__ = {
  AGENT_DESIGN_REPORT,
  AGENT_HTML_PAGES,
  createEmptyAgentHtmlDocument,
  createFinalAgentHtmlDocument,
};
