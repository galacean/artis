import { createHtmlIntentPlan } from './demo-html-prototype';

import type {
  AgentArtifactMetadata,
  AgentPageLayout,
} from './agent-protocol';
import googleStitchBurgeDesignReport from './google-stitch-burge-design-report.json';

export const DESIGN_SYSTEM_METADATA: AgentArtifactMetadata = {
  width: 1200,
  height: 800,
  pageIndex: 0,
  pageCount: 1,
  pageTitle: 'Design System',
};

export const HTML_CARD_SIZE = {
  width: 760,
  height: 520,
};

const AGENT_COMMERCE_SHARED_LAYOUT: AgentPageLayout = {
  shell: 'commerce-prototype-shell',
  header: 'global-commerce-header',
  footer: 'global-conversion-footer',
  sharedRegions: [
    'global-commerce-header',
    'global-conversion-footer',
  ],
  contentRegions: [
    'hero',
    'primary-content',
    'supporting-actions',
  ],
};

const AGENT_COMMERCE_TOKENS = {
  colors: {
    primary: '#1769ff',
    'on-primary': '#ffffff',
    'primary-container': '#e2eaff',
    'on-primary-container': '#08205f',
    secondary: '#18a58b',
    'on-secondary': '#ffffff',
    'secondary-container': '#dcfff5',
    'on-secondary-container': '#003a31',
    tertiary: '#ffb02e',
    'on-tertiary': '#2c1a00',
    surface: '#fbfcff',
    'surface-container': '#eef4fb',
    'on-surface': '#172033',
    outline: '#748091',
  },
};

const AGENT_HTML_PAGE_BRIEFS = [
  {
    pageKey: 'home',
    pageTitle: 'Agent Commerce Home',
    pageRole: 'overview',
    pageGoal: '围绕新品首发、利益点和实时主题 token 生成首屏。',
    heroTitle: 'Agent Commerce Home',
    heroCopy: '围绕新品首发、利益点和实时主题 token 生成首屏。',
    keySections: ['Hero Offer', 'Campaign Strip'],
    primaryActions: ['Shop launch', 'View campaign'],
    requiredStates: ['prefill', 'patching', 'final'],
    navigation: ['product', 'checkout', 'dashboard'],
    assetRules: ['主视觉使用商品发布语义，不使用透明背景假设。'],
    layout: AGENT_COMMERCE_SHARED_LAYOUT,
    sectionIntents: [
      {
        id: 'hero-offer',
        kind: 'showcase',
        title: 'Hero Offer',
        description: '主色行动区承接 design system 中的 primary token。',
        eyebrow: 'Launch',
        action: 'Shop launch',
        media: 'premium product launch hero',
      },
      {
        id: 'campaign-strip',
        kind: 'cta',
        title: 'Campaign Strip',
        description: '促销条与信息卡使用 surface-container 与 outline。',
        action: 'View campaign',
        meta: '限时权益|会员加赠|极速配送',
      },
    ],
  },
  {
    pageKey: 'product',
    pageTitle: 'Product Detail',
    pageRole: 'detail',
    pageGoal: '商品详情页渐进写入图文结构、购买操作和信任信息。',
    heroTitle: 'Product Detail',
    heroCopy: '商品详情页渐进写入图文结构、购买操作和信任信息。',
    keySections: ['Media Gallery', 'Purchase Panel'],
    primaryActions: ['Add to cart', 'Buy now'],
    requiredStates: ['default', 'low stock', 'selected sku', 'error'],
    navigation: ['home', 'checkout'],
    assetRules: ['商品图保持大面积留白和清晰轮廓。'],
    layout: AGENT_COMMERCE_SHARED_LAYOUT,
    sectionIntents: [
      {
        id: 'media-gallery',
        kind: 'showcase',
        title: 'Media Gallery',
        description: '大图区域使用圆角与浅色容器保持品牌一致。',
        eyebrow: 'Gallery',
        media: 'product detail gallery',
      },
      {
        id: 'purchase-panel',
        kind: 'comparison',
        title: 'Purchase Panel',
        description: 'CTA、价格与库存状态通过 semantic color 标注。',
        action: 'Buy now',
        meta: '标准版:现货|专业版:热销|企业版:咨询',
      },
    ],
  },
  {
    pageKey: 'checkout',
    pageTitle: 'Checkout Flow',
    pageRole: 'conversion',
    pageGoal: '结账页按步骤 patch 地址、支付、摘要与确认操作。',
    heroTitle: 'Checkout Flow',
    heroCopy: '结账页按步骤 patch 地址、支付、摘要与确认操作。',
    keySections: ['Address Step', 'Order Summary'],
    primaryActions: ['Confirm order', 'Apply coupon'],
    requiredStates: ['address', 'payment', 'review', 'complete'],
    navigation: ['product', 'profile'],
    assetRules: ['结账页不使用装饰图，优先展示表单和金额。'],
    layout: AGENT_COMMERCE_SHARED_LAYOUT,
    sectionIntents: [
      {
        id: 'address-step',
        kind: 'steps',
        title: 'Address Step',
        description: '表单密度和边框颜色来自同一套设计系统。',
        eyebrow: 'Step 1',
        meta: '地址|配送|支付|确认',
      },
      {
        id: 'order-summary',
        kind: 'order-status',
        title: 'Order Summary',
        description: '金额、优惠、按钮在最终阶段完成排版。',
        action: 'Confirm order',
        meta: '商品小计|优惠抵扣|应付合计',
      },
    ],
  },
  {
    pageKey: 'dashboard',
    pageTitle: 'Ops Dashboard',
    pageRole: 'dashboard',
    pageGoal: '运营看板逐步输出指标卡、趋势结构和状态提醒。',
    heroTitle: 'Ops Dashboard',
    heroCopy: '运营看板逐步输出指标卡、趋势结构和状态提醒。',
    keySections: ['KPI Grid', 'Task Queue'],
    primaryActions: ['Review tasks', 'Export report'],
    requiredStates: ['normal', 'warning', 'empty', 'loading'],
    navigation: ['home', 'profile'],
    assetRules: ['看板页面优先用数据和状态，不使用营销大图。'],
    layout: AGENT_COMMERCE_SHARED_LAYOUT,
    sectionIntents: [
      {
        id: 'kpi-grid',
        kind: 'stats',
        title: 'KPI Grid',
        description: '指标卡用 secondary-container 区分正向状态。',
        eyebrow: 'Signals',
        meta: '24:signals|98%:稳定|9:actions',
      },
      {
        id: 'task-queue',
        kind: 'feed',
        title: 'Task Queue',
        description: '列表保持紧凑布局，适合反复扫描与操作。',
        action: 'Review tasks',
        meta: '补货提醒|投放审核|订单异常',
      },
    ],
  },
  {
    pageKey: 'profile',
    pageTitle: 'Member Profile',
    pageRole: 'profile',
    pageGoal: '会员页 patch 画像、权益、历史行为和服务入口。',
    heroTitle: 'Member Profile',
    heroCopy: '会员页 patch 画像、权益、历史行为和服务入口。',
    keySections: ['Identity Panel', 'Activity Timeline'],
    primaryActions: ['Manage benefits', 'View history'],
    requiredStates: ['default', 'vip', 'expired', 'loading'],
    navigation: ['home', 'dashboard'],
    assetRules: ['会员头像可用语义占位，不假设真实用户素材。'],
    layout: AGENT_COMMERCE_SHARED_LAYOUT,
    sectionIntents: [
      {
        id: 'identity-panel',
        kind: 'feature',
        title: 'Identity Panel',
        description: '头像、等级和权益标签继承品牌色板。',
        eyebrow: 'Member',
        action: 'Manage benefits',
      },
      {
        id: 'activity-timeline',
        kind: 'feed',
        title: 'Activity Timeline',
        description: '时间线使用 outline 与 surface token 做分层。',
        action: 'View history',
        meta: '最近购买|权益领取|售后进度',
      },
    ],
  },
];

export const AGENT_DESIGN_REPORT = {
  fileName: 'design-report.json',
  tokens: AGENT_COMMERCE_TOKENS,
  pageBriefs: AGENT_HTML_PAGE_BRIEFS,
  designMd: `---
name: Agent Commerce
colors:
  primary: "#1769ff"
  on-primary: "#ffffff"
  primary-container: "#e2eaff"
  on-primary-container: "#08205f"
  secondary: "#18a58b"
  on-secondary: "#ffffff"
  secondary-container: "#dcfff5"
  on-secondary-container: "#003a31"
  tertiary: "#ffb02e"
  on-tertiary: "#2c1a00"
  surface: "#fbfcff"
  surface-container: "#eef4fb"
  on-surface: "#172033"
  outline: "#748091"
typography:
  headline-lg:
    fontFamily: "Alibaba PuHuiTi"
    fontSize: "56px"
    fontWeight: "700"
    lineHeight: "64px"
  body-md:
    fontFamily: "Alibaba PuHuiTi"
    fontSize: "16px"
    fontWeight: "400"
    lineHeight: "26px"
rounded:
  DEFAULT: "12px"
  lg: "18px"
  xl: "24px"
  full: "999px"
spacing:
  unit: "8px"
  gutter: "24px"
---

# Agent Commerce Design System

> Requirement stream: prefill card, patch front matter, patch markdown body, then final design report.

## Product Surfaces

- Landing page uses primary and tertiary colors for the hero and conversion actions.
- Dashboard uses surface-container, outline, and secondary tokens for dense operational states.
- Detail pages reuse typography and rounded scales from the shared token layer.

## Component Notes

Buttons, panels, metrics, and patch markers share the same semantic tokens so HTML cards can receive theme updates without rebuilding the whole card.`,
};

export const AGENT_HTML_PLAN = createHtmlIntentPlan(AGENT_DESIGN_REPORT, {
  device: 'desktop',
});

export const AGENT_HTML_PAGES = AGENT_HTML_PLAN.pages;

const GOOGLE_STITCH_LAYOUT: AgentPageLayout = {
  shell: 'google-stitch-commerce-page',
  header: 'burger-king-global-header',
  footer: 'burger-king-footer',
  sharedRegions: [
    'burger-king-global-header',
    'burger-king-footer',
  ],
  contentRegions: [
    'hero',
    'promotional-banner',
    'trending-menu',
    'local-favorites',
    'royal-perks',
  ],
};

const GOOGLE_STITCH_PAGE_BRIEFS = [
  {
    pageId: 'google-stitch-burger-king-stream',
    pageKey: 'burger-king',
    pageTitle: 'Google Stitch Burger King Stream',
    pageRole: 'commerce-landing',
    pageGoal: 'Replay a Google Stitch full-document Tailwind HTML output as body-root stream snapshots.',
    heroTitle: 'Flame-Grilled Since 1954',
    heroCopy: 'A Burger King marketing page streamed from a plain Stitch HTML document.',
    keySections: ['Hero', 'Promotional Banner', 'Trending Now', 'Local Favorites', 'Royal Perks'],
    primaryActions: ['Order now', 'View menu'],
    requiredStates: ['prefill', 'streaming', 'final'],
    navigation: ['menu', 'offers', 'royal-perks'],
    assetRules: ['Keep the original Google Stitch Tailwind classes and document head assets intact.'],
    layout: GOOGLE_STITCH_LAYOUT,
    sectionIntents: [
      {
        id: 'hero',
        kind: 'showcase',
        title: 'Hero',
        description: 'Brand-forward flame-grilled offer section from the Stitch fixture.',
        eyebrow: 'Burger King',
        action: 'Order now',
        media: 'whopper hero product photo',
      },
      {
        id: 'trending-menu',
        kind: 'cards',
        title: 'Trending Now',
        description: 'Menu cards and offer rails arrive through streamed body snapshots.',
        action: 'View menu',
        meta: 'Whopper|Fiery Menu|Royal Perks',
      },
    ],
  },
];

export const GOOGLE_STITCH_DESIGN_REPORT = {
  ...googleStitchBurgeDesignReport,
  pageBriefs: GOOGLE_STITCH_PAGE_BRIEFS,
};

export const GOOGLE_STITCH_HTML_PLAN = createHtmlIntentPlan(GOOGLE_STITCH_DESIGN_REPORT, {
  device: 'desktop',
});

export const GOOGLE_STITCH_HTML_PAGES = GOOGLE_STITCH_HTML_PLAN.pages;

const BEST_VISUAL_LAYOUT: AgentPageLayout = {
  shell: 'premium-product-launch',
  header: 'global-product-nav',
  footer: 'product-footer',
  sharedRegions: [
    'global-product-nav',
    'product-footer',
  ],
  contentRegions: [
    'commercial-hero',
    'campaign-stage',
    'editorial-story',
    'product-rail',
  ],
};

const BEST_VISUAL_TOKENS = {
  colors: {
    primary: '#1c1917',
    'on-primary': '#ffffff',
    'primary-container': '#f5f0e8',
    'on-primary-container': '#1c1917',
    secondary: '#0e7490',
    'on-secondary': '#ffffff',
    'secondary-container': '#d8f3f8',
    'on-secondary-container': '#083344',
    tertiary: '#ca8a04',
    'on-tertiary': '#1f1600',
    'tertiary-container': '#fef3c7',
    'on-tertiary-container': '#3f2a00',
    background: '#fafaf9',
    surface: '#ffffff',
    'surface-container': '#f5f5f4',
    'on-surface': '#0c0a09',
    outline: '#a8a29e',
  },
};

const BEST_VISUAL_PAGE_BRIEFS = [
  {
    pageKey: 'launch',
    pageTitle: 'Luma Atelier',
    pageRole: 'premium-product-launch',
    pageGoal: '用奢华编辑感和产品舞台展示一款高端随身创作设备，证明蓝图 renderer 的最佳视觉上限。',
    heroTitle: 'Luma Atelier',
    heroCopy: 'A pocket studio built from glass, titanium, and quiet light.',
    keySections: ['Signature Stage', 'Material Story', 'Collection Rail'],
    primaryActions: ['Reserve preview', 'Explore craft'],
    requiredStates: ['prefill', 'patching', 'final'],
    navigation: ['Atelier', 'Craft', 'Studio', 'Support'],
    assetRules: [
      '首屏必须是高端产品舞台，不使用普通卡片占位。',
      '图片 slot 以 product-stage、material-detail、collection-card 的语义表达。',
    ],
    layout: BEST_VISUAL_LAYOUT,
    layoutBlueprint: {
      qualityBar: 'commercial-site',
      visualProfile: 'editorial-luxury',
      canvas: {
        density: 'editorial',
        contentWidth: 'full',
        verticalRhythm: 'spacious',
      },
      navigation: {
        complexity: 'global-product-nav',
        items: ['Atelier', 'Craft', 'Studio', 'Support'],
        actions: ['Reserve'],
      },
      aboveTheFold: {
        composition: 'centered-product-stage',
        visualWeight: 'dominant',
        mediaSlot: {
          role: 'titanium-glass-product-stage',
          aspectRatio: 'panoramic',
          treatment: 'liquid-glass gold product-stage',
        },
      },
      modules: [
        {
          id: 'signature-stage',
          role: 'campaign',
          composition: 'full-bleed-campaign',
          visualWeight: 'dominant',
          title: 'Signature light, cut from titanium',
          description: 'A cinematic band with a dark product field, metallic edge highlights, and one focused call to action.',
          action: 'Watch the reveal',
          media: 'low-key product hero with glass reflections',
          mediaSlot: {
            role: 'dark-product-campaign',
            aspectRatio: 'wide',
            treatment: 'dark liquid-glass product',
          },
        },
        {
          id: 'material-story',
          role: 'editorial',
          composition: 'editorial-split',
          visualWeight: 'high',
          title: 'Material story',
          description: 'Editorial split layout for titanium, glass, acoustic mesh, and the handcrafted finish.',
          action: 'Read the craft notes',
          media: 'macro material detail',
          mediaSlot: {
            role: 'material-detail-macro',
            aspectRatio: 'square',
            treatment: 'luxury gold material',
          },
        },
        {
          id: 'collection-rail',
          role: 'collection',
          composition: 'product-rail',
          visualWeight: 'high',
          title: 'Choose your finish',
          description: 'A restrained product rail with enough contrast to compare finishes without becoming a generic grid.',
          meta: 'Obsidian Black:quiet studio|Champagne Alloy:warm reflection|Polar Silver:clean light',
          mediaSlot: {
            role: 'finish-card',
            aspectRatio: 'wide',
            treatment: 'glass gold collection',
          },
        },
      ],
      footer: {
        density: 'sitemap',
        groups: ['Shop', 'Craft', 'Service', 'Company'],
      },
    },
    sectionIntents: [
      {
        id: 'signature-stage',
        kind: 'showcase',
        title: 'Signature light, cut from titanium',
        description: '黑色低调产品场景、金属边缘高光和单一行动入口。',
        eyebrow: 'Launch',
        action: 'Watch the reveal',
        media: 'low-key product hero with glass reflections',
      },
      {
        id: 'material-story',
        kind: 'feature',
        title: 'Material story',
        description: '用编辑式分栏呈现钛金属、玻璃和声学织物细节。',
        eyebrow: 'Craft',
        action: 'Read the craft notes',
        media: 'macro material detail',
      },
      {
        id: 'collection-rail',
        kind: 'product-grid',
        title: 'Choose your finish',
        description: '用产品 rail 展示不同材质版本，保持高端克制。',
        meta: 'Obsidian Black:quiet studio|Champagne Alloy:warm reflection|Polar Silver:clean light',
      },
    ],
  },
];

export const BEST_VISUAL_DESIGN_REPORT = {
  fileName: 'best-visual-design-report.json',
  tokens: BEST_VISUAL_TOKENS,
  pageBriefs: BEST_VISUAL_PAGE_BRIEFS,
  designMd: `---
name: Luma Atelier
colors:
  primary: "#1c1917"
  on-primary: "#ffffff"
  primary-container: "#f5f0e8"
  on-primary-container: "#1c1917"
  secondary: "#0e7490"
  on-secondary: "#ffffff"
  secondary-container: "#d8f3f8"
  on-secondary-container: "#083344"
  tertiary: "#ca8a04"
  on-tertiary: "#1f1600"
  tertiary-container: "#fef3c7"
  on-tertiary-container: "#3f2a00"
  background: "#fafaf9"
  surface: "#ffffff"
  surface-container: "#f5f5f4"
  on-surface: "#0c0a09"
  outline: "#a8a29e"
typography:
  headline-lg:
    fontFamily: "Playfair Display"
    fontSize: "68px"
    fontWeight: "700"
    lineHeight: "70px"
  body-md:
    fontFamily: "Inter"
    fontSize: "17px"
    fontWeight: "400"
    lineHeight: "28px"
rounded:
  DEFAULT: "16px"
  lg: "24px"
  xl: "36px"
  full: "999px"
spacing:
  unit: "8px"
  gutter: "32px"
---

# Luma Atelier Design System

Best visual showcase for the blueprint renderer.

## Art Direction

- Editorial luxury, premium black and gold accent, liquid glass material.
- The first viewport must read as a commercial product launch, not a generic card layout.
- Media slots describe product-stage, material-detail, and finish-card semantics.
`,
};

export const BEST_VISUAL_HTML_PLAN = createHtmlIntentPlan(BEST_VISUAL_DESIGN_REPORT, {
  device: 'desktop',
});

export const BEST_VISUAL_HTML_PAGES = BEST_VISUAL_HTML_PLAN.pages;
