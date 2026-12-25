import { ItemCreateType, spec } from '@galacean/artis';
import type { CreateMenuIconKind, FeatureModuleTab } from './types';

/**
 * 属性面板：property key → 中文标签。
 * 文本类（text/fontFamily/fontWeight/fontStyle/textAlign/lineHeight/letterSpacing/
 * color/outlineColor/outlineWidth/outlineEnabled）全部经 item.updateProperty 下发，
 * 同步到 Player TextComponent 且支持 undo/redo（见 item-update-property-command 的 TEXT_PROPERTIES）。
 */
export const PROPERTY_FIELD_LABELS: Record<string, string> = {
  // 元素
  name: '名称',
  // 公共变换
  width: '宽', height: '高', rotation: '旋转(°)',
  positionX: 'X', positionY: 'Y', scaleX: '缩放X', scaleY: '缩放Y',
  // 文本
  text: '文本', fontSize: '字号', fontFamily: '字体', fontUrl: '字体地址',
  fontWeight: '字重', fontStyle: '样式', textAlign: '对齐',
  lineHeight: '行高', letterSpacing: '字距',
  color: '文字颜色', outlineColor: '描边颜色',
  outlineWidth: '描边宽', outlineEnabled: '描边',
  textVerticalAlign: '垂直对齐', textOverflow: '溢出处理',
  wrapEnabled: '自动换行', autoResize: '文本框尺寸',
  underline: '全文下划线', underlineLineStyle: '下划线线型',
  underlineThickness: '下划线粗细', underlineOffset: '下划线偏移',
  underlineColor: '下划线颜色', underlineSkipInk: '避让字形',
  // 图片/视频资源
  image: '图片地址', videoUrl: '视频地址', effects: '动效地址',
  sizeMode: '尺寸模式', loadingTipText: '加载文案',
  // 视频播放
  muted: '静音', transparent: '透明视频', playbackRate: '倍速', volume: '音量',
  // 生成器
  generatorType: '生成器类型',
  // 动效
  autoFit: '自适应大小',
  // 画板
  layoutMode: '布局模式',
  // 结构（只读展示）
  children: '子元素',
};

/** 标量数值属性：下发时转 Number。 */
export const PROPERTY_NUMERIC_FIELDS = new Set([
  'width', 'height', 'rotation',
  'fontSize', 'lineHeight', 'letterSpacing', 'outlineWidth', 'textAlign',
  'textVerticalAlign', 'textOverflow', 'autoResize',
  'playbackRate', 'volume',
]);

/** 布尔属性：下发时转 boolean。 */
export const PROPERTY_BOOLEAN_FIELDS = new Set([
  'outlineEnabled', 'muted', 'transparent', 'autoFit', 'wrapEnabled', 'underline',
]);

export const UNDERLINE_STYLE_FIELDS = {
  underlineLineStyle: 'style',
  underlineThickness: 'thickness',
  underlineOffset: 'offset',
  underlineColor: 'color',
  underlineSkipInk: 'skipInk',
} as const;

export const PROPERTY_FIELD_PLACEHOLDERS: Record<string, string> = {
  underlineThickness: '自动，可填 px 或 %',
  underlineOffset: '自动，可填 px 或 %',
};

/** editProps key → 实际 propertyKey 映射（key 与属性名不一致时）。 */
export const PROPERTY_KEY_MAP: Record<string, string> = {
  positionX: 'position', positionY: 'position',
  scaleX: 'scale', scaleY: 'scale',
  videoUrl: 'video',
};

/** 属性面板：枚举字段的可选值（render 用 <select> 替代纯文本输入，避免手敲枚举错值）。 */
export const PROPERTY_FIELD_OPTIONS: Record<string, { value: string; label: string }[]> = {
  // spec.TextWeight: normal / bold / lighter
  fontWeight: [
    { value: 'normal', label: '正常(normal)' },
    { value: 'bold', label: '粗体(bold)' },
    { value: 'lighter', label: '瘦体(lighter)' },
  ],
  // spec.FontStyle: normal / italic / oblique
  fontStyle: [
    { value: 'normal', label: '正常(normal)' },
    { value: 'italic', label: '斜体(italic)' },
    { value: 'oblique', label: '倾斜(oblique)' },
  ],
  // spec.TextAlignment: 0=left / 1=middle / 2=right
  textAlign: [
    { value: '0', label: '左对齐' },
    { value: '1', label: '居中' },
    { value: '2', label: '右对齐' },
  ],
  textVerticalAlign: [
    { value: String(spec.TextVerticalAlign.top), label: '顶部' },
    { value: String(spec.TextVerticalAlign.middle), label: '居中' },
    { value: String(spec.TextVerticalAlign.bottom), label: '底部' },
  ],
  textOverflow: [
    { value: String(spec.TextOverflow.visible), label: '显示溢出' },
    { value: String(spec.TextOverflow.display), label: '缩放适应' },
    { value: String(spec.TextOverflow.clip), label: '裁切' },
    { value: String(spec.TextOverflow.ellipsis), label: '省略号' },
  ],
  autoResize: [
    { value: String(spec.TextSizeMode.autoWidth), label: '自动宽度' },
    { value: String(spec.TextSizeMode.autoHeight), label: '自动高度' },
    { value: String(spec.TextSizeMode.fixed), label: '固定宽高' },
  ],
  underlineLineStyle: [
    { value: 'solid', label: '实线' },
    { value: 'dotted', label: '点线' },
    { value: 'wavy', label: '波浪线' },
  ],
  // 布尔字段统一开关
  wrapEnabled: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  underline: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  underlineSkipInk: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  outlineEnabled: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  muted: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  transparent: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  autoFit: [{ value: 'false', label: '关' }, { value: 'true', label: '开' }],
  // 尺寸模式
  sizeMode: [
    { value: 'fixed', label: '固定(fixed)' },
    { value: 'auto', label: '自适应(auto)' },
  ],
  // 生成器类型
  generatorType: [
    { value: 'image', label: '图片(image)' },
    { value: 'video', label: '视频(video)' },
  ],
  // 画板布局模式
  layoutMode: [
    { value: 'free', label: '自由(free)' },
    { value: 'auto', label: '自动(auto)' },
  ],
};

/** Gizmo 交互轮次使用的颜色。 */
export const PHASE_COLORS = ['#0d99ff', '#7c3aed', '#db2777', '#059669', '#d97706', '#4f46e5'] as const;

export const EDITOR_FEATURE_MODULE_TABS: readonly FeatureModuleTab[] = [
  { id: 'properties', label: '属性' },
  { id: 'create', label: '创建' },
  { id: 'cards', label: '卡片' },
  { id: 'resources', label: '资源' },
  { id: 'loading', label: '加载' },
  { id: 'diagnostics', label: '诊断' },
];

export const SCENE_FEATURE_MODULE_TABS: readonly FeatureModuleTab[] = [
  { id: 'scene', label: '场景' },
  { id: 'properties', label: '属性' },
  { id: 'create', label: '创建' },
  { id: 'resources', label: '资源' },
  { id: 'loading', label: '加载' },
  { id: 'diagnostics', label: '诊断' },
];

export function getCreateToolIconKind (type: ItemCreateType): CreateMenuIconKind {
  switch (type) {
    case ItemCreateType.TEXT:
      return 'text';
    case ItemCreateType.RICH_TEXT:
      return 'richtext';
    case ItemCreateType.IMAGE_GENERATOR:
      return 'image';
    case ItemCreateType.VIDEO_GENERATOR:
      return 'video';
    case ItemCreateType.FRAME:
    default:
      return 'frame';
  }
}

export const SHAPE_TOOLS = [
  { type: 'star', label: '星形' },
  { type: 'rect', label: '矩形' },
  { type: 'ellipse', label: '椭圆' },
  { type: 'polygon', label: '多边形' },
] as const;
