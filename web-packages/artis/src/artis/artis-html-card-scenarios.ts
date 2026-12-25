import { ArtisItemType, generateGUID } from '@galacean/artis';
import type { CardItemSchema } from '@galacean/artis';
import { MARKDOWN_DESIGN_PRESETS } from '@/ui-design-system/markdown/markdown-design-presets';

export type HtmlCardScenario = {
  key: string;
  label: string;
  fitViewport?: boolean;
  createSchema: () => CardItemSchema;
}

export type HtmlCardScenarioGroup = {
  key: string;
  label: string;
  scenarios: HtmlCardScenario[];
}

const previewScenarios: HtmlCardScenario[] = [
  {
    key: 'react-readonly',
    label: 'React DOM / readonly',
    createSchema: () => createCardSchema({
      name: 'React HTML 覆盖卡片 readonly',
      cardType: 'previewReadonly',
      width: 320,
      height: 180,
      position: [880, 420],
      extension: { cardHTMLVariant: 'react-overlay' },
    }),
  },
  {
    key: 'react-editable',
    label: 'React DOM / editable',
    createSchema: () => createCardSchema({
      name: 'React HTML 覆盖卡片 editable',
      cardType: 'previewEditable',
      width: 320,
      height: 180,
      position: [880, 640],
      extension: { cardHTMLVariant: 'react-overlay' },
    }),
  },
  {
    key: 'table-readonly',
    label: 'HTML Table / readonly',
    createSchema: () => createCardSchema({
      name: 'HTML Table contenteditable readonly',
      cardType: 'previewReadonly',
      width: 520,
      height: 260,
      position: [880, 860],
      extension: { cardHTMLVariant: 'editable-false-table' },
    }),
  },
  {
    key: 'react-iframe',
    label: 'React Iframe',
    createSchema: () => createCardSchema({
      name: 'React Iframe HTML 覆盖卡片',
      cardType: 'previewEditable',
      width: 320,
      height: 180,
      position: [1240, 420],
      extension: { cardHTMLVariant: 'react-iframe-overlay' },
    }),
  },
  {
    key: 'document',
    label: 'Document',
    createSchema: () => createCardSchema({
      name: 'Document HTML 覆盖卡片',
      cardType: 'previewEditable',
      width: 360,
      height: 220,
      position: [1600, 420],
      extension: { cardHTMLVariant: 'document' },
    }),
  },
];

const flowCardScenarios: HtmlCardScenario[] = [
  { key: 'height-off-scale-on', cardType: 'flowCardHeightOffScaleOn', label: 'autoHeight=false / autoScale=true', position: [520, 420] as [number, number] },
  { key: 'height-off-scale-off', cardType: 'flowCardHeightOffScaleOff', label: 'autoHeight=false / autoScale=false', position: [900, 420] as [number, number] },
  { key: 'height-on-scale-on', cardType: 'flowCardHeightOnScaleOn', label: 'autoHeight=true / autoScale=true', position: [520, 700] as [number, number] },
  { key: 'height-on-scale-off', cardType: 'flowCardHeightOnScaleOff', label: 'autoHeight=true / autoScale=false', position: [900, 700] as [number, number] },
].map(example => ({
  key: example.key,
  label: example.label,
  createSchema: () => createCardSchema({
    name: `FlowCard ${example.label}`,
    cardType: example.cardType,
    width: 320,
    height: 120,
    position: example.position,
    extension: { flowCardVariant: example.key },
  }),
}));

const prototypeScenarios: HtmlCardScenario[] = [
  {
    key: 'mobile',
    label: 'Mobile Prototype',
    createSchema: () => createCardSchema({
      name: 'Mobile Prototype HTML 卡片',
      cardType: 'prototype',
      width: 390,
      height: 720,
      position: [520, 720],
      extension: { prototypeVariant: 'mobile' },
    }),
  },
  {
    key: 'desktop',
    label: 'Desktop Prototype',
    createSchema: () => createCardSchema({
      name: 'Desktop Prototype HTML 卡片',
      cardType: 'prototype',
      width: 960,
      height: 600,
      position: [1080, 760],
      extension: { prototypeVariant: 'desktop' },
    }),
  },
];

const regressionScenarios: HtmlCardScenario[] = [
  {
    key: 'auto-height-feedback',
    label: 'AutoHeight 无限反馈（真实产物）',
    fitViewport: true,
    createSchema: () => createCardSchema({
      name: 'Google 经典搜索首页',
      cardType: 'autoHeightFeedbackRepro',
      width: 1440,
      height: 900,
      position: [960, 620],
      extension: { regressionFixture: 'design_1790041773578' },
    }),
  },
];

const authoringScenarios: HtmlCardScenario[] = [
  {
    key: 'tailwind-authoring',
    label: 'Tailwind：断点 / 状态 / Token / 盒模型',
    fitViewport: true,
    createSchema: () => createCardSchema({
      name: 'Tailwind HTML 编辑验证',
      cardType: 'tailwindAuthoringDemo',
      width: 1200,
      height: 760,
      position: [900, 620],
      extension: { authoringFixture: 'tailwind-v3' },
    }),
  },
];

const markdownScenarios: HtmlCardScenario[] = MARKDOWN_DESIGN_PRESETS.map((preset, index) => ({
  key: preset.key,
  label: `${preset.label} - ${preset.description}`,
  createSchema: () => createCardSchema({
    name: `${preset.label} Markdown 卡片`,
    cardType: 'markdown',
    width: 720,
    height: 560,
    position: [520 + index * 32, 1520 + index * 32],
    extension: {
      markdownPresetKey: preset.key,
      markdown: preset.markdown,
    },
  }),
}));

export const HTML_CARD_SCENARIO_GROUPS: HtmlCardScenarioGroup[] = [
  { key: 'authoring', label: 'HTML 元素编辑', scenarios: authoringScenarios },
  { key: 'regression', label: 'Regression 回归复现', scenarios: regressionScenarios },
  { key: 'preview', label: 'Preview HTML 预览卡片', scenarios: previewScenarios },
  { key: 'flow-card', label: 'FlowCard 组合示例', scenarios: flowCardScenarios },
  { key: 'prototype', label: 'Prototype HTML 卡片', scenarios: prototypeScenarios },
  { key: 'markdown', label: 'Markdown 卡片', scenarios: markdownScenarios },
];

function createCardSchema (options: {
  name: string;
  cardType: string;
  width: number;
  height: number;
  position: [number, number];
  extension: Record<string, unknown>;
}): CardItemSchema {
  return {
    type: ArtisItemType.CARD,
    id: generateGUID(),
    name: options.name,
    property: {
      cardType: options.cardType,
      width: options.width,
      height: options.height,
      position: options.position,
    },
    extension: options.extension,
  };
}
