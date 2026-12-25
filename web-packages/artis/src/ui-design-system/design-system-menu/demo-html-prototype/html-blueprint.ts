type JsonRecord = Record<string, unknown>

export const HTML_BLUEPRINT_COMPOSITIONS = [
  'centered-product-stage',
  'editorial-split',
  'full-bleed-campaign',
  'two-column-tiles',
  'promo-band',
  'product-rail',
  'service-launcher-grid',
  'dense-sitemap-footer',
] as const;

export type HtmlBlueprintComposition = typeof HTML_BLUEPRINT_COMPOSITIONS[number]

export const HTML_BLUEPRINT_VISUAL_PROFILES = [
  'minimal-product',
  'editorial-luxury',
  'service-commerce',
  'immersive-campaign',
  'organic-editorial',
  'financial-command',
  'event-spectacle',
  'marketplace-campaign',
] as const;

export type HtmlBlueprintVisualProfile = typeof HTML_BLUEPRINT_VISUAL_PROFILES[number]

export type HtmlBlueprintVisualWeight = 'low' | 'medium' | 'high' | 'dominant'

export type HtmlBlueprintMediaSlot = {
  role: string;
  aspectRatio?: 'square' | 'wide' | 'portrait' | 'panoramic';
  treatment?: string;
}

export type HtmlBlueprintCanvas = {
  contentWidth: 'narrow' | 'standard' | 'wide' | 'full';
  density: 'compact' | 'comfortable' | 'editorial';
  verticalRhythm: 'tight' | 'balanced' | 'spacious';
}

export type HtmlBlueprintNavigation = {
  actions?: string[];
  complexity: string;
  items?: string[];
}

export type HtmlBlueprintAboveTheFold = {
  composition: HtmlBlueprintComposition;
  mediaSlot: HtmlBlueprintMediaSlot;
  visualWeight: HtmlBlueprintVisualWeight;
}

export type HtmlBlueprintModule = {
  action?: string;
  composition: HtmlBlueprintComposition;
  description?: string;
  id: string;
  media?: string;
  mediaSlot?: HtmlBlueprintMediaSlot;
  meta?: string;
  role: string;
  title?: string;
  visualWeight: HtmlBlueprintVisualWeight;
}

export type RenderHtmlBlueprintModuleOptions = Partial<HtmlBlueprintModule> & {
  description?: string;
  id: string;
  kind?: string;
  title?: string;
  visualProfile?: HtmlBlueprintVisualProfile;
}

export type HtmlBlueprintFooter = {
  density: 'compact' | 'sitemap' | 'action';
  groups?: string[];
}

export type HtmlLayoutBlueprint = {
  aboveTheFold: HtmlBlueprintAboveTheFold;
  canvas: HtmlBlueprintCanvas;
  footer: HtmlBlueprintFooter;
  modules: HtmlBlueprintModule[];
  navigation: HtmlBlueprintNavigation;
  qualityBar: 'prototype' | 'commercial-site';
  visualProfile: HtmlBlueprintVisualProfile;
}

export type HtmlBlueprintSourceSection = {
  action?: string;
  composition?: HtmlBlueprintComposition;
  description: string;
  id: string;
  kind?: string;
  media?: string;
  mediaSlot?: HtmlBlueprintMediaSlot;
  meta?: string;
  role?: string;
  title: string;
  visualWeight?: HtmlBlueprintVisualWeight;
}

export type NormalizeHtmlLayoutBlueprintOptions = {
  brief: JsonRecord;
  heroCopy: string;
  heroTitle: string;
  layout: {
    footer: string;
    header: string;
    shell: string;
    sidebar?: string;
  };
  reportText: string;
  sections: HtmlBlueprintSourceSection[];
}

export type HtmlBlueprintQualityReport = {
  checks: {
    id: string;
    message: string;
    passed: boolean;
  }[];
  metrics: {
    compositionCount: number;
    dominantVisualCount: number;
    mediaSlotCount: number;
  };
  passed: boolean;
}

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

function slugClass (value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';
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

function compositionValue (value: unknown, fallback: HtmlBlueprintComposition): HtmlBlueprintComposition {
  const raw = asString(value);

  return (HTML_BLUEPRINT_COMPOSITIONS as readonly string[]).includes(raw)
    ? raw as HtmlBlueprintComposition
    : fallback;
}

function visualWeightValue (value: unknown, fallback: HtmlBlueprintVisualWeight): HtmlBlueprintVisualWeight {
  const raw = asString(value);

  return raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'dominant'
    ? raw
    : fallback;
}

function visualProfileValue (value: unknown, fallback: HtmlBlueprintVisualProfile): HtmlBlueprintVisualProfile {
  const raw = asString(value);

  return (HTML_BLUEPRINT_VISUAL_PROFILES as readonly string[]).includes(raw)
    ? raw as HtmlBlueprintVisualProfile
    : fallback;
}

function mediaSlotValue (value: unknown, fallback: HtmlBlueprintMediaSlot): HtmlBlueprintMediaSlot {
  if (!isRecord(value)) {
    return fallback;
  }

  return {
    role: asString(value.role) || fallback.role,
    ...(asString(value.aspectRatio) ? { aspectRatio: asString(value.aspectRatio) as HtmlBlueprintMediaSlot['aspectRatio'] } : {}),
    ...(asString(value.treatment) ? { treatment: asString(value.treatment) } : {}),
  };
}

function inferVisualProfile (text: string, shell: string): HtmlBlueprintVisualProfile {
  const lower = text.toLowerCase();

  if (/finance|fintech|bank|pay|wallet|ledger|risk|支付|金融|账单|资产/.test(lower)) {
    return 'financial-command';
  }
  if (/market|commerce|deal|retail|shop|cart|外卖|电商|购物|促销/.test(lower)) {
    return 'marketplace-campaign';
  }
  if (/stadium|sports|fifa|tournament|match|world cup|赛事|体育|世界杯/.test(lower)) {
    return 'event-spectacle';
  }
  if (/coffee|roastery|garden|habitat|zoo|nature|museum|咖啡|动物园|自然|场馆/.test(lower)) {
    return 'organic-editorial';
  }
  if (/luxury|premium|editorial|magazine|coffee|starbucks|精品|高端|奢华/.test(lower)) {
    return 'editorial-luxury';
  }
  if (/campaign|launch|hero|iphone|phone|product|apple|发布|产品/.test(lower)) {
    return 'minimal-product';
  }
  if (/app|service|支付|外卖|订单|服务/.test(lower) || shell.includes('app')) {
    return 'service-commerce';
  }

  return 'immersive-campaign';
}

function sectionComposition (section: HtmlBlueprintSourceSection, index: number): HtmlBlueprintComposition {
  if (section.composition) {
    return section.composition;
  }
  if (section.kind === 'showcase') {
    return index === 0 ? 'full-bleed-campaign' : 'promo-band';
  }
  if (section.kind === 'feature') {
    return 'editorial-split';
  }
  if (section.kind === 'product-grid') {
    return 'product-rail';
  }
  if (section.kind === 'card-grid' || section.kind === 'comparison') {
    return 'two-column-tiles';
  }
  if (section.kind === 'cta') {
    return 'promo-band';
  }

  return 'service-launcher-grid';
}

function inferAboveTheFoldComposition (text: string, shell: string): HtmlBlueprintComposition {
  const lower = text.toLowerCase();

  if (/app|支付|外卖|服务|order/.test(lower) || shell.includes('app')) {
    return 'service-launcher-grid';
  }
  if (/coffee|咖啡|food|餐饮|zoo|动物园|venue|场馆/.test(lower)) {
    return 'editorial-split';
  }

  return 'centered-product-stage';
}

function fallbackModule (section: HtmlBlueprintSourceSection, index: number): HtmlBlueprintModule {
  const composition = sectionComposition(section, index);
  const hasMedia = Boolean(section.mediaSlot) || composition === 'full-bleed-campaign' || composition === 'editorial-split' || Boolean(section.media);

  return {
    id: section.id,
    role: section.role ?? section.kind ?? 'content',
    composition,
    visualWeight: section.visualWeight ?? (index === 0 ? 'dominant' : composition === 'two-column-tiles' || composition === 'product-rail' ? 'high' : 'medium'),
    title: section.title,
    description: section.description,
    ...(section.action ? { action: section.action } : {}),
    ...(section.media ? { media: section.media } : {}),
    ...(section.meta ? { meta: section.meta } : {}),
    ...(section.mediaSlot
      ? { mediaSlot: section.mediaSlot }
      : hasMedia
        ? {
          mediaSlot: {
            role: section.kind === 'product-grid' ? 'product-card' : 'campaign-visual',
            aspectRatio: composition === 'editorial-split' ? 'square' : 'wide',
            treatment: composition,
          },
        }
        : {}),
  };
}

function moduleValue (value: unknown, fallback: HtmlBlueprintModule): HtmlBlueprintModule {
  if (!isRecord(value)) {
    return fallback;
  }
  const composition = compositionValue(value.composition, fallback.composition);

  return {
    id: asString(value.id) || fallback.id,
    role: asString(value.role) || fallback.role,
    composition,
    visualWeight: visualWeightValue(value.visualWeight, fallback.visualWeight),
    title: asString(value.title) || fallback.title,
    description: asString(value.description) || fallback.description,
    ...(asString(value.action) || fallback.action ? { action: asString(value.action) || fallback.action } : {}),
    ...(asString(value.media) || fallback.media ? { media: asString(value.media) || fallback.media } : {}),
    ...(asString(value.meta) || fallback.meta ? { meta: asString(value.meta) || fallback.meta } : {}),
    ...(isRecord(value.mediaSlot) || fallback.mediaSlot
      ? { mediaSlot: mediaSlotValue(value.mediaSlot, fallback.mediaSlot ?? { role: 'module-visual', aspectRatio: 'wide', treatment: composition }) }
      : {}),
  };
}

export function normalizeHtmlLayoutBlueprint ({
  brief,
  heroCopy,
  heroTitle,
  layout,
  reportText,
  sections,
}: NormalizeHtmlLayoutBlueprintOptions): HtmlLayoutBlueprint {
  const explicit = isRecord(brief.layoutBlueprint) ? brief.layoutBlueprint : {};
  const text = `${reportText} ${heroTitle} ${heroCopy}`.toLowerCase();
  const fallbackComposition = inferAboveTheFoldComposition(text, layout.shell);
  const fallbackVisualProfile = inferVisualProfile(text, layout.shell);
  const explicitAboveFold = isRecord(explicit.aboveTheFold) ? explicit.aboveTheFold : {};
  const explicitCanvas = isRecord(explicit.canvas) ? explicit.canvas : {};
  const explicitNavigation = isRecord(explicit.navigation) ? explicit.navigation : {};
  const explicitFooter = isRecord(explicit.footer) ? explicit.footer : {};
  const fallbackModules = sections.map((section, index) => fallbackModule(section, index));
  const explicitModules = Array.isArray(explicit.modules) ? explicit.modules : [];
  const modules = fallbackModules.map((module, index) => moduleValue(explicitModules[index], module));

  return {
    qualityBar: asString(explicit.qualityBar) === 'prototype' ? 'prototype' : 'commercial-site',
    visualProfile: visualProfileValue(explicit.visualProfile, fallbackVisualProfile),
    canvas: {
      density: asString(explicitCanvas.density) === 'compact' || asString(explicitCanvas.density) === 'comfortable'
        ? asString(explicitCanvas.density) as HtmlBlueprintCanvas['density']
        : 'editorial',
      contentWidth: asString(explicitCanvas.contentWidth) === 'narrow' || asString(explicitCanvas.contentWidth) === 'standard' || asString(explicitCanvas.contentWidth) === 'full'
        ? asString(explicitCanvas.contentWidth) as HtmlBlueprintCanvas['contentWidth']
        : 'wide',
      verticalRhythm: asString(explicitCanvas.verticalRhythm) === 'tight' || asString(explicitCanvas.verticalRhythm) === 'balanced'
        ? asString(explicitCanvas.verticalRhythm) as HtmlBlueprintCanvas['verticalRhythm']
        : 'spacious',
    },
    navigation: {
      complexity: asString(explicitNavigation.complexity) || layout.header,
      items: asStringArray(explicitNavigation.items),
      actions: asStringArray(explicitNavigation.actions),
    },
    aboveTheFold: {
      composition: compositionValue(explicitAboveFold.composition, fallbackComposition),
      visualWeight: visualWeightValue(explicitAboveFold.visualWeight, 'dominant'),
      mediaSlot: mediaSlotValue(explicitAboveFold.mediaSlot, {
        role: 'hero-visual',
        aspectRatio: fallbackComposition === 'centered-product-stage' ? 'wide' : 'square',
        treatment: fallbackComposition,
      }),
    },
    modules,
    footer: {
      density: asString(explicitFooter.density) === 'compact' || asString(explicitFooter.density) === 'action'
        ? asString(explicitFooter.density) as HtmlBlueprintFooter['density']
        : 'sitemap',
      groups: asStringArray(explicitFooter.groups),
    },
  };
}

function mediaSlotAttrs (mediaSlot: HtmlBlueprintMediaSlot | undefined) {
  if (!mediaSlot) {
    return '';
  }

  return [
    `data-media-role="${escapeHtml(mediaSlot.role)}"`,
    mediaSlot.aspectRatio ? `data-media-aspect="${escapeHtml(mediaSlot.aspectRatio)}"` : '',
    mediaSlot.treatment ? `data-media-treatment="${escapeHtml(mediaSlot.treatment)}"` : '',
  ].filter(Boolean).join(' ');
}

function actionButtons (actions: string[]) {
  if (!actions.length) {
    return '';
  }

  return `<div class="hm-blueprint-actions">${actions.map((action, index) => `<button class="${index === 0 ? 'hm-action' : 'hm-secondary-action'}" type="button">${escapeHtml(action)}</button>`).join('')}</div>`;
}

function commercialMedia (
  label: string,
  mediaSlot: HtmlBlueprintMediaSlot | undefined,
) {
  return `<div class="hm-commercial-media" ${mediaSlotAttrs(mediaSlot)}><div class="hm-media-art"><span class="hm-media-orbit"></span><span class="hm-media-plate"></span><span class="hm-media-device"></span><b>${escapeHtml(label)}</b></div></div>`;
}

export function renderHtmlBlueprintHero (page: {
  heroCopy: string;
  heroTitle: string;
  layoutBlueprint?: HtmlLayoutBlueprint;
  primaryActions?: string[];
}) {
  const blueprint = page.layoutBlueprint;
  const aboveTheFold = blueprint?.aboveTheFold ?? {
    composition: 'centered-product-stage' as const,
    mediaSlot: { role: 'hero-visual', aspectRatio: 'wide' as const, treatment: 'centered-product-stage' },
    visualWeight: 'dominant' as const,
  };
  const compositionClass = `hm-composition-${slugClass(aboveTheFold.composition)}`;
  const visualProfile = blueprint?.visualProfile ?? 'immersive-campaign';
  const profileClass = `hm-profile-${slugClass(visualProfile)}`;
  const visualWeightClass = `hm-visual-weight-${aboveTheFold.visualWeight}`;
  const actions = page.primaryActions ?? [];

  return `<div class="hm-commercial-hero ${profileClass} ${compositionClass} ${visualWeightClass}" data-blueprint-composition="${escapeHtml(aboveTheFold.composition)}" data-visual-profile="${escapeHtml(visualProfile)}"><div class="hm-commercial-hero-copy"><p class="hm-eyebrow">${escapeHtml(visualProfile)}</p><h1 id="hero-title">${escapeHtml(page.heroTitle)}</h1><p id="hero-copy">${escapeHtml(page.heroCopy)}</p>${actionButtons(actions)}</div>${commercialMedia(aboveTheFold.mediaSlot.role, aboveTheFold.mediaSlot)}</div>`;
}

function moduleCards (module: HtmlBlueprintModule) {
  const items = splitMeta(module.meta, [
    `${module.title ?? 'Primary'}:Featured`,
    'Secondary:Supporting choice',
    'Tertiary:Additional path',
  ]);

  return `<div class="hm-blueprint-card-list">${items.map(item => {
    const [title, detail] = splitMetaPair(item, 'Explore');

    return `<div class="hm-blueprint-card"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></div>`;
  }).join('')}</div>`;
}

function moduleVisual (module: HtmlBlueprintModule) {
  const mediaSlot = module.mediaSlot ?? {
    role: module.role || 'module-visual',
    aspectRatio: module.composition === 'editorial-split' ? 'square' as const : 'wide' as const,
    treatment: module.composition,
  };

  return commercialMedia(module.media ?? mediaSlot.role, mediaSlot);
}

export function renderHtmlBlueprintModule (input: RenderHtmlBlueprintModuleOptions) {
  const module: HtmlBlueprintModule = {
    id: input.id,
    role: input.role ?? input.kind ?? 'content',
    composition: input.composition ?? sectionComposition({
      id: input.id,
      kind: input.kind,
      title: input.title ?? input.id,
      description: input.description ?? '',
    }, 0),
    visualWeight: input.visualWeight ?? 'medium',
    ...(input.title ? { title: input.title } : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.action ? { action: input.action } : {}),
    ...(input.media ? { media: input.media } : {}),
    ...(input.mediaSlot ? { mediaSlot: input.mediaSlot } : {}),
    ...(input.meta ? { meta: input.meta } : {}),
  };
  const compositionClass = `hm-composition-${slugClass(module.composition)}`;
  const profileClass = input.visualProfile ? `hm-profile-${slugClass(input.visualProfile)}` : '';
  const visualWeightClass = `hm-visual-weight-${module.visualWeight}`;
  const copy = `<div class="hm-blueprint-copy"><p class="hm-eyebrow">${escapeHtml(module.role)}</p>${module.title ? `<h2>${escapeHtml(module.title)}</h2>` : ''}${module.description ? `<p>${escapeHtml(module.description)}</p>` : ''}${module.action ? actionButtons([module.action]) : ''}</div>`;
  const visual = module.mediaSlot || module.media || module.visualWeight === 'dominant' || module.visualWeight === 'high'
    ? moduleVisual(module)
    : '';
  const cards = module.composition === 'two-column-tiles' || module.composition === 'product-rail' || module.composition === 'service-launcher-grid'
    ? moduleCards(module)
    : '';

  return `<article id="${escapeHtml(module.id)}" class="hm-section hm-blueprint-module ${profileClass} ${compositionClass} ${visualWeightClass}" data-blueprint-role="${escapeHtml(module.role)}" data-blueprint-composition="${escapeHtml(module.composition)}">${copy}${visual}${cards}</article>`;
}

export function renderHtmlBlueprintBaseCss () {
  return `
      .hm-hero:has(.hm-commercial-hero) { min-height: 0; padding: 0; color: inherit; background: transparent; border-radius: 0; box-shadow: none; display: block; }
      .hm-commercial-hero { position: relative; isolation: isolate; width: 100%; min-height: 520px; display: grid; grid-template-columns: minmax(0, .86fr) minmax(280px, 1.14fr); gap: 34px; align-items: center; justify-items: stretch; overflow: hidden; padding: 58px; border-radius: 38px; text-align: left; color: var(--hm-on-surface, #161616); background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface, #fff) 96%, var(--hm-primary, #1677ff) 4%), color-mix(in srgb, var(--hm-background, #f6f8fb) 88%, #fff)); box-shadow: 0 34px 80px rgba(15, 23, 42, .14); }
      .hm-commercial-hero::before { position: absolute; inset: 0; z-index: -2; content: ""; background: linear-gradient(115deg, color-mix(in srgb, var(--hm-primary, #1677ff) 12%, transparent), transparent 42%), linear-gradient(0deg, rgba(255,255,255,.34), transparent); }
      .hm-commercial-hero::after { position: absolute; right: 48px; bottom: 40px; z-index: -1; width: min(42%, 420px); height: 1px; content: ""; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--hm-primary, #1677ff) 42%, transparent), transparent); box-shadow: 0 -36px 90px color-mix(in srgb, var(--hm-primary, #1677ff) 16%, transparent); }
      .hm-commercial-hero h1 { margin: 0; max-width: 760px; font-size: 68px; font-weight: 820; line-height: .94; letter-spacing: 0; }
      .hm-commercial-hero p { margin: 0; max-width: 640px; font-size: 21px; line-height: 1.48; color: color-mix(in srgb, currentColor 70%, transparent); }
      .hm-commercial-hero-copy, .hm-blueprint-copy { display: grid; gap: 14px; justify-items: inherit; }
      .hm-commercial-hero-copy .hm-eyebrow { color: color-mix(in srgb, var(--hm-primary, #1677ff) 80%, currentColor); }
      .hm-commercial-media { position: relative; min-height: 240px; width: min(100%, 780px); display: grid; place-items: center; overflow: hidden; border-radius: 34px; color: color-mix(in srgb, var(--hm-on-surface, #172033) 56%, transparent); background: linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 11%, var(--hm-background, #f6f8fb)), color-mix(in srgb, var(--hm-background, #f6f8fb) 88%, var(--hm-surface, #fff))); border: 1px solid color-mix(in srgb, var(--hm-outline, #748091) 18%, transparent); box-shadow: inset 0 1px 0 rgba(255,255,255,.72), 0 24px 60px rgba(15, 23, 42, .10); font-size: 12px; font-weight: 900; text-transform: uppercase; }
      .hm-commercial-media::before { position: absolute; inset: 22px; content: ""; border: 1px solid color-mix(in srgb, currentColor 9%, transparent); border-radius: 28px; pointer-events: none; }
      .hm-media-art { position: relative; width: min(78%, 560px); min-height: 220px; display: grid; place-items: center; }
      .hm-media-art b { position: absolute; left: 50%; bottom: 14px; max-width: 86%; overflow: hidden; padding: 8px 12px; color: color-mix(in srgb, currentColor 72%, transparent); background: color-mix(in srgb, var(--hm-surface, #fff) 72%, transparent); border: 1px solid color-mix(in srgb, currentColor 10%, transparent); border-radius: 999px; transform: translateX(-50%); text-overflow: ellipsis; white-space: nowrap; }
      .hm-media-plate { position: absolute; left: 8%; right: 8%; bottom: 34px; height: 32px; border-radius: 999px; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--hm-inverse-surface, #0f172a) 14%, transparent), transparent); filter: blur(2px); }
      .hm-media-device { position: relative; width: min(58%, 250px); min-width: 150px; height: 210px; border-radius: 34px; background: linear-gradient(135deg, color-mix(in srgb, var(--hm-surface, #fff) 92%, transparent), color-mix(in srgb, var(--hm-surface, #fff) 34%, transparent)), linear-gradient(145deg, color-mix(in srgb, var(--hm-primary, #1677ff) 20%, var(--hm-inverse-surface, #101114)), var(--hm-inverse-surface, #050607) 68%); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hm-surface, #fff) 48%, transparent), inset 10px 0 28px color-mix(in srgb, var(--hm-surface, #fff) 10%, transparent), 0 24px 70px color-mix(in srgb, var(--hm-inverse-surface, #0f172a) 22%, transparent); transform: rotate(-4deg); }
      .hm-media-device::before { position: absolute; top: 12px; left: 50%; width: 48px; height: 7px; content: ""; border-radius: 999px; background: color-mix(in srgb, var(--hm-surface, #fff) 42%, transparent); transform: translateX(-50%); }
      .hm-media-device::after { position: absolute; inset: 24px 18px 18px; content: ""; border-radius: 24px; background: linear-gradient(180deg, color-mix(in srgb, var(--hm-surface, #fff) 16%, transparent), transparent 58%), linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 72%, var(--hm-surface, #fff)), color-mix(in srgb, var(--hm-secondary, #12a88a) 58%, var(--hm-inverse-surface, #111827))); opacity: .72; }
      .hm-media-orbit { position: absolute; width: min(100%, 420px); height: 168px; border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 50%; transform: rotate(-10deg); }
      .hm-commercial-media[data-media-aspect="square"] { aspect-ratio: 1; width: min(100%, 430px); }
      .hm-commercial-media[data-media-aspect="wide"] { aspect-ratio: 16 / 9; }
      .hm-commercial-media[data-media-aspect="panoramic"] { aspect-ratio: 21 / 9; }
      .hm-commercial-media[data-media-aspect="portrait"] { aspect-ratio: 3 / 4; width: min(100%, 360px); }
      .hm-commercial-media[data-media-treatment*="glass"], .hm-commercial-media[data-media-treatment*="liquid"] { background: linear-gradient(135deg, rgba(255,255,255,.72), rgba(255,255,255,.22)), linear-gradient(120deg, color-mix(in srgb, var(--hm-primary, #1677ff) 14%, #fff), color-mix(in srgb, var(--hm-tertiary, #ca8a04) 18%, #f9fafb)); backdrop-filter: blur(16px); }
      .hm-commercial-media[data-media-treatment*="dark"], .hm-commercial-media[data-media-treatment*="night"] { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 72%, transparent); background: linear-gradient(135deg, var(--hm-inverse-surface, #151516), color-mix(in srgb, var(--hm-inverse-surface, #030304) 76%, var(--hm-primary, #1677ff)) 72%); border-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 12%, transparent); }
      .hm-commercial-media[data-media-treatment*="gold"], .hm-commercial-media[data-media-treatment*="luxury"] { color: var(--hm-on-tertiary-container, #2b2114); background: linear-gradient(135deg, var(--hm-tertiary-container, #f8f3e8), color-mix(in srgb, var(--hm-tertiary, #c59b48) 72%, var(--hm-surface, #fff)) 52%, var(--hm-inverse-surface, #1f1b18)); }
      .hm-commercial-media[data-media-treatment*="green"], .hm-commercial-media[data-media-treatment*="coffee"] { color: var(--hm-on-primary-container, #063f2d); background: linear-gradient(135deg, var(--hm-primary, #006241), var(--hm-primary-container, #d4e9e2)); }
      .hm-commercial-media[data-media-treatment*="orange"], .hm-commercial-media[data-media-treatment*="deal"] { color: var(--hm-on-tertiary-container, #7c2d12); background: linear-gradient(135deg, var(--hm-tertiary, #f97316), var(--hm-tertiary-container, #fff7ed)); }
      .hm-commercial-media[data-media-treatment*="yellow"], .hm-commercial-media[data-media-treatment*="delivery"] { color: var(--hm-on-tertiary-container, #422006); background: linear-gradient(135deg, var(--hm-tertiary, #ffd100), var(--hm-tertiary-container, #fff8db)); }
      .hm-commercial-media[data-media-treatment*="blue"], .hm-commercial-media[data-media-treatment*="secure"] { color: var(--hm-on-primary-container, #123c7c); background: linear-gradient(135deg, var(--hm-primary, #1677ff), var(--hm-primary-container, #dcecff)); }
      .hm-commercial-media[data-media-treatment*="forest"], .hm-commercial-media[data-media-treatment*="habitat"] { color: var(--hm-on-secondary-container, #173b2f); background: linear-gradient(135deg, var(--hm-secondary, #2f6f4e), var(--hm-secondary-container, #dad4b5)); }
      .hm-commercial-media[data-media-treatment*="espresso"], .hm-commercial-media[data-media-treatment*="roastery"] { color: var(--hm-on-tertiary-container, #fef3c7); background: linear-gradient(135deg, var(--hm-inverse-surface, #1e3932), color-mix(in srgb, var(--hm-primary, #78350f) 62%, var(--hm-inverse-surface, #1e3932)) 56%, var(--hm-tertiary, #fbbf24)); }
      .hm-commercial-media[data-media-treatment*="finance"], .hm-commercial-media[data-media-treatment*="ledger"] { color: var(--hm-inverse-on-surface, #dbeafe); background: linear-gradient(135deg, var(--hm-inverse-surface, #08111f), color-mix(in srgb, var(--hm-primary, #0f2f63) 60%, var(--hm-inverse-surface, #08111f)) 58%, var(--hm-tertiary, #f59e0b)); }
      .hm-commercial-media[data-media-treatment*="stadium"], .hm-commercial-media[data-media-treatment*="sport"] { color: var(--hm-inverse-on-surface, #eff6ff); background: linear-gradient(135deg, var(--hm-inverse-surface, #081a34), var(--hm-primary, #0ea5e9) 48%, var(--hm-secondary, #22c55e)); }
      .hm-commercial-media[data-media-treatment*="retail"], .hm-commercial-media[data-media-treatment*="market"] { color: var(--hm-on-tertiary-container, #431407); background: linear-gradient(135deg, var(--hm-tertiary-container, #ffedd5), color-mix(in srgb, var(--hm-tertiary, #fb923c) 76%, var(--hm-surface, #fff)) 52%, var(--hm-error, #dc2626)); }
      .hm-profile-minimal-product.hm-commercial-hero { min-height: 620px; grid-template-columns: 1fr; justify-items: center; text-align: center; color: var(--hm-on-surface, #1d1d1f); background: linear-gradient(180deg, var(--hm-surface, #fbfbfd) 0%, var(--hm-background, #f5f5f7) 100%); box-shadow: none; border-radius: 0; }
      .hm-profile-minimal-product.hm-commercial-hero .hm-commercial-media { width: min(100%, 900px); min-height: 320px; border: 0; box-shadow: none; background: linear-gradient(180deg, color-mix(in srgb, var(--hm-background, #f5f5f7) 86%, var(--hm-surface, #fff)), var(--hm-background, #f5f5f7)); }
      .hm-profile-minimal-product .hm-media-device { width: min(44%, 310px); height: 246px; border-radius: 42px; transform: rotate(0deg); }
      .hm-profile-editorial-luxury.hm-commercial-hero, .hm-blueprint-module.hm-profile-editorial-luxury { color: var(--hm-on-surface, #0c0a09); background: linear-gradient(120deg, var(--hm-surface, #fafaf9) 0 54%, var(--hm-inverse-surface, #1c1917) 54%); }
      .hm-profile-editorial-luxury.hm-commercial-hero #hero-copy, .hm-profile-editorial-luxury.hm-commercial-hero .hm-eyebrow { color: var(--hm-on-surface-variant, #44403c); }
      .hm-profile-editorial-luxury.hm-commercial-hero .hm-commercial-media { color: var(--hm-inverse-on-surface, #fefce8); border-color: color-mix(in srgb, var(--hm-tertiary, #ca8a04) 28%, transparent); background: linear-gradient(135deg, var(--hm-inverse-surface, #1c1917), var(--hm-tertiary, #ca8a04)); }
      .hm-profile-service-commerce.hm-commercial-hero { min-height: 430px; color: var(--hm-on-surface, #172033); background: linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 15%, var(--hm-surface, #fff)), var(--hm-surface, #fff)); }
      .hm-profile-service-commerce.hm-commercial-hero h1 { font-size: 52px; }
      .hm-profile-immersive-campaign.hm-commercial-hero { color: var(--hm-inverse-on-surface, #fff); background: linear-gradient(135deg, var(--hm-inverse-surface, #101114), color-mix(in srgb, var(--hm-primary, #1677ff) 34%, var(--hm-inverse-surface, #14171f)) 52%, color-mix(in srgb, var(--hm-inverse-surface, #07111f) 82%, var(--hm-primary, #1677ff))); }
      .hm-profile-immersive-campaign.hm-commercial-hero p, .hm-profile-immersive-campaign.hm-commercial-hero .hm-eyebrow { color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 74%, transparent); }
      .hm-profile-organic-editorial.hm-commercial-hero, .hm-blueprint-module.hm-profile-organic-editorial { color: var(--hm-on-secondary-container, #173b2f); background: linear-gradient(135deg, var(--hm-background, #f4f1e8) 0 46%, var(--hm-secondary-container, #d4e9d8) 46%); }
      .hm-profile-organic-editorial.hm-commercial-hero { border-radius: 0 46px 46px 0; }
      .hm-profile-organic-editorial.hm-commercial-hero .hm-commercial-media { color: var(--hm-on-tertiary-container, #fef3c7); border-color: color-mix(in srgb, var(--hm-primary, #1e3932) 20%, transparent); background: linear-gradient(135deg, var(--hm-inverse-surface, #1e3932), var(--hm-primary, #006241) 58%, var(--hm-tertiary, #cba258)); }
      .hm-profile-financial-command.hm-commercial-hero, .hm-blueprint-module.hm-profile-financial-command { color: var(--hm-inverse-on-surface, #f8fafc); background: linear-gradient(135deg, var(--hm-inverse-surface, #0f172a), color-mix(in srgb, var(--hm-inverse-surface, #111827) 78%, var(--hm-primary, #172554)) 54%, var(--hm-primary, #172554)); border-color: color-mix(in srgb, var(--hm-outline, #94a3b8) 18%, transparent); }
      .hm-profile-financial-command.hm-commercial-hero p, .hm-profile-financial-command.hm-commercial-hero .hm-eyebrow, .hm-profile-financial-command .hm-blueprint-copy p { color: color-mix(in srgb, var(--hm-inverse-on-surface, #f8fafc) 72%, transparent); }
      .hm-profile-financial-command .hm-blueprint-card { color: var(--hm-inverse-on-surface, #f8fafc); background: color-mix(in srgb, var(--hm-inverse-surface, #0f172a) 74%, transparent); border-color: color-mix(in srgb, var(--hm-tertiary, #fbbf24) 20%, transparent); }
      .hm-profile-event-spectacle.hm-commercial-hero, .hm-blueprint-module.hm-profile-event-spectacle { color: var(--hm-inverse-on-surface, #eff6ff); background: linear-gradient(135deg, var(--hm-inverse-surface, #07111f), var(--hm-primary, #123d7a) 50%, var(--hm-secondary, #0ea5e9)); border-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 16%, transparent); }
      .hm-profile-event-spectacle.hm-commercial-hero p, .hm-profile-event-spectacle.hm-commercial-hero .hm-eyebrow, .hm-profile-event-spectacle .hm-blueprint-copy p { color: color-mix(in srgb, var(--hm-inverse-on-surface, #eff6ff) 76%, transparent); }
      .hm-profile-event-spectacle .hm-blueprint-card { color: var(--hm-inverse-on-surface, #fff); background: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 12%, transparent); border-color: color-mix(in srgb, var(--hm-inverse-on-surface, #fff) 18%, transparent); }
      .hm-profile-marketplace-campaign.hm-commercial-hero, .hm-blueprint-module.hm-profile-marketplace-campaign { color: var(--hm-on-surface, #172033); background: radial-gradient(circle at 76% 18%, color-mix(in srgb, var(--hm-primary, #1677ff) 12%, transparent), transparent 30%), linear-gradient(135deg, color-mix(in srgb, var(--hm-surface-container, #eef4fb) 86%, var(--hm-surface, #fff)), color-mix(in srgb, var(--hm-primary-container, #e2eaff) 62%, var(--hm-background, #f8fafc)) 48%, color-mix(in srgb, var(--hm-secondary-container, #dcfff5) 58%, var(--hm-background, #f8fafc))); border-color: color-mix(in srgb, var(--hm-outline, #748091) 18%, transparent); }
      .hm-profile-marketplace-campaign.hm-commercial-hero .hm-commercial-media { color: var(--hm-on-primary-container, #08205f); border-color: color-mix(in srgb, var(--hm-primary, #1677ff) 18%, transparent); background: radial-gradient(circle at 78% 18%, color-mix(in srgb, var(--hm-tertiary, #ffb02e) 18%, transparent), transparent 30%), linear-gradient(135deg, color-mix(in srgb, var(--hm-primary, #1677ff) 18%, var(--hm-primary-container, #e2eaff)), color-mix(in srgb, var(--hm-secondary, #18a58b) 20%, var(--hm-surface-container, #eef4fb)) 58%, var(--hm-surface, #fff)); }
      .hm-blueprint-actions { display: flex; flex-wrap: wrap; gap: 12px; justify-content: inherit; }
      .hm-secondary-action { border: 0; border-radius: 999px; padding: 11px 16px; background: color-mix(in srgb, var(--hm-primary, #1677ff) 10%, var(--hm-surface, #fff)); color: var(--hm-primary, #1677ff); font-weight: 800; }
      .hm-blueprint-module { align-items: center; }
      .hm-blueprint-module.hm-composition-full-bleed-campaign, .hm-blueprint-module.hm-composition-editorial-split, .hm-blueprint-module.hm-composition-promo-band { grid-template-columns: minmax(0, .9fr) minmax(240px, 1.1fr); }
      .hm-blueprint-module.hm-composition-full-bleed-campaign { min-height: 440px; border-radius: 34px; border: 0; box-shadow: 0 28px 70px rgba(15, 23, 42, .12); padding: 48px; }
      .hm-blueprint-module.hm-composition-two-column-tiles .hm-blueprint-card-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .hm-blueprint-module.hm-composition-product-rail .hm-blueprint-card-list { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
      .hm-blueprint-module.hm-composition-service-launcher-grid .hm-blueprint-card-list { grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); }
      .hm-blueprint-card-list { display: grid; gap: 14px; }
      .hm-blueprint-card { position: relative; min-height: 152px; display: grid; align-content: end; gap: 7px; overflow: hidden; border-radius: 28px; padding: 20px; background: color-mix(in srgb, var(--hm-background, #f6f8fb) 86%, var(--hm-surface, #fff)); border: 1px solid color-mix(in srgb, var(--hm-primary, #1677ff) 14%, transparent); box-shadow: inset 0 1px 0 rgba(255,255,255,.72), 0 18px 44px rgba(15,23,42,.08); }
      .hm-blueprint-card::before { position: absolute; top: 14px; right: 14px; width: 44px; height: 4px; content: ""; border-radius: 999px; background: color-mix(in srgb, var(--hm-primary, #1677ff) 48%, transparent); }
      .hm-blueprint-card strong { font-size: 21px; line-height: 1.08; letter-spacing: 0; }
      .hm-blueprint-card span { color: color-mix(in srgb, var(--hm-on-surface, #172033) 62%, transparent); }
      .hm-composition-editorial-split { text-align: left; }
      .hm-composition-editorial-split .hm-blueprint-copy, .hm-composition-promo-band .hm-blueprint-copy { justify-items: start; }
      .hm-composition-centered-product-stage .hm-commercial-media { width: min(100%, 860px); min-height: 310px; }
      .hm-visual-weight-dominant .hm-commercial-media { min-height: 310px; }
      @media (max-width: 720px) { .hm-commercial-hero { grid-template-columns: 1fr; min-height: 460px; padding: 28px; border-radius: 28px; } .hm-commercial-hero h1 { font-size: 42px; } .hm-profile-minimal-product.hm-commercial-hero { min-height: 520px; } .hm-blueprint-module.hm-composition-full-bleed-campaign, .hm-blueprint-module.hm-composition-editorial-split, .hm-blueprint-module.hm-composition-promo-band { grid-template-columns: 1fr; padding: 24px; } .hm-blueprint-module.hm-composition-two-column-tiles .hm-blueprint-card-list { grid-template-columns: 1fr; } }
`;
}

function countMatches (html: string, pattern: RegExp) {
  return Array.from(html.matchAll(pattern)).length;
}

function buildCheck (id: string, passed: boolean, message: string) {
  return { id, passed, message };
}

export function checkHtmlBlueprintQuality (
  html: string,
  blueprint?: HtmlLayoutBlueprint,
): HtmlBlueprintQualityReport {
  const compositionCount = countMatches(html, /\bhm-composition-/g);
  const mediaSlotCount = countMatches(html, /\bdata-media-role=/g);
  const dominantVisualCount = countMatches(html, /\bhm-visual-weight-dominant\b/g);
  const expectedCompositions = new Set([
    blueprint?.aboveTheFold.composition,
    ...(blueprint?.modules.map(module => module.composition) ?? []),
  ].filter(Boolean));
  const checks = [
    buildCheck('commercial-hero', html.includes('hm-commercial-hero'), 'HTML 需要商业站点级首屏构图'),
    buildCheck('composition-variety', expectedCompositions.size <= 1 || compositionCount >= expectedCompositions.size, 'HTML 需要覆盖蓝图中的构图类型'),
    buildCheck('media-slots', mediaSlotCount >= Math.min(3, 1 + (blueprint?.modules.filter(module => module.visualWeight === 'high' || module.visualWeight === 'dominant').length ?? 0)), 'HTML 需要足够的语义图片 slot'),
    buildCheck('dominant-visual', dominantVisualCount >= 1, 'HTML 首屏或关键模块需要 dominant visual'),
  ];

  return {
    checks,
    metrics: {
      compositionCount,
      dominantVisualCount,
      mediaSlotCount,
    },
    passed: checks.every(check => check.passed),
  };
}
