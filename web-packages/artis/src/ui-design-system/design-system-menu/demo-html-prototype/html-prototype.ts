import {
  buildDesignSystemRuntimePayloadFromReport,
  patchHtmlTailwindConfig,
} from '@galacean/design-system';
import {
  HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  HTML_PROTOTYPE_PATCH_READY_EVENT,
  HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  createHtmlStreamLoadingShellDocument,
  isHtmlStreamChunkContent,
  isHtmlStreamCompleteContent,
  renderHtmlPreviewPatchEffectCss,
  shouldApplyHtmlStreamRevision,
  prepareHtmlForCanvas,
  buildHtmlPrototypePatchRuntimeScript,
} from '@galacean/design-system-ui';
import type {
  HtmlPatchContent,
  HtmlPrototypePatchEvent,
  HtmlPrototypePhase,
  HtmlStreamChunkContent,
  HtmlStreamCompleteContent,
} from '@galacean/design-system-ui';
import {
  HTML_BLUEPRINT_COMPOSITIONS,
  normalizeHtmlLayoutBlueprint,
  renderHtmlBlueprintBaseCss,
  renderHtmlBlueprintHero,
  renderHtmlBlueprintModule,
} from './html-blueprint';
import type {
  HtmlBlueprintComposition,
  HtmlBlueprintMediaSlot,
  HtmlBlueprintVisualProfile,
  HtmlBlueprintVisualWeight,
  HtmlLayoutBlueprint,
} from './html-blueprint';

type JsonRecord = Record<string, unknown>

export {
  HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  HTML_PROTOTYPE_PATCH_READY_EVENT,
  HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  isHtmlStreamChunkContent,
  isHtmlStreamCompleteContent,
  shouldApplyHtmlStreamRevision,
};

export type {
  HtmlPatchContent,
  HtmlPrototypePatchEvent,
  HtmlPrototypePhase,
  HtmlStreamChunkContent,
  HtmlStreamCompleteContent,
};

export const HTML_SECTION_KINDS = [
  'feature',
  'showcase',
  'card-grid',
  'stats',
  'steps',
  'cta',
  'product-grid',
  'comparison',
  'schedule',
  'feed',
  'form',
  'order-status',
] as const;

export type HtmlSectionKind = typeof HTML_SECTION_KINDS[number]

export type HtmlIntentSection = {
  action?: string;
  composition?: HtmlBlueprintComposition;
  description: string;
  eyebrow?: string;
  id: string;
  kind: HtmlSectionKind;
  media?: string;
  mediaSlot?: HtmlBlueprintMediaSlot;
  meta?: string;
  role?: string;
  title: string;
  visualProfile?: HtmlBlueprintVisualProfile;
  visualWeight?: HtmlBlueprintVisualWeight;
}

export type HtmlPageLayout = {
  contentRegions?: string[];
  footer: string;
  header: string;
  sharedRegions?: string[];
  shell: string;
  sidebar?: string;
}

export type HtmlIntentPage = {
  assetRules?: string[];
  heroCopy: string;
  heroTitle: string;
  keySections?: string[];
  layoutBlueprint: HtmlLayoutBlueprint;
  layout: HtmlPageLayout;
  navigation?: string[];
  pageCount: number;
  pageId: string;
  pageIndex: number;
  pageKey?: string;
  pageGoal?: string;
  pageRole?: string;
  pageTitle: string;
  primaryActions?: string[];
  requiredStates?: string[];
  sections: HtmlIntentSection[];
  sectionIntents?: HtmlIntentSection[];
}

export type HtmlIntentPlan = {
  pages: HtmlIntentPage[];
  reportUsage: {
    consumedFields: string[];
    source: 'design-report.json';
  };
  styleHints: {
    density: 'compact' | 'comfortable' | 'editorial';
    referenceProfile?: string;
    visualArchetype: string;
  };
  version: 1;
}

export type HtmlPrototypeQualityReport = {
  checks: {
    id: string;
    message: string;
    passed: boolean;
  }[];
  metrics: {
    actionCount: number;
    sectionCount: number;
    sectionKindCount: number;
  };
  passed: boolean;
}

export type HtmlPrototypeInspectReport = {
  previewPolicy: 'skip' | 'optional-visual-preview';
  quality: HtmlPrototypeQualityReport;
  readyForComplete: boolean;
  suggestions: string[];
}

export type HtmlIntentPlanOptions = {
  device?: 'mobile' | 'desktop';
}

export type RenderHtmlPrototypeInitialDocumentOptions = {
  agentEmpty?: boolean;
  minPatchRevealMs?: number;
  logicalViewport: {
    height: number;
    width: number;
  };
  pageId: string;
  pageTitle: string;
  patchEventName?: string;
  patchMessageSource?: string;
  report: unknown;
  runtimeScriptUrl?: string;
}

export type CreateHtmlStreamPreviewDocumentOptions = {
  logicalViewport: {
    height: number;
    width: number;
  };
  minPatchRevealMs?: number;
  pageId: string;
  pageTitle: string;
  patchEventName?: string;
  patchMessageSource?: string;
  report?: unknown;
  runtimeScriptUrl?: string;
}

export type CreateHtmlStreamLoadingPreviewDocumentOptions = {
  logicalViewport: {
    height: number;
    width: number;
  };
  minPatchRevealMs?: number;
  pageId?: string;
  pageTitle?: string;
  patchEventName?: string;
  patchMessageSource?: string;
  report?: unknown;
  runtimeScriptUrl?: string;
}

export type RenderHtmlPrototypeFinalDocumentOptions = {
  logicalViewport: {
    height: number;
    width: number;
  };
  page: HtmlIntentPage;
  report: unknown;
}

export type MutateHtmlPrototypeOptions = {
  html?: string;
  placement: 'append' | 'replace';
  target: string;
  text?: string;
}

type DesignRuntimePayload = ReturnType<typeof buildDesignSystemRuntimePayloadFromReport>

export type RenderHtmlPrototypeSectionOptions = Omit<HtmlIntentSection, 'kind'> & {
  kind?: HtmlSectionKind;
}

export type HtmlPrototypeReusableRegionRole = 'header' | 'footer' | 'sidebar' | 'region'

function isRecord (value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString (value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringArray (value: unknown) {
  return Array.isArray(value)
    ? value.map(item => asString(item)).filter(Boolean)
    : [];
}

function escapeHtml (value: string) {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;',
  }[char] ?? char));
}

function escapeRegExp (value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slug (value: string, fallback: string) {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || fallback;
}

function slugClass (value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';
}

function humanize (value: string) {
  return value
    .split(/[-_]+/g)
    .filter(Boolean)
    .map(part => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

function splitMeta (value: string | undefined, fallback: string[]) {
  if (!value?.trim()) {
    return fallback;
  }

  return value
    .split(/[|，、]/g)
    .map(item => item.trim())
    .filter(Boolean);
}

function splitMetaPair (value: string, fallbackDetail: string) {
  const parts = value.split(/[:：]/g).map(part => part.trim()).filter(Boolean);

  if (parts.length <= 1) {
    return [value.trim(), fallbackDetail] as const;
  }
  if (parts.length >= 3 && /^\d{1,2}$/.test(parts[0]) && /^\d{2}$/.test(parts[1])) {
    return [`${parts[0]}:${parts[1]}`, parts.slice(2).join(':')] as const;
  }

  return [parts[0], parts.slice(1).join(':') || fallbackDetail] as const;
}

function pageBriefs (report: unknown) {
  if (!isRecord(report) || !Array.isArray(report.pageBriefs)) {
    return [];
  }

  return report.pageBriefs.filter(isRecord);
}

function reportTokens (report: unknown) {
  return isRecord(report) && isRecord(report.tokens) ? report.tokens : undefined;
}

function reportText (report: unknown, brief?: JsonRecord) {
  if (!isRecord(report)) {
    return '';
  }
  const tokens = reportTokens(report);
  const parts = [
    tokens ? asString(tokens.name) : '',
    asString(report.designMd),
  ];
  const briefs = brief ? [brief] : pageBriefs(report);

  for (const item of briefs) {
    parts.push(
      asString(item.pageKey),
      asString(item.pageTitle),
      asString(item.pageRole),
      asString(item.pageGoal),
      ...asStringArray(item.keySections),
      ...asStringArray(item.primaryActions),
      ...asStringArray(item.requiredStates),
    );
  }

  return parts.filter(Boolean).join(' ');
}

function layoutValue (brief: JsonRecord, key: keyof HtmlPageLayout) {
  return isRecord(brief.layout) ? asString(brief.layout[key]) : '';
}

function inferShell (report: unknown, brief: JsonRecord, device?: 'mobile' | 'desktop') {
  const explicit = layoutValue(brief, 'shell');

  if (explicit) {
    return explicit;
  }
  const text = reportText(report, brief).toLowerCase();

  if (device === 'mobile' || /app|支付|外卖|订单|服务/.test(text)) {
    return 'app';
  }
  if (/dashboard|admin|管理|赛事|schedule|matches/.test(text)) {
    return 'dashboard';
  }

  return 'marketing';
}

function inferHeader (report: unknown, brief: JsonRecord) {
  const explicit = layoutValue(brief, 'header');

  if (explicit) {
    return explicit;
  }
  const text = reportText(report, brief).toLowerCase();

  if (/alipay|支付宝/.test(text)) {
    return 'alipay-app-header';
  }
  if (/meituan|美团/.test(text)) {
    return 'meituan-app-header';
  }
  if (/starbucks|coffee|咖啡/.test(text)) {
    return 'global-coffee-nav';
  }
  if (/apple|iphone|mac/.test(text)) {
    return 'global-product-nav';
  }
  if (/fifa|world cup|赛事/.test(text)) {
    return 'tournament-nav';
  }
  if (/zoo|动物园|红山/.test(text)) {
    return 'zoo-visit-nav';
  }
  if (/shop|commerce|商城|商品/.test(text)) {
    return 'commerce-header';
  }

  return 'global-prototype-header';
}

function inferFooter (report: unknown, brief: JsonRecord) {
  const explicit = layoutValue(brief, 'footer');

  if (explicit) {
    return explicit;
  }
  const text = reportText(report, brief).toLowerCase();

  if (/订单|order/.test(text)) {
    return 'order-action-footer';
  }
  if (/支付|pay/.test(text)) {
    return 'pay-action-footer';
  }
  if (/iphone|buy|购买/.test(text)) {
    return 'buy-footer';
  }
  if (/support|支持/.test(text)) {
    return 'support-footer';
  }
  if (/ticket|venue|场馆/.test(text)) {
    return 'ticket-footer';
  }
  if (/cart|checkout|购物车|结算/.test(text)) {
    return 'checkout-footer';
  }
  if (/starbucks|coffee|咖啡/.test(text)) {
    return 'coffeehouse-footer';
  }
  if (/alipay|支付宝/.test(text)) {
    return 'alipay-tabbar';
  }
  if (/meituan|美团/.test(text)) {
    return 'meituan-tabbar';
  }
  if (/zoo|动物园|红山/.test(text)) {
    return 'zoo-public-footer';
  }

  return 'prototype-footer';
}

function kindFor (text: string): HtmlSectionKind {
  const lower = text.toLowerCase();

  if (/商品|product|sku|推荐|recommend/.test(lower)) {
    return 'product-grid';
  }
  if (/对比|比较|compare|comparison/.test(lower)) {
    return 'comparison';
  }
  if (/赛程|日程|schedule|calendar|时间/.test(lower)) {
    return 'schedule';
  }
  if (/动态|记录|交易|feed|news|消息/.test(lower)) {
    return 'feed';
  }
  if (/表单|预约|报名|申请|form/.test(lower)) {
    return 'form';
  }
  if (/订单|配送|进度|tracking|status/.test(lower)) {
    return 'order-status';
  }
  if (/指标|数据|统计|stats|metric/.test(lower)) {
    return 'stats';
  }
  if (/流程|步骤|step|plan|路线/.test(lower)) {
    return 'steps';
  }
  if (/购买|提交|兑换|cta|行动|优惠/.test(lower)) {
    return 'cta';
  }
  if (/展示|主推|hero|showcase|视觉/.test(lower)) {
    return 'showcase';
  }

  return 'card-grid';
}

function metaFor (kind: HtmlSectionKind, title: string, brief: JsonRecord) {
  const actions = asStringArray(brief.primaryActions);
  const states = asStringArray(brief.requiredStates);

  if (kind === 'stats') {
    return '24h:响应|98%:稳定|3:关键流程';
  }
  if (kind === 'steps' || kind === 'order-status') {
    return states.length ? states.join('|') : '开始|处理中|完成';
  }
  if (kind === 'product-grid') {
    return `${title}:主推|精选方案:推荐|附加服务:可选`;
  }
  if (kind === 'comparison') {
    return `${title}:核心差异|方案 B:灵活选择|方案 C:高级支持`;
  }
  if (kind === 'schedule') {
    return '09:00:开始|14:00:重点事项|18:00:收尾';
  }
  if (kind === 'feed') {
    return `${title}:最新动态|提醒:需要关注|建议:下一步行动`;
  }
  if (kind === 'form') {
    return '姓名|联系方式|预约时间';
  }

  return actions.length ? actions.join('|') : undefined;
}

function sectionKind (value: unknown): HtmlSectionKind | undefined {
  const raw = asString(value);

  return (HTML_SECTION_KINDS as readonly string[]).includes(raw)
    ? raw as HtmlSectionKind
    : undefined;
}

function sectionCompositionValue (value: unknown): HtmlBlueprintComposition | undefined {
  const raw = asString(value);

  return (HTML_BLUEPRINT_COMPOSITIONS as readonly string[]).includes(raw)
    ? raw as HtmlBlueprintComposition
    : undefined;
}

function visualWeightValue (value: unknown): HtmlBlueprintVisualWeight | undefined {
  const raw = asString(value);

  return raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'dominant'
    ? raw
    : undefined;
}

function mediaSlotValue (value: unknown): HtmlBlueprintMediaSlot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const role = asString(value.role);

  if (!role) {
    return undefined;
  }
  const aspectRatio = asString(value.aspectRatio);

  return {
    role,
    ...(aspectRatio === 'square' || aspectRatio === 'wide' || aspectRatio === 'portrait' || aspectRatio === 'panoramic'
      ? { aspectRatio }
      : {}),
    ...(asString(value.treatment) ? { treatment: asString(value.treatment) } : {}),
  };
}

function sectionIntentsFor (brief: JsonRecord) {
  if (!Array.isArray(brief.sectionIntents)) {
    return [];
  }

  return brief.sectionIntents
    .filter(isRecord)
    .map((section, index): HtmlIntentSection | null => {
      const title = asString(section.title);
      const description = asString(section.description);

      if (!title || !description) {
        return null;
      }
      const kind = sectionKind(section.kind) ?? kindFor(`${title} ${description}`);
      const composition = sectionCompositionValue(section.composition);
      const visualWeight = visualWeightValue(section.visualWeight);
      const mediaSlot = mediaSlotValue(section.mediaSlot);

      return {
        id: asString(section.id) || slug(title, `section-${index + 1}`),
        kind,
        title,
        description,
        ...(asString(section.eyebrow) ? { eyebrow: asString(section.eyebrow) } : {}),
        ...(asString(section.action) ? { action: asString(section.action) } : {}),
        ...(asString(section.meta) ? { meta: asString(section.meta) } : {}),
        ...(asString(section.media) ? { media: asString(section.media) } : {}),
        ...(asString(section.role) ? { role: asString(section.role) } : {}),
        ...(composition ? { composition } : {}),
        ...(visualWeight ? { visualWeight } : {}),
        ...(mediaSlot ? { mediaSlot } : {}),
      };
    })
    .filter((section): section is HtmlIntentSection => Boolean(section));
}

function sectionFor (label: string, index: number, brief: JsonRecord): HtmlIntentSection {
  const kind = kindFor(`${label} ${asString(brief.pageRole)} ${asString(brief.pageGoal)}`);
  const meta = metaFor(kind, label, brief);
  const action = asStringArray(brief.primaryActions)[index];

  return {
    id: slug(label, `section-${index + 1}`),
    kind,
    ...(index === 0 ? { eyebrow: asString(brief.pageRole) || 'Core' } : {}),
    title: label,
    description: `${label}：${asString(brief.pageGoal) || '呈现当前页面的关键内容与操作。'}`,
    ...(kind === 'feature' || kind === 'showcase' ? { media: label } : {}),
    ...(action ? { action } : {}),
    ...(meta ? { meta } : {}),
  };
}

function sectionsFor (brief: JsonRecord) {
  const explicit = sectionIntentsFor(brief);

  if (explicit.length) {
    return explicit;
  }

  const labels = asStringArray(brief.keySections);
  const fallback = [
    asString(brief.pageTitle) || '核心内容',
    asStringArray(brief.primaryActions)[0] || '下一步行动',
  ];
  const source = [...labels];

  for (const label of fallback) {
    if (source.length >= 2) {
      break;
    }
    if (!source.includes(label)) {
      source.push(label);
    }
  }
  const sections = source.slice(0, 4).map((label, index) => sectionFor(label, index, brief));
  const kinds = new Set(sections.map(section => section.kind));

  if (sections.length > 1 && kinds.size === 1) {
    sections[0] = {
      ...sections[0],
      kind: 'showcase',
      media: sections[0].media ?? sections[0].title,
    };
  }

  return sections;
}

function visualArchetype (report: unknown, shell: string) {
  const text = reportText(report).toLowerCase();

  if (/apple|iphone/.test(text)) {
    return 'minimal-product-stage';
  }
  if (/starbucks|coffee/.test(text)) {
    return 'editorial-commerce';
  }
  if (/alipay|meituan|支付宝|美团/.test(text)) {
    return 'dense-service-app';
  }
  if (shell === 'dashboard') {
    return 'data-dashboard';
  }

  return 'structured-prototype';
}

function density (shell: string) {
  if (shell.includes('app')) {
    return 'compact' as const;
  }
  if (
    shell.includes('marketing') ||
    shell.includes('editorial') ||
    shell.includes('commerce') ||
    shell.includes('zoo')
  ) {
    return 'editorial' as const;
  }

  return 'comfortable' as const;
}

function buildPage (
  report: unknown,
  brief: JsonRecord,
  index: number,
  pageCount: number,
  device?: 'mobile' | 'desktop',
): HtmlIntentPage {
  const pageTitle = asString(brief.pageTitle) || asString(brief.pageKey) || `页面 ${index + 1}`;
  const pageKey = asString(brief.pageKey) || slug(pageTitle, `page-${index + 1}`);
  const shell = inferShell(report, brief, device);
  const keySections = asStringArray(brief.keySections);
  const primaryActions = asStringArray(brief.primaryActions);
  const requiredStates = asStringArray(brief.requiredStates);
  const navigation = asStringArray(brief.navigation);
  const assetRules = asStringArray(brief.assetRules);
  const sidebar = layoutValue(brief, 'sidebar');
  const layout: HtmlPageLayout = {
    shell,
    header: inferHeader(report, brief),
    footer: inferFooter(report, brief),
    ...(sidebar ? { sidebar } : {}),
  };
  const heroTitle = asString(brief.heroTitle) || pageTitle;
  const heroCopy = asString(brief.heroCopy) || asString(brief.pageGoal) || `${pageTitle} 的核心原型页面。`;
  const sections = sectionsFor(brief);
  const layoutBlueprint = normalizeHtmlLayoutBlueprint({
    brief,
    heroCopy,
    heroTitle,
    layout,
    reportText: reportText(report, brief),
    sections,
  });

  return {
    pageId: asString(brief.pageId) || `page-${String(index + 1).padStart(2, '0')}-${slug(pageKey, 'page')}`,
    pageKey,
    pageIndex: index + 1,
    pageCount,
    pageTitle,
    ...(asString(brief.pageRole) ? { pageRole: asString(brief.pageRole) } : {}),
    ...(asString(brief.pageGoal) ? { pageGoal: asString(brief.pageGoal) } : {}),
    ...(keySections.length ? { keySections } : {}),
    ...(primaryActions.length ? { primaryActions } : {}),
    ...(requiredStates.length ? { requiredStates } : {}),
    ...(navigation.length ? { navigation } : {}),
    ...(assetRules.length ? { assetRules } : {}),
    heroTitle,
    heroCopy,
    layout,
    layoutBlueprint,
    sections: withBlueprintModules(sections, layoutBlueprint),
  };
}

function withBlueprintModules (
  sections: HtmlIntentSection[],
  layoutBlueprint: HtmlLayoutBlueprint,
): HtmlIntentSection[] {
  const { modules } = layoutBlueprint;

  return sections.map((section, index) => {
    const module = modules.find(item => item.id === section.id) ?? modules[index];

    if (!module) {
      return section;
    }

    return {
      ...section,
      role: module.role,
      composition: module.composition,
      visualProfile: layoutBlueprint.visualProfile,
      visualWeight: module.visualWeight,
      ...(module.mediaSlot ? { mediaSlot: module.mediaSlot } : {}),
      ...(module.media && !section.media ? { media: module.media } : {}),
      ...(module.meta && !section.meta ? { meta: module.meta } : {}),
    };
  });
}

function consumedFields (report: unknown) {
  const fields = ['tokens'];

  if (pageBriefs(report).length) {
    fields.push('pageBriefs');
  }
  if (isRecord(report) && asString(report.designMd)) {
    fields.push('designMd');
  }

  return fields;
}

export function createHtmlIntentPlan (
  report: unknown,
  options: HtmlIntentPlanOptions = {},
): HtmlIntentPlan {
  if (!isRecord(report)) {
    throw new Error('design report 必须是 JSON object');
  }
  if (!reportTokens(report)) {
    throw new Error('design report 缺少 tokens，不能生成 HTML intent plan');
  }
  const briefs = pageBriefs(report);

  if (!briefs.length) {
    throw new Error('design report 缺少 pageBriefs，不能生成 HTML intent plan');
  }
  const pages = briefs.map((brief, index) =>
    buildPage(report, brief, index, briefs.length, options.device),
  );
  const archetype = visualArchetype(report, pages[0]?.layout.shell ?? 'marketing');

  return {
    version: 1,
    styleHints: {
      density: density(pages[0]?.layout.shell ?? 'marketing'),
      visualArchetype: archetype,
      referenceProfile: archetype,
    },
    reportUsage: {
      source: 'design-report.json',
      consumedFields: consumedFields(report),
    },
    pages,
  };
}

function resolveDesignRuntimePayload (
  report: unknown,
): DesignRuntimePayload | undefined {
  if (!isRecord(report)) {
    return undefined;
  }

  return buildDesignSystemRuntimePayloadFromReport(report);
}

function buildHtmlStreamLoadingThemeHead (
  payload: DesignRuntimePayload | undefined,
): string {
  if (!payload?.tailwindConfig) {
    return '';
  }

  const tailwindRuntimeShell = [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('');
  const themedShell = patchHtmlTailwindConfig(
    tailwindRuntimeShell,
    payload.tailwindConfig,
  ).html;

  return extractHtmlPart(themedShell, /<head[^>]*>([\s\S]*?)<\/head>/i);
}

export function renderHtmlPrototypeInitialDocument ({
  agentEmpty = false,
  minPatchRevealMs = 1180,
  logicalViewport,
  pageId,
  pageTitle,
  patchEventName = HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  patchMessageSource = HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  report,
  runtimeScriptUrl,
}: RenderHtmlPrototypeInitialDocumentOptions) {
	  const agentEmptyAttribute = agentEmpty ? ' data-agent-empty-html="true"' : '';
	  const initialHeroTitle = agentEmpty ? '' : escapeHtml(pageTitle);
	  const patchRuntimeScript = buildHtmlPrototypePatchRuntimeScript({
    eventName: patchEventName,
    logicalViewport,
    messageSource: patchMessageSource,
    minRevealMs: minPatchRevealMs,
    runtimeScriptUrl,
  });

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pageTitle)}</title>
    <style id="hm-shell-style"></style>
    <style id="hm-base-style">
      html, body { width: 100%; height: 100%; margin: 0; }
      body { font-family: var(--hm-font-body, ui-sans-serif, system-ui, sans-serif); color: var(--hm-on-surface, #172033); background: var(--hm-background, #f6f8fb); }
      button { font: inherit; }
	      .hm-page { min-height: 100%; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
	      .hm-page[data-agent-empty-html="true"] { background: transparent; border: 0; border-radius: 0; box-shadow: none; }
	      .hm-page[data-agent-empty-html="true"] .hm-main { min-height: 100%; padding: 0; gap: 0; }
	      .hm-page[data-agent-empty-html="true"] #header,
	      .hm-page[data-agent-empty-html="true"] #sidebar,
	      .hm-page[data-agent-empty-html="true"] #sections,
	      .hm-page[data-agent-empty-html="true"] #metrics,
	      .hm-page[data-agent-empty-html="true"] #footer { display: none; }
	      .hm-page[data-agent-empty-html="true"] #hero { min-height: 100%; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
	      .hm-page[data-agent-empty-html="true"] #hero-title,
	      .hm-page[data-agent-empty-html="true"] #hero-copy { display: none; }
	      .hm-page[data-agent-complete="true"] .hm-main { filter: saturate(1.02); }
      .hm-main { width: 100%; box-sizing: border-box; padding: 24px; display: grid; gap: 18px; }
      .hm-hero { min-height: 184px; display: grid; align-content: end; gap: 12px; padding: 24px; border-radius: var(--hm-radius-xl, 28px); color: var(--hm-hero-text, var(--hm-on-surface, #172033)); background: radial-gradient(circle at 78% 18%, color-mix(in srgb, var(--hm-primary, #1677ff) 28%, transparent), transparent 34%), linear-gradient(135deg, var(--hm-surface, #fff), color-mix(in srgb, var(--hm-primary, #1677ff) 10%, var(--hm-background, #f6f8fb))); box-shadow: 0 24px 60px color-mix(in srgb, var(--hm-inverse-surface, #172033) 10%, transparent); }
      #hero-title { margin: 0; font-family: var(--hm-font-headline, inherit); font-size: 34px; line-height: 1.06; letter-spacing: 0; }
      #hero-copy { margin: 0; max-width: 620px; font-size: 16px; line-height: 1.6; color: color-mix(in srgb, currentColor 72%, transparent); }
      .hm-sections, .hm-metrics { display: grid; gap: 14px; }
      .hm-header { min-height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 0 22px; border-bottom: 1px solid color-mix(in srgb, var(--hm-outline-variant, #dbe3ef) 80%, transparent); background: color-mix(in srgb, var(--hm-surface, #fff) 86%, transparent); backdrop-filter: blur(18px); }
	      .hm-brand { display: flex; align-items: center; gap: 10px; min-width: 0; font-family: var(--hm-font-label, inherit); font-weight: 800; }
	      .hm-brand-mark { width: 26px; height: 26px; border-radius: var(--hm-radius-md, 9px); background: linear-gradient(135deg, var(--hm-primary, #1677ff), color-mix(in srgb, var(--hm-primary, #1677ff) 42%, var(--hm-inverse-surface, #111827))); box-shadow: 0 10px 24px color-mix(in srgb, var(--hm-primary, #1677ff) 28%, transparent); }
	      .hm-nav { display: flex; align-items: center; gap: 12px; color: color-mix(in srgb, var(--hm-on-surface, #172033) 68%, transparent); font-family: var(--hm-font-label, inherit); font-size: 13px; white-space: nowrap; }
	      .hm-footer { min-height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 22px; color: color-mix(in srgb, var(--hm-on-surface, #172033) 70%, transparent); background: var(--hm-surface-container, var(--hm-surface, #fff)); border-top: 1px solid var(--hm-outline-variant, #dbe3ef); }
	      .hm-footer button, .hm-action { border: 0; border-radius: var(--hm-radius-full, 999px); padding: 11px 16px; color: var(--hm-action-text, var(--hm-on-primary, #fff)); background: var(--hm-primary, #1677ff); font-family: var(--hm-font-label, inherit); font-weight: 800; box-shadow: 0 12px 28px color-mix(in srgb, var(--hm-primary, #1677ff) 26%, transparent); }
	      .hm-search-pill { min-width: 0; flex: 1; max-width: 360px; border-radius: var(--hm-radius-full, 999px); padding: 10px 14px; background: color-mix(in srgb, var(--hm-surface-container, #f6f8fb) 78%, var(--hm-surface, #fff)); color: color-mix(in srgb, var(--hm-on-surface, #172033) 54%, transparent); font-family: var(--hm-font-label, inherit); font-size: 13px; font-weight: 700; }
      .hm-tabbar { min-height: 68px; display: grid; grid-template-columns: repeat(auto-fit, minmax(56px, 1fr)); gap: 6px; align-items: center; padding: 8px 14px 10px; background: color-mix(in srgb, var(--hm-surface, #fff) 94%, transparent); border-top: 1px solid color-mix(in srgb, var(--hm-outline-variant, #dbe3ef) 70%, transparent); }
      .hm-tabbar-item { display: grid; justify-items: center; gap: 5px; color: color-mix(in srgb, var(--hm-on-surface, #172033) 64%, transparent); font-size: 11px; font-weight: 800; }
	      .hm-tabbar-dot { width: 22px; height: 22px; border-radius: var(--hm-radius-md, 9px); background: color-mix(in srgb, var(--hm-primary, #1677ff) 18%, var(--hm-background, #f6f8fb)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hm-primary, #1677ff) 26%, transparent); }
      .hm-tabbar-item:first-child { color: var(--hm-on-surface, #172033); }
      .hm-tabbar-item:first-child .hm-tabbar-dot { background: var(--hm-primary, #1677ff); }
	      .hm-section { position: relative; display: grid; gap: 16px; overflow: hidden; border: 1px solid color-mix(in srgb, var(--hm-outline-variant, #dbe3ef) 82%, transparent); border-radius: var(--hm-radius-xl, 26px); padding: 20px; background: color-mix(in srgb, var(--hm-background, #f6f8fb) 84%, var(--hm-surface, #fff)); box-shadow: 0 18px 44px color-mix(in srgb, var(--hm-inverse-surface, #172033) 8%, transparent); }
      .hm-section-copy { display: grid; gap: 8px; align-content: center; }
      .hm-eyebrow { margin: 0; color: var(--hm-primary, #1677ff); font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0; }
      .hm-section h2 { margin: 0; font-size: 22px; line-height: 1.18; letter-spacing: 0; }
      .hm-section p { margin: 0; line-height: 1.58; color: color-mix(in srgb, var(--hm-on-surface, #172033) 70%, transparent); }
      .hm-visual { min-height: 112px; border-radius: 22px; background: linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 18%, var(--hm-background, #f6f8fb)), color-mix(in srgb, var(--hm-primary, #1677ff) 8%, var(--hm-background, #f6f8fb))); border: 1px solid color-mix(in srgb, var(--hm-primary, #1677ff) 22%, transparent); display: grid; place-items: center; color: color-mix(in srgb, var(--hm-on-surface, #172033) 62%, transparent); font-size: 13px; font-weight: 800; text-align: center; padding: 12px; }
      .hm-feature, .hm-showcase { grid-template-columns: minmax(0, 1.1fr) minmax(120px, .9fr); align-items: stretch; }
      .hm-showcase { min-height: 220px; }
      .hm-card-grid .hm-card-list, .hm-stats .hm-card-list, .hm-steps .hm-card-list { display: grid; gap: 10px; }
      .hm-card-list { grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); }
	      .hm-card { border-radius: var(--hm-radius-lg, 18px); padding: 14px; background: color-mix(in srgb, var(--hm-background, #f6f8fb) 82%, var(--hm-surface, #fff)); border: 1px solid color-mix(in srgb, var(--hm-outline-variant, #dbe3ef) 70%, transparent); font-weight: 800; }
      .hm-card strong { display: block; }
      .hm-card span { color: color-mix(in srgb, var(--hm-on-surface, #172033) 62%, transparent); font-size: 12px; line-height: 1.45; }
      .hm-product-grid .hm-card-list, .hm-comparison .hm-card-list, .hm-schedule .hm-card-list, .hm-feed .hm-card-list, .hm-order-status .hm-card-list { display: grid; gap: 10px; }
      .hm-product-card { display: grid; gap: 8px; min-height: 108px; }
      .hm-product-visual { height: 58px; border-radius: 16px; background: radial-gradient(circle at 68% 28%, color-mix(in srgb, var(--hm-primary, #1677ff) 34%, var(--hm-background, #f6f8fb)), transparent 32%), linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 16%, var(--hm-background, #f6f8fb)), color-mix(in srgb, var(--hm-background, #f6f8fb) 82%, var(--hm-surface, #fff))); border: 1px solid color-mix(in srgb, var(--hm-primary, #1677ff) 18%, transparent); }
      .hm-product-card strong, .hm-comparison-card strong, .hm-feed-card strong { font-size: 15px; }
      .hm-product-price, .hm-comparison-value, .hm-schedule-time { color: var(--hm-primary, #1677ff); font-weight: 900; }
      .hm-comparison-card { display: grid; gap: 6px; }
      .hm-schedule-row, .hm-feed-card { display: grid; gap: 4px; }
      .hm-form-preview { display: grid; gap: 10px; }
	      .hm-field { min-height: 42px; display: flex; align-items: center; padding: 0 14px; border-radius: var(--hm-radius-md, 14px); color: color-mix(in srgb, var(--hm-on-surface, #172033) 56%, transparent); background: color-mix(in srgb, var(--hm-background, #f6f8fb) 84%, var(--hm-surface, #fff)); border: 1px solid color-mix(in srgb, var(--hm-outline-variant, #dbe3ef) 72%, transparent); font-weight: 700; }
      .hm-order-status .hm-step { align-items: center; }
	      .hm-order-status .hm-step-index { color: var(--hm-on-primary, #fff); background: color-mix(in srgb, var(--hm-primary, #1677ff) 88%, var(--hm-inverse-surface, #111827)); }
      .hm-status-line { position: absolute; left: 32px; top: 74px; bottom: 28px; width: 2px; background: color-mix(in srgb, var(--hm-primary, #1677ff) 25%, transparent); }
      .hm-stat { display: grid; gap: 4px; }
      .hm-stat strong { font-size: 22px; line-height: 1; }
      .hm-step { display: flex; gap: 10px; align-items: flex-start; }
	      .hm-step-index { flex: none; width: 26px; height: 26px; border-radius: var(--hm-radius-full, 999px); display: grid; place-items: center; color: var(--hm-on-primary, #fff); background: var(--hm-primary, #1677ff); font-weight: 900; }
		      .hm-cta { color: var(--hm-action-text, var(--hm-on-primary, #fff)); background: linear-gradient(135deg, var(--hm-primary, #1677ff), color-mix(in srgb, var(--hm-primary, #1677ff) 52%, var(--hm-inverse-surface, #111827))); }
		      .hm-cta p, .hm-cta .hm-eyebrow { color: color-mix(in srgb, var(--hm-on-primary, #fff) 78%, transparent); }
      ${renderHtmlPreviewPatchEffectCss()}
      ${renderHtmlBlueprintBaseCss()}
      @media (max-width: 640px) { .hm-main { padding: 18px; } .hm-feature, .hm-showcase { grid-template-columns: 1fr; } .hm-nav { display: none; } #hero-title { font-size: 30px; } }
    </style>
    <style id="hm-page-style"></style>
    ${patchRuntimeScript}
  </head>
  <body>
    <div id="hm-page" class="hm-page" data-page-id="${escapeHtml(pageId)}"${agentEmptyAttribute}>
      <header id="header" data-region="header"></header>
      <aside id="sidebar" data-region="sidebar"></aside>
      <main class="hm-main">
	        <section id="hero" class="hm-hero">
	          <h1 id="hero-title">${initialHeroTitle}</h1>
          <p id="hero-copy"></p>
        </section>
        <section id="sections" class="hm-sections"></section>
        <section id="metrics" class="hm-metrics"></section>
      </main>
      <footer id="footer" data-region="footer"></footer>
    </div>
  </body>
</html>
`;
}

export function createHtmlStreamPreviewDocument (
  canonicalHtml: string,
  options: CreateHtmlStreamPreviewDocumentOptions,
): string {
  const runtimeDocument = renderHtmlPrototypeInitialDocument({
    agentEmpty: true,
    minPatchRevealMs: options.minPatchRevealMs,
    logicalViewport: options.logicalViewport,
    pageId: options.pageId,
    pageTitle: options.pageTitle,
    patchEventName: options.patchEventName,
    patchMessageSource: options.patchMessageSource,
    report: options.report ?? {},
    runtimeScriptUrl: options.runtimeScriptUrl,
  });
  const designRuntimePayload = resolveDesignRuntimePayload(
    options.report,
  );
  const patchBaseStyle = extractHtmlElement(
    runtimeDocument,
    /<style id="hm-base-style">[\s\S]*?<\/style>/i,
  );
  const patchRuntimeScript = buildHtmlPrototypePatchRuntimeScript({
    eventName: options.patchEventName ?? HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
    logicalViewport: options.logicalViewport,
    messageSource: options.patchMessageSource ?? HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
    minRevealMs: options.minPatchRevealMs ?? 640,
    runtimeScriptUrl: options.runtimeScriptUrl,
  });

  return prepareHtmlForCanvas(canonicalHtml, {
    designRuntimePayload,
    logicalViewport: options.logicalViewport,
    previewHeadHtml: [
      patchBaseStyle,
      patchRuntimeScript,
    ],
  });
}

export function createHtmlStreamLoadingPreviewDocument ({
  logicalViewport,
  minPatchRevealMs = 640,
  pageId = 'html-preview',
  pageTitle = 'HTML 原型',
  patchEventName = HTML_PROTOTYPE_PATCH_RUNTIME_EVENT,
  patchMessageSource = HTML_PROTOTYPE_PATCH_MESSAGE_SOURCE,
  report,
  runtimeScriptUrl,
}: CreateHtmlStreamLoadingPreviewDocumentOptions): string {
  const designRuntimePayload = resolveDesignRuntimePayload(
    report,
  );
  const themeHead = buildHtmlStreamLoadingThemeHead(designRuntimePayload);
  const loadingShell = createHtmlStreamLoadingShellDocument({
    lang: 'zh-CN',
    dir: 'ltr',
    logicalViewport,
    minPatchRevealMs,
    pageId,
    pageTitle,
    patchEventName,
    patchMessageSource,
    runtimeScriptUrl,
  });

  return themeHead
    ? loadingShell.replace('</head>', `${themeHead}</head>`)
    : loadingShell;
}

function extractHtmlPart (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[1] ?? fallback;
}

function extractHtmlElement (html: string, pattern: RegExp, fallback = ''): string {
  return html.match(pattern)?.[0] ?? fallback;
}

function targetId (target: string) {
  if (!target.startsWith('#') || target.length < 2) {
    throw new Error(`target 只支持 #id 选择器: ${target}`);
  }

  return target.slice(1);
}

function replaceById (html: string, id: string, content: string) {
  const pattern = new RegExp(`(<([a-zA-Z][\\w:-]*)[^>]+id=["']${escapeRegExp(id)}["'][^>]*>)([\\s\\S]*?)(</\\2>)`);

  if (!pattern.test(html)) {
    throw new Error(`target not found: #${id}`);
  }

  return html.replace(pattern, `$1${content}$4`);
}

function appendById (html: string, id: string, content: string) {
  const pattern = new RegExp(`(<([a-zA-Z][\\w:-]*)[^>]+id=["']${escapeRegExp(id)}["'][^>]*>)([\\s\\S]*?)(</\\2>)`);

  if (!pattern.test(html)) {
    throw new Error(`target not found: #${id}`);
  }

  return html.replace(pattern, `$1$3${content}$4`);
}

export function mutateHtmlPrototype (
  html: string,
  args: MutateHtmlPrototypeOptions,
) {
  const id = targetId(args.target);
  const content = args.text !== undefined ? escapeHtml(args.text) : args.html ?? '';

  return args.placement === 'replace'
    ? replaceById(html, id, content)
    : appendById(html, id, content);
}

function sectionMeta (kind: HtmlSectionKind, meta: string | undefined) {
  if (kind === 'stats') {
    const stats = splitMeta(meta, ['24h response', '98% ready', '3 key flows']);

    return `<div class="hm-card-list">${stats.map(item => {
      const [value, label] = splitMetaPair(item, 'Metric');

      return `<div class="hm-card hm-stat"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></div>`;
    }).join('')}</div>`;
  }
  if (kind === 'steps') {
    const steps = splitMeta(meta, ['Discover', 'Compare', 'Act']);

    return `<div class="hm-card-list">${steps.map((item, index) => `<div class="hm-card hm-step"><span class="hm-step-index">${index + 1}</span><span>${escapeHtml(item)}</span></div>`).join('')}</div>`;
  }
  if (kind === 'card-grid') {
    const cards = splitMeta(meta, ['Highlights', 'Recommendations', 'Next action']);

    return `<div class="hm-card-list">${cards.map(item => {
      const [title, detail] = splitMetaPair(item, '');

      return `<div class="hm-card"><strong>${escapeHtml(title)}</strong>${detail ? `<span>${escapeHtml(detail)}</span>` : ''}</div>`;
    }).join('')}</div>`;
  }
  if (kind === 'product-grid') {
    const products = splitMeta(meta, ['Hero product:¥999', 'Bundle:¥1299', 'Accessory:¥199']);

    return `<div class="hm-card-list">${products.map(item => {
      const [name, price] = splitMetaPair(item, 'View detail');

      return `<div class="hm-card hm-product-card"><span class="hm-product-visual"></span><strong>${escapeHtml(name)}</strong><span class="hm-product-price">${escapeHtml(price)}</span><span>Ready for comparison</span></div>`;
    }).join('')}</div>`;
  }
  if (kind === 'comparison') {
    const rows = splitMeta(meta, ['Plan A:Fast setup', 'Plan B:Flexible control', 'Plan C:Premium support']);

    return `<div class="hm-card-list">${rows.map(item => {
      const [label, value] = splitMetaPair(item, 'Selected');

      return `<div class="hm-card hm-comparison-card"><strong>${escapeHtml(label)}</strong><span class="hm-comparison-value">${escapeHtml(value)}</span></div>`;
    }).join('')}</div>`;
  }
  if (kind === 'schedule') {
    const rows = splitMeta(meta, ['09:00:Opening', '14:30:Main event', '18:00:Wrap up']);

    return `<div class="hm-card-list">${rows.map(item => {
      const [time, label] = splitMetaPair(item, 'Event');

      return `<div class="hm-card hm-schedule-row"><span class="hm-schedule-time">${escapeHtml(time)}</span><strong>${escapeHtml(label)}</strong></div>`;
    }).join('')}</div>`;
  }
  if (kind === 'feed') {
    const rows = splitMeta(meta, ['Update:New activity', 'Alert:Needs attention', 'Tip:Recommended next step']);

    return `<div class="hm-card-list">${rows.map(item => {
      const [label, value] = splitMetaPair(item, 'Updated just now');

      return `<div class="hm-card hm-feed-card"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(value)}</span></div>`;
    }).join('')}</div>`;
  }
  if (kind === 'form') {
    const fields = splitMeta(meta, ['Name', 'Phone', 'Preferred time']);

    return `<div class="hm-form-preview">${fields.map(item => `<div class="hm-field">${escapeHtml(item)}</div>`).join('')}</div>`;
  }
  if (kind === 'order-status') {
    const steps = splitMeta(meta, ['Submitted', 'Preparing', 'On the way', 'Delivered']);

    return `<div class="hm-card-list"><span class="hm-status-line"></span>${steps.map((item, index) => `<div class="hm-card hm-step"><span class="hm-step-index">${index + 1}</span><span>${escapeHtml(item)}</span></div>`).join('')}</div>`;
  }

  return '';
}

export function renderHtmlPrototypeSection (section: RenderHtmlPrototypeSectionOptions) {
  if (section.composition) {
    return renderHtmlBlueprintModule({
      id: section.id,
      role: section.role ?? section.kind ?? 'content',
      composition: section.composition,
      visualProfile: section.visualProfile,
      visualWeight: section.visualWeight ?? 'medium',
      title: section.title,
      description: section.description,
      ...(section.action ? { action: section.action } : {}),
      ...(section.media ? { media: section.media } : {}),
      ...(section.mediaSlot ? { mediaSlot: section.mediaSlot } : {}),
      ...(section.meta ? { meta: section.meta } : {}),
    });
  }

  const kind = section.kind ?? 'feature';
  const safeId = escapeHtml(section.id);
  const safeKind = slugClass(kind);
  const eyebrow = section.eyebrow ? `<p class="hm-eyebrow">${escapeHtml(section.eyebrow)}</p>` : '';
  const action = section.action ? `<button class="hm-action" type="button">${escapeHtml(section.action)}</button>` : '';
  const visual = kind === 'feature' || kind === 'showcase'
    ? `<div class="hm-visual">${escapeHtml(section.media ?? section.title)}</div>`
    : '';
  const meta = sectionMeta(kind, section.meta);

  return `<article id="${safeId}" class="hm-section hm-${safeKind}"><div class="hm-section-copy">${eyebrow}<h2>${escapeHtml(section.title)}</h2><p>${escapeHtml(section.description)}</p>${action}</div>${visual}${meta}</article>`;
}

export function renderHtmlPrototypeRegion (
  role: HtmlPrototypeReusableRegionRole,
  variant: string,
) {
  const safeRole = escapeHtml(role);
  const safeVariant = escapeHtml(variant);
  const classVariant = slugClass(variant);
  const label = escapeHtml(variantLabel(variant));

  if (role === 'header') {
    const items = navItems(variant);

    if (variant.includes('alipay')) {
      return `<nav class="hm-header hm-app-header hm-header-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"><div class="hm-brand"><span class="hm-brand-mark"></span><span>${label}</span></div><div class="hm-search-pill">搜索服务 / 付款 / 城市生活</div></nav>`;
    }
    if (variant.includes('meituan')) {
      return `<nav class="hm-header hm-app-header hm-header-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"><div class="hm-brand"><span class="hm-brand-mark"></span><span>${label}</span></div><div class="hm-search-pill">搜索美食、酒店、电影</div></nav>`;
    }

    return `<nav class="hm-header hm-header-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"><div class="hm-brand"><span class="hm-brand-mark"></span><span>${label}</span></div><div class="hm-nav">${items.map(item => `<span>${escapeHtml(item)}</span>`).join('')}</div></nav>`;
  }
  if (role === 'footer') {
    if (variant.includes('tabbar')) {
      const items = variantLabel(variant).split('·').map(item => item.trim()).filter(Boolean);

      return `<div class="hm-tabbar hm-tabbar-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}">${items.map(item => `<span class="hm-tabbar-item"><span class="hm-tabbar-dot"></span><span>${escapeHtml(item)}</span></span>`).join('')}</div>`;
    }

    return `<div class="hm-footer hm-footer-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"><span>${label}</span><button type="button">${escapeHtml(actionLabel(variant))}</button></div>`;
  }
  if (role === 'sidebar') {
    return `<aside class="hm-sidebar hm-sidebar-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"><div class="hm-card-list">${navItems(variant).map(item => `<div class="hm-card">${escapeHtml(item)}</div>`).join('')}</div></aside>`;
  }

  return `<section class="hm-region hm-region-${classVariant}" data-region-role="${safeRole}" data-region-variant="${safeVariant}"></section>`;
}

export function renderHtmlPrototypeFinalDocument ({
  logicalViewport,
  page,
  report,
}: RenderHtmlPrototypeFinalDocumentOptions): string {
  const replacements = [
    ['#hm-shell-style', renderHtmlPrototypeShellCss(page.layout.shell)],
    ['#header', renderHtmlPrototypeRegion('header', page.layout.header)],
    ...(page.layout.sidebar
      ? [['#sidebar', renderHtmlPrototypeRegion('sidebar', page.layout.sidebar)]]
      : []),
    ['#footer', renderHtmlPrototypeRegion('footer', page.layout.footer)],
    ['#hero', renderHtmlBlueprintHero(page)],
  ] as const;
  let html = renderHtmlPrototypeInitialDocument({
    logicalViewport,
    pageId: page.pageId,
    pageTitle: page.pageTitle,
    report,
  });

  replacements.forEach(([target, content]) => {
    html = mutateHtmlPrototype(html, {
      html: content,
      placement: 'replace',
      target,
    });
  });
  page.sections.forEach(section => {
    html = mutateHtmlPrototype(html, {
      html: renderHtmlPrototypeSection(section),
      placement: 'append',
      target: '#sections',
    });
  });

  return html;
}

export function renderHtmlPrototypeShellCss (variant: string) {
  const safeVariant = escapeHtml(variant);

  if (variant.includes('apple')) {
    return `.hm-page { --hm-shell: "${safeVariant}"; background: color-mix(in srgb, var(--hm-background, #f5f5f7) 94%, var(--hm-surface, #fff)); } .hm-main { max-width: 1180px; width: 100%; margin: 0 auto; padding: 28px 18px 44px; gap: 18px; } .hm-header { min-height: 44px; justify-content: center; background: color-mix(in srgb, var(--hm-surface, #fbfbfd) 78%, transparent); border-bottom-color: color-mix(in srgb, var(--hm-outline-variant, #000) 46%, transparent); } .hm-brand { color: var(--hm-on-surface, #1d1d1f); font-weight: 700; } .hm-brand-mark { width: 18px; height: 18px; border-radius: var(--hm-radius-full, 999px); background: var(--hm-on-surface, #1d1d1f); box-shadow: none; } .hm-nav { gap: 28px; font-size: 12px; color: color-mix(in srgb, var(--hm-on-surface, #1d1d1f) 72%, transparent); } .hm-hero { min-height: 380px; align-content: start; justify-items: center; text-align: center; padding: 58px 28px 34px; border-radius: 0; box-shadow: none; background: linear-gradient(180deg, var(--hm-surface, #fff) 0%, var(--hm-background, #f5f5f7) 100%); } #hero-title { font-size: 56px; font-weight: 800; } #hero-copy { font-size: 21px; color: var(--hm-on-surface, #1d1d1f); } .hm-showcase { min-height: 360px; grid-template-columns: 1fr; text-align: center; justify-items: center; background: var(--hm-inverse-surface, #000); color: var(--hm-inverse-on-surface, #fff); border: 0; border-radius: 0; } .hm-showcase p, .hm-showcase .hm-eyebrow { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 76%, transparent); } .hm-showcase .hm-visual { width: min(100%, 520px); min-height: 168px; border: 0; border-radius: var(--hm-radius-xl, 34px); background: radial-gradient(circle at 50% 8%, color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 44%, transparent), transparent 34%), linear-gradient(135deg, color-mix(in srgb, var(--hm-inverse-surface, #050505) 72%, var(--hm-primary, #0071e3)), var(--hm-inverse-surface, #050505)); color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 72%, transparent); } .hm-section:not(.hm-showcase) { border: 0; box-shadow: none; background: color-mix(in srgb, var(--hm-background, #f5f5f7) 88%, var(--hm-surface, #fff)); } .hm-footer { max-width: 1180px; width: calc(100% - 36px); margin: 0 auto 24px; border: 0; border-radius: 0; background: var(--hm-surface, #fff); }`;
  }
  if (variant.includes('starbucks') || variant.includes('coffee')) {
    return `.hm-page { --hm-shell: "${safeVariant}"; background: color-mix(in srgb, var(--hm-background, #f2f0eb) 84%, var(--hm-primary-container, #d4e9e2)); } .hm-main { max-width: 1120px; width: 100%; margin: 0 auto; padding: 28px 20px 48px; gap: 24px; } .hm-header { min-height: 74px; background: var(--hm-surface, #fff); border-bottom: 1px solid color-mix(in srgb, var(--hm-primary, #006241) 18%, transparent); box-shadow: 0 4px 18px color-mix(in srgb, var(--hm-primary, #006241) 8%, transparent); } .hm-brand { color: var(--hm-on-surface, #1e3932); font-size: 18px; } .hm-brand-mark { width: 42px; height: 42px; border-radius: var(--hm-radius-full, 999px); background: radial-gradient(circle, var(--hm-surface, #fff) 0 28%, var(--hm-primary, #006241) 30%); box-shadow: inset 0 0 0 3px var(--hm-primary, #006241); } .hm-nav { gap: 26px; color: var(--hm-on-surface, #1e3932); font-weight: 900; text-transform: uppercase; } .hm-hero { min-height: 360px; align-content: center; border-radius: 0; color: var(--hm-on-primary, #fff); background: linear-gradient(120deg, var(--hm-primary, #006241) 0 50%, var(--hm-primary-container, #d4e9e2) 50%); box-shadow: none; } #hero-title { font-size: 50px; } #hero-copy { font-size: 19px; color: color-mix(in srgb, var(--hm-on-primary, #fff) 88%, transparent); } .hm-section { border-radius: 0; box-shadow: none; border: 0; } .hm-showcase, .hm-feature { background: var(--hm-primary-container, #d4e9e2); grid-template-columns: minmax(0, .95fr) minmax(220px, 1fr); } .hm-visual { border-radius: var(--hm-radius-full, 999px); min-height: 210px; background: radial-gradient(circle at 52% 42%, var(--hm-surface, #fff) 0 16%, var(--hm-tertiary, #cba258) 17% 25%, var(--hm-primary, #006241) 26% 42%, transparent 43%), var(--hm-background, #f2f0eb); color: var(--hm-on-primary-container, #1e3932); } .hm-card { border-radius: 0; background: color-mix(in srgb, var(--hm-background, #f2f0eb) 84%, var(--hm-surface, #fff)); border-color: color-mix(in srgb, var(--hm-primary, #006241) 18%, transparent); }`;
  }
  if (variant.includes('commerce')) {
    return `.hm-page { --hm-shell: "${safeVariant}"; background: color-mix(in srgb, var(--hm-background, #f8fafc) 92%, var(--hm-surface-container, #eef4fb)); } .hm-main { max-width: 1180px; width: 100%; margin: 0 auto; padding: 22px; } .hm-header { background: color-mix(in srgb, var(--hm-surface, #fff) 88%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--hm-outline, #748091) 18%, transparent); box-shadow: 0 14px 38px color-mix(in srgb, var(--hm-primary, #1677ff) 8%, transparent); } .hm-brand-mark { background: linear-gradient(135deg, var(--hm-primary, #1677ff), var(--hm-secondary, #18a58b)); } .hm-hero { min-height: 300px; color: var(--hm-on-surface, #172033); background: radial-gradient(circle at 76% 18%, color-mix(in srgb, var(--hm-primary, #1677ff) 16%, transparent), transparent 30%), linear-gradient(135deg, color-mix(in srgb, var(--hm-primary-container, #e2eaff) 44%, var(--hm-surface, #fff)), color-mix(in srgb, var(--hm-surface-container, #eef4fb) 84%, var(--hm-surface, #fff))); border: 1px solid color-mix(in srgb, var(--hm-outline, #748091) 16%, transparent); } .hm-showcase, .hm-feature { background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface-container, #eef4fb) 82%, var(--hm-surface, #fff)), color-mix(in srgb, var(--hm-primary-container, #e2eaff) 54%, var(--hm-secondary-container, #dcfff5))); } .hm-blueprint-module.hm-composition-promo-band { background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface-container, #eef4fb) 84%, var(--hm-surface, #fff)), color-mix(in srgb, var(--hm-tertiary, #ffb02e) 12%, var(--hm-background, #f8fafc))); } .hm-product-grid .hm-card-list { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); } .hm-product-card { min-height: 154px; } .hm-product-price { color: var(--hm-primary, #1677ff); font-size: 18px; } .hm-cta { background: linear-gradient(135deg, var(--hm-primary, #1677ff), color-mix(in srgb, var(--hm-secondary, #18a58b) 64%, var(--hm-primary, #1677ff))); } .hm-card, .hm-blueprint-card { background: color-mix(in srgb, var(--hm-surface, #fff) 78%, var(--hm-background, #f8fafc)); border-color: color-mix(in srgb, var(--hm-outline, #748091) 16%, transparent); }`;
  }
  if (variant.includes('zoo')) {
    return `.hm-page { --hm-shell: "${safeVariant}"; background: radial-gradient(circle at 8% 8%, color-mix(in srgb, var(--hm-secondary, #2f6f4e) 13%, transparent), transparent 28%), color-mix(in srgb, var(--hm-background, #f4f1e8) 88%, var(--hm-secondary-container, #dad4b5)); } .hm-main { max-width: 1120px; width: 100%; margin: 0 auto; padding: 24px 20px 48px; } .hm-header { background: color-mix(in srgb, var(--hm-background, #f4f1e8) 92%, transparent); border-bottom-color: color-mix(in srgb, var(--hm-secondary, #2f6f4e) 20%, transparent); } .hm-brand-mark { border-radius: 58% 42% 60% 40%; background: linear-gradient(135deg, var(--hm-secondary, #2f6f4e), var(--hm-tertiary, #8aa05a)); } .hm-hero { min-height: 330px; color: var(--hm-on-background, #173b2f); background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface, #fff) 78%, transparent), color-mix(in srgb, var(--hm-secondary-container, #dad4b5) 86%, transparent)), radial-gradient(circle at 78% 18%, color-mix(in srgb, var(--hm-secondary, #2f6f4e) 18%, transparent), transparent 28%); border: 1px solid color-mix(in srgb, var(--hm-secondary, #2f6f4e) 16%, transparent); box-shadow: 0 24px 54px color-mix(in srgb, var(--hm-on-background, #173b2f) 12%, transparent); } .hm-showcase .hm-visual, .hm-feature .hm-visual { background: linear-gradient(135deg, color-mix(in srgb, var(--hm-secondary, #2f6f4e) 22%, transparent), color-mix(in srgb, var(--hm-tertiary, #8aa05a) 18%, transparent)), repeating-linear-gradient(45deg, color-mix(in srgb, var(--hm-secondary, #2f6f4e) 12%, transparent) 0 8px, transparent 8px 18px); color: var(--hm-on-background, #173b2f); } .hm-card { background: color-mix(in srgb, var(--hm-background, #f4f1e8) 86%, var(--hm-surface, #fff)); border-color: color-mix(in srgb, var(--hm-secondary, #2f6f4e) 18%, transparent); }`;
  }
  if (variant.includes('fifa') || variant.includes('tournament')) {
    return `.hm-page { --hm-shell: "${safeVariant}"; color: var(--hm-inverse-on-surface, #fff); background: linear-gradient(135deg, var(--hm-inverse-surface, #081a34), color-mix(in srgb, var(--hm-primary, #123d7a) 72%, var(--hm-inverse-surface, #081a34)) 58%, var(--hm-secondary, #0ea5e9)); } .hm-main { max-width: 1180px; width: 100%; margin: 0 auto; padding: 26px 22px 44px; } .hm-header { background: color-mix(in srgb, var(--hm-inverse-surface, #081a34) 82%, transparent); color: var(--hm-inverse-on-surface, #fff); border-bottom-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 16%, transparent); } .hm-nav { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 78%, transparent); } .hm-brand-mark { background: conic-gradient(from 120deg, var(--hm-primary, #2f80ed), var(--hm-secondary, #16a34a), var(--hm-tertiary, #facc15), var(--hm-error, #ef4444), var(--hm-primary, #2f80ed)); } .hm-hero { min-height: 300px; color: var(--hm-inverse-on-surface, #fff); background: radial-gradient(circle at 78% 22%, color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 20%, transparent), transparent 24%), linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #2f80ed) 92%, transparent), color-mix(in srgb, var(--hm-inverse-surface, #041228) 90%, transparent)); border: 1px solid color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 16%, transparent); } #hero-copy { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 82%, transparent); } .hm-section { background: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 10%, transparent); border-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 16%, transparent); box-shadow: 0 22px 60px color-mix(in srgb, var(--hm-inverse-surface, #000) 18%, transparent); } .hm-section p, .hm-card span { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 72%, transparent); } .hm-card { background: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 12%, transparent); border-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 14%, transparent); color: var(--hm-inverse-on-surface, #fff); } .hm-schedule-time, .hm-comparison-value, .hm-product-price { color: var(--hm-inverse-primary, #bfdbfe); } .hm-footer { background: color-mix(in srgb, var(--hm-inverse-surface, #081a34) 84%, transparent); color: var(--hm-inverse-on-surface, #fff); border-top-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 16%, transparent); }`;
  }
  if (variant.includes('alipay')) {
    return `body { display: grid; place-items: start center; background: var(--hm-primary-container, #dcecff); } .hm-page { --hm-shell: "${safeVariant}"; width: min(100%, 430px); min-height: 100%; background: var(--hm-background, #f5f8ff); box-shadow: 0 30px 80px color-mix(in srgb, var(--hm-primary, #1677ff) 18%, transparent); } .hm-main { padding: 14px 14px 88px; gap: 12px; } .hm-header { min-height: 70px; color: var(--hm-on-primary, #fff); background: linear-gradient(135deg, var(--hm-primary, #1677ff), var(--hm-secondary, #55a7ff)); border: 0; } .hm-search-pill { background: color-mix(in srgb, var(--hm-on-primary, #fff) 22%, transparent); color: color-mix(in srgb, var(--hm-on-primary, #fff) 90%, transparent); } .hm-brand-mark { background: var(--hm-on-primary, #fff); box-shadow: none; } .hm-hero { min-height: 146px; border-radius: var(--hm-radius-xl, 22px); color: var(--hm-on-primary, #fff); background: linear-gradient(135deg, var(--hm-primary, #1677ff), var(--hm-secondary, #36c5f0)); box-shadow: 0 18px 38px color-mix(in srgb, var(--hm-primary, #1677ff) 20%, transparent); } #hero-title { font-size: 30px; } #hero-copy { color: color-mix(in srgb, var(--hm-on-primary, #fff) 82%, transparent); } .hm-section { border-radius: var(--hm-radius-lg, 18px); box-shadow: 0 10px 26px color-mix(in srgb, var(--hm-primary, #1677ff) 8%, transparent); } .hm-card-list { grid-template-columns: repeat(4, minmax(0, 1fr)); } .hm-card { min-height: 58px; text-align: center; border-radius: var(--hm-radius-lg, 16px); padding: 12px 8px; } .hm-tabbar { position: sticky; bottom: 0; }`;
  }
  if (variant.includes('meituan')) {
    return `body { display: grid; place-items: start center; background: var(--hm-tertiary-container, #fff1a8); } .hm-page { --hm-shell: "${safeVariant}"; width: min(100%, 430px); min-height: 100%; background: color-mix(in srgb, var(--hm-tertiary-container, #fff8db) 48%, var(--hm-background, #fff8db)); box-shadow: 0 30px 80px color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 16%, transparent); } .hm-main { padding: 12px 12px 88px; gap: 12px; } .hm-header { min-height: 70px; color: var(--hm-on-tertiary-container, #422006); background: linear-gradient(180deg, var(--hm-tertiary, #ffd100), var(--hm-tertiary-container, #ffe564)); border: 0; } .hm-brand-mark { background: var(--hm-on-tertiary-container, #422006); box-shadow: none; } .hm-search-pill { background: var(--hm-surface, #fff); color: color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 62%, transparent); } .hm-hero { min-height: 150px; border-radius: var(--hm-radius-xl, 20px); color: var(--hm-on-tertiary-container, #422006); background: radial-gradient(circle at 78% 10%, color-mix(in srgb, var(--hm-surface, #fff) 66%, transparent), transparent 30%), linear-gradient(135deg, var(--hm-tertiary, #ffd100), var(--hm-tertiary-container, #fff1a8)); box-shadow: 0 18px 40px color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 12%, transparent); } #hero-title { font-size: 30px; } .hm-section { border-radius: var(--hm-radius-lg, 18px); border-color: color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 8%, transparent); box-shadow: 0 10px 26px color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 8%, transparent); } .hm-card { background: color-mix(in srgb, var(--hm-background, #fff8db) 84%, var(--hm-surface, #fff)); border-color: color-mix(in srgb, var(--hm-on-tertiary-container, #422006) 8%, transparent); } .hm-action, .hm-footer button { color: var(--hm-on-tertiary-container, #422006); } .hm-tabbar { position: sticky; bottom: 0; }`;
  }
  if (variant === 'dashboard') {
    return '.hm-page { --hm-shell: "dashboard"; grid-template-columns: minmax(0, 1fr); } .hm-main { max-width: 1180px; width: 100%; margin: 0 auto; }';
  }
  if (variant === 'marketing') {
    return '.hm-page { --hm-shell: "marketing"; background: linear-gradient(180deg, var(--hm-background, #f6f8fb), var(--hm-surface, #fff)); } .hm-main { max-width: 1040px; width: 100%; margin: 0 auto; }';
  }
  if (variant === 'app') {
    return 'body { display: grid; place-items: start center; background: color-mix(in srgb, var(--hm-background, #f6f8fb) 72%, var(--hm-inverse-surface, #111827)); } .hm-page { --hm-shell: "app"; width: min(100%, 430px); min-height: 100%; background: var(--hm-background, #f6f8fb); box-shadow: 0 30px 80px color-mix(in srgb, var(--hm-inverse-surface, #111827) 18%, transparent); } .hm-main { width: 100%; margin: 0 auto; }';
  }

  return `.hm-page { --hm-shell: "${safeVariant}"; }`;
}

function navItems (variant: string) {
  if (variant.includes('coffee')) {
    return ['Menu', 'Rewards', 'Stores'];
  }
  if (variant.includes('product') || variant.includes('apple')) {
    return ['Store', 'Products', 'Support'];
  }
  if (variant.includes('commerce')) {
    return ['Deals', 'Categories', 'Cart'];
  }
  if (variant.includes('zoo')) {
    return ['Visit', 'Animals', 'Education'];
  }
  if (variant.includes('fifa') || variant.includes('tournament')) {
    return ['Matches', 'Teams', 'Venues'];
  }
  if (variant.includes('alipay')) {
    return ['Pay', 'Services', 'Life'];
  }
  if (variant.includes('meituan')) {
    return ['Food', 'Hotels', 'Orders'];
  }

  return ['Overview', 'Explore', 'Support'];
}

function actionLabel (variant: string) {
  if (variant.includes('pay-action')) {
    return '完成支付';
  }
  if (variant.includes('buy')) {
    return 'Buy now';
  }
  if (variant.includes('ticket')) {
    return 'Get tickets';
  }
  if (variant.includes('member')) {
    return 'View rewards';
  }
  if (variant.includes('checkout')) {
    return 'Checkout';
  }
  if (variant.includes('order')) {
    return 'Track order';
  }
  if (variant.includes('pay')) {
    return 'Continue';
  }
  if (variant.includes('support')) {
    return 'Get help';
  }

  return 'Continue';
}

function variantLabel (variant: string) {
  const labels: Record<string, string> = {
    'alipay-app-header': '支付宝',
    'alipay-tabbar': '首页 · 理财 · 消息 · 我的',
    'pay-action-footer': '付款保护已开启',
    'global-product-nav': 'Apple',
    'product-footer': 'Apple Store',
    'buy-footer': '购买 iPhone',
    'support-footer': 'Apple Support',
    'global-coffee-nav': 'Starbucks',
    'coffeehouse-footer': '查找附近门店',
    'member-action-footer': 'Starbucks Rewards',
    'commerce-header': '精选商城',
    'commerce-footer': '安心购物保障',
    'checkout-footer': '订单确认',
    'zoo-visit-nav': '南京红山动物园',
    'zoo-public-footer': '开放时间与票务',
    'education-footer': '自然课堂预约',
    'tournament-nav': 'FIFA World Cup 2026',
    'fifa-footer': '赛事中心',
    'ticket-footer': '票务与旅行',
    'meituan-app-header': '美团',
    'meituan-tabbar': '首页 · 外卖 · 订单 · 我的',
    'order-action-footer': '订单服务',
  };

  return labels[variant] ?? humanize(variant);
}

function countMatches (html: string, pattern: RegExp) {
  return Array.from(html.matchAll(pattern)).length;
}

function classAttributeTokens (value: string) {
  return value.split(/\s+/g).map(token => token.trim()).filter(Boolean);
}

function classAttributes (html: string) {
  return Array.from(html.matchAll(/\bclass=["']([^"']*)["']/g)).map(match => classAttributeTokens(match[1] ?? ''));
}

function hasNonEmptySlot (html: string, id: string) {
  const pattern = new RegExp(`<([a-zA-Z][\\w:-]*)[^>]+id=["']${id}["'][^>]*>([\\s\\S]*?)</\\1>`);
  const match = html.match(pattern);

  if (!match) {
    return false;
  }

  return (match[2] ?? '').replace(/<[^>]+>/g, '').trim().length > 0;
}

function buildCheck (id: string, passed: boolean, message: string) {
  return { id, passed, message };
}

export function checkHtmlPrototypeQuality (html: string): HtmlPrototypeQualityReport {
  const classes = classAttributes(html);
  const sectionClassGroups = classes.filter(tokens => tokens.includes('hm-section'));
  const sectionKinds = new Set(sectionClassGroups.flatMap(tokens =>
    tokens
      .filter(token => token.startsWith('hm-'))
      .filter(token => token !== 'hm-section')
      .map(token => token.replace(/^hm-/, '')),
  ));
  const metrics = {
    actionCount: classes.filter(tokens => tokens.includes('hm-action')).length + countMatches(html, /<button\b/g),
    sectionCount: sectionClassGroups.length,
    sectionKindCount: sectionKinds.size,
  };
  const checks = [
    buildCheck('doctype', html.includes('<!doctype html>'), 'HTML 必须包含 doctype'),
    buildCheck('base-style', html.includes('id="hm-base-style"'), 'HTML 必须保留 CLI 基础样式'),
    buildCheck('page-style', html.includes('id="hm-page-style"'), 'HTML 必须保留页面样式 patch slot'),
    buildCheck('shell', html.includes('--hm-shell'), 'HTML 必须通过 layout 写入 shell'),
    buildCheck('header', hasNonEmptySlot(html, 'header'), 'HTML 必须有非空 header'),
    buildCheck('footer', hasNonEmptySlot(html, 'footer'), 'HTML 必须有非空 footer'),
    buildCheck('hero-title', hasNonEmptySlot(html, 'hero-title'), 'HTML 必须有非空 hero title'),
    buildCheck('hero-copy', hasNonEmptySlot(html, 'hero-copy'), 'HTML 必须有非空 hero copy'),
    buildCheck('sections', metrics.sectionCount >= 2, 'HTML 至少需要 2 个结构化 section'),
    buildCheck('section-variety', metrics.sectionKindCount >= 2, 'HTML 至少需要 2 种 section 类型'),
    buildCheck('action', metrics.actionCount >= 1, 'HTML 至少需要 1 个行动入口'),
    buildCheck('append-integrity', !/<article\b[^>]*>(?:(?!<\/article>)[\s\S])*<article\b/.test(html), 'section append 不能产生嵌套 article'),
  ];

  return {
    checks,
    metrics,
    passed: checks.every(check => check.passed),
  };
}

export function assertHtmlPrototypeQuality (html: string) {
  const report = checkHtmlPrototypeQuality(html);

  if (!report.passed) {
    const failed = report.checks
      .filter(check => !check.passed)
      .map(check => `${check.id}: ${check.message}`)
      .join('; ');

    throw new Error(`HTML quality check failed: ${failed}`);
  }

  return report;
}

export function inspectHtmlPrototypeProgress (html: string): HtmlPrototypeInspectReport {
  const quality = checkHtmlPrototypeQuality(html);
  const failed = new Set(quality.checks.filter(check => !check.passed).map(check => check.id));
  const suggestions: string[] = [];

  if (failed.has('shell') || failed.has('header') || failed.has('footer')) {
    suggestions.push('调用 layout，至少写入 --shell、--header、--footer。');
  }
  if (failed.has('hero-copy')) {
    suggestions.push('调用 hero 写入首屏标题、主说明和商业构图。');
  }
  if (failed.has('sections')) {
    suggestions.push('继续调用 section，补足至少 2 个结构化 section。');
  }
  if (failed.has('section-variety')) {
    suggestions.push('新增一个不同 --kind 的 section，避免页面模块过于单一。');
  }
  if (failed.has('action')) {
    suggestions.push('给 showcase/cta/form 等 section 增加 --action，或补一个 cta section。');
  }
  if (failed.has('append-integrity')) {
    suggestions.push('检查 fragment/section 目标，避免把 article 插入到已有 article 内。');
  }
  if (failed.has('runtime') || failed.has('tokens') || failed.has('base-style') || failed.has('page-style')) {
    suggestions.push('重新从 init 开始生成，不要手写或覆盖 CLI runtime/style slot。');
  }

  return {
    previewPolicy: quality.passed ? 'optional-visual-preview' : 'skip',
    quality,
    readyForComplete: quality.passed,
    suggestions,
  };
}
