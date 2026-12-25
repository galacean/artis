import type { HtmlStyleFieldSchema, HtmlStyleSectionSchema } from './html-element-quick-edit-types';
import { htmlLengthFieldOptions } from './html-length-field-schema';

function defineSections (sections:HtmlStyleSectionSchema[]):HtmlStyleSectionSchema[] {
  return sections.map(section=>({...section,fields:section.fields.map(field=>field.control==='length'?{...htmlLengthFieldOptions(field.property),...field}:field)}));
}

/** The default style field of the image element. */
export const IMAGE_STYLE_FIELDS: HtmlStyleFieldSchema[] = [
  {
    control: 'select', key: 'objectFit', label: '填充方式', property: 'object-fit',
    options: [
      { label: '拉伸填充', value: 'fill' },
      { label: '完整显示', value: 'contain' },
      { label: '裁切填充', value: 'cover' },
      { label: '原始尺寸', value: 'none' },
      { label: '自适应缩小', value: 'scale-down' },
    ],
  },
  {
    control: 'select', key: 'objectPosition', label: '裁切焦点', property: 'object-position',
    options: [
      { label: '居中', value: 'center' },
      { label: '顶部', value: 'top' },
      { label: '右侧', value: 'right' },
      { label: '底部', value: 'bottom' },
      { label: '左侧', value: 'left' },
    ],
  },
  {
    control: 'select', key: 'aspectRatio', label: '画面比例', property: 'aspect-ratio',
    options: [
      { label: '自动', value: 'auto' },
      { label: '正方形 1:1', value: '1 / 1' },
      { label: '横向 4:3', value: '4 / 3' },
      { label: '照片 3:2', value: '3 / 2' },
      { label: '宽屏 16:9', value: '16 / 9' },
    ],
  },
];

const DISPLAY_OPTIONS = [
  { label: '块级', value: 'block' },
  { label: '行内', value: 'inline' },
  { label: '行内块', value: 'inline-block' },
  { label: '弹性布局', value: 'flex' },
  { label: '行内弹性', value: 'inline-flex' },
  { label: '网格布局', value: 'grid' },
  { label: '行内网格', value: 'inline-grid' },
  { label: '隐藏', value: 'none' },
];

const POSITION_OPTIONS = [
  { label: '默认', value: 'static' },
  { label: '相对定位', value: 'relative' },
  { label: '绝对定位', value: 'absolute' },
  { label: '固定定位', value: 'fixed' },
  { label: '粘性定位', value: 'sticky' },
];

const FLEX_DIRECTION_OPTIONS = [
  { label: '横向', value: 'row' },
  { label: '纵向', value: 'column' },
  { label: '横向反转', value: 'row-reverse' },
  { label: '纵向反转', value: 'column-reverse' },
];

const FLEX_WRAP_OPTIONS = [
  { label: '不换行', value: 'nowrap' },
  { label: '换行', value: 'wrap' },
  { label: '反向换行', value: 'wrap-reverse' },
];

const GRID_TEMPLATE_COLUMNS_OPTIONS = Array.from({ length: 6 }, (_, index) => ({
  label: `${index + 1} 列`,
  value: `repeat(${index + 1}, minmax(0, 1fr))`,
}));

const isFlexContainer = (display: string) =>
  display === 'flex' || display === 'inline-flex';

const isGridContainer = (display: string) =>
  display === 'grid' || display === 'inline-grid';

const isLayoutContainer = (display: string) =>
  isFlexContainer(display) || isGridContainer(display);

const JUSTIFY_OPTIONS = [
  { label: '默认', value: 'normal' },
  { label: '起点', value: 'flex-start' },
  { label: '居中', value: 'center' },
  { label: '终点', value: 'flex-end' },
  { label: '两端分布', value: 'space-between' },
  { label: '环绕分布', value: 'space-around' },
  { label: '均匀分布', value: 'space-evenly' },
];

const ALIGN_ITEMS_OPTIONS = [
  { label: '默认', value: 'normal' },
  { label: '拉伸', value: 'stretch' },
  { label: '起点', value: 'flex-start' },
  { label: '居中', value: 'center' },
  { label: '终点', value: 'flex-end' },
  { label: '基线', value: 'baseline' },
];

/** Candidate values for composite line-style controls. */
export const COMPOSITE_LINE_STYLE_OPTIONS = [
  { label: '无', value: 'none' },
  { label: '实线', value: 'solid' },
  { label: '虚线', value: 'dashed' },
  { label: '点线', value: 'dotted' },
  { label: '双线', value: 'double' },
];

const TEXT_ALIGN_OPTIONS = [
  { label: '左对齐', value: 'left' },
  { label: '居中', value: 'center' },
  { label: '右对齐', value: 'right' },
  { label: '两端对齐', value: 'justify' },
];

const BOX_SHADOW_OPTIONS = [
  { label: '无', value: 'none' },
  { label: '轻微', value: '0 1px 2px 0 rgb(0 0 0 / 0.05)' },
  {
    label: '常规',
    value:
      '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
  },
  {
    label: '中等',
    value:
      '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
  },
  {
    label: '较强',
    value:
      '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
  },
  {
    label: '强烈',
    value:
      '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
  },
];

/** The font weight selector provides various weight options. */
export const FONT_WEIGHT_OPTIONS = [
  { label: '常规 400', value: '400' },
  { label: '中等 500', value: '500' },
  { label: '半粗 600', value: '600' },
  { label: '粗体 700', value: '700' },
  { label: '特粗 800', value: '800' },
];

/** Grouping styles that can be applied to different elements. */
export const COMMON_STYLE_SECTIONS: HtmlStyleSectionSchema[] = defineSections([
  {
    title: '尺寸与间距',
    boxModels: ['padding', 'margin'],
    fields: [
      {
        control: 'length',
        key: 'width',
        label: '宽度',
        min: 0,
        property: 'width',
        visibleWhen: values => values.display !== 'inline',
      },
      {
        control: 'length',
        key: 'minWidth',
        label: '最小宽度',
        min: 0,
        property: 'min-width',
        visibleWhen: values => values.display !== 'inline',
      },
      {
        control: 'length',
        key: 'maxWidth',
        label: '最大宽度',
        min: 0,
        property: 'max-width',
        visibleWhen: values => values.display !== 'inline',
      },
      {
        control: 'length',
        key: 'height',
        label: '高度',
        min: 0,
        property: 'height',
        visibleWhen: values => values.display !== 'inline',
      },
      {
        control: 'length',
        key: 'minHeight',
        label: '最小高度',
        min: 0,
        property: 'min-height',
        visibleWhen: values => values.display !== 'inline',
      },
      {
        control: 'length',
        key: 'maxHeight',
        label: '最大高度',
        min: 0,
        property: 'max-height',
        visibleWhen: values => values.display !== 'inline',
      },
    ],
  },
  {
    title: '外观',
    composites: ['border', 'outline'],
    fields: [
      {
        control: 'color',
        key: 'backgroundColor',
        label: '背景颜色',
        property: 'background-color',
      },
      {
        control: 'number',
        key: 'opacity',
        label: '整体不透明度',
        max: 1,
        min: 0,
        property: 'opacity',
        step: 0.05,
      },
      {
        control: 'length',
        key: 'borderRadius',
        label: '圆角',
        min: 0,
        property: 'border-radius',
      },
      {
        control: 'select',
        key: 'boxShadow',
        label: '阴影',
        options: BOX_SHADOW_OPTIONS,
        property: 'box-shadow',
      },
    ],
  },
  {
    defaultCollapsed: true,
    title: '布局与定位',
    fields: [
      {
        control: 'select',
        key: 'display',
        label: '显示',
        options: DISPLAY_OPTIONS,
        property: 'display',
      },
      {
        control: 'select',
        key: 'position',
        label: '定位',
        options: POSITION_OPTIONS,
        property: 'position',
      },
      {
        control: 'select',
        key: 'flexDirection',
        label: '排列方向',
        options: FLEX_DIRECTION_OPTIONS,
        property: 'flex-direction',
        visibleWhen: values => isFlexContainer(values.display),
      },
      {
        control: 'select',
        key: 'flexWrap',
        label: '换行',
        options: FLEX_WRAP_OPTIONS,
        property: 'flex-wrap',
        visibleWhen: values => isFlexContainer(values.display),
      },
      {
        control: 'select',
        key: 'gridTemplateColumns',
        label: '网格列数',
        options: GRID_TEMPLATE_COLUMNS_OPTIONS,
        property: 'grid-template-columns',
        visibleWhen: values => isGridContainer(values.display),
      },
      {
        control: 'select',
        key: 'justifyContent',
        label: '内容分布',
        options: JUSTIFY_OPTIONS,
        property: 'justify-content',
        visibleWhen: values => isLayoutContainer(values.display),
      },
      {
        control: 'select',
        key: 'alignItems',
        label: '子项对齐',
        options: ALIGN_ITEMS_OPTIONS,
        property: 'align-items',
        visibleWhen: values => isLayoutContainer(values.display),
      },
      {
        control: 'length',
        key: 'gap',
        label: '间距',
        min: 0,
        property: 'gap',
        visibleWhen: values => isLayoutContainer(values.display),
      },
      {
        control: 'length',
        key: 'left',
        label: '左',
        property: 'left',
        visibleWhen: values => Boolean(values.position) && values.position !== 'static',
      },
      {
        control: 'length',
        key: 'right',
        label: '右',
        property: 'right',
        visibleWhen: values => Boolean(values.position) && values.position !== 'static',
      },
      {
        control: 'length',
        key: 'top',
        label: '上',
        property: 'top',
        visibleWhen: values => Boolean(values.position) && values.position !== 'static',
      },
      {
        control: 'length',
        key: 'bottom',
        label: '下',
        property: 'bottom',
        visibleWhen: values => Boolean(values.position) && values.position !== 'static',
      },
      {
        control: 'length',
        key: 'zIndex',
        label: '层级',
        property: 'z-index',
        visibleWhen: values => Boolean(values.position) && values.position !== 'static',
      },
      {
        control: 'select',
        key: 'overflow',
        label: '溢出',
        options: [
          { label: '可见', value: 'visible' },
          { label: '隐藏', value: 'hidden' },
          { label: '自动', value: 'auto' },
          { label: '滚动', value: 'scroll' },
        ],
        property: 'overflow',
        visibleWhen: values => values.display !== 'inline',
      },
    ],
  },
]);

/** Default styles for text elements. */
export const TEXT_STYLE_SECTIONS: HtmlStyleSectionSchema[] = defineSections([
  {
    title: '文字',
    fields: [
      {
        control: 'color',
        key: 'color',
        label: '文字颜色',
        property: 'color',
      },
      {
        control: 'font-family',
        key: 'fontFamily',
        label: '字体',
        property: 'font-family',
      },
      {
        control: 'length',
        key: 'fontSize',
        label: '字号',
        min: 0,
        property: 'font-size',
      },
      {
        control: 'select',
        key: 'fontWeight',
        label: '字重',
        options: FONT_WEIGHT_OPTIONS,
        property: 'font-weight',
      },
      {
        control: 'length',
        key: 'lineHeight',
        label: '行高',
        min: 0,
        property: 'line-height',
      },
      {
        control: 'length',
        key: 'letterSpacing',
        label: '字间距',
        property: 'letter-spacing',
      },
      {
        control: 'select',
        key: 'textAlign',
        label: '对齐',
        options: TEXT_ALIGN_OPTIONS,
        property: 'text-align',
        visibleWhen: values => values.display !== 'inline',
      },
    ],
  },
]);
