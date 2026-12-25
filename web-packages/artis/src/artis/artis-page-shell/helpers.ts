import type { Artis, GizmoConfigOverride, SceneArtis } from '@galacean/artis';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import {
  maskConfig,
  gizmoConfig,
  penConfig,
  shapeConfig,
  spec,
  spriteTextEditConfig,
  selectionPreviewConfig,
} from '@galacean/artis';
import { createDemoCardTypeConfigs } from '@/artis/components/top-bar/card-menu/demo-card-types';
import { registerDesignSystemDemoCardTypes } from '@/ui-design-system/design-system-menu';
import type { SceneViewEditorItem, SceneSourceEditorItem } from '../artis-page-modules';

/** 编辑器和场景模式共用的构造期 Gizmo 偏好。颜色为 0xRRGGBBAA，绘制尺寸为局部世界单位。 */
export const PRODUCT_GIZMO_PREFERENCES: readonly GizmoConfigOverride[] = [
  gizmoConfig(selectionPreviewConfig, { preSelectedColor: 0xFF8800FF }),
  gizmoConfig(spriteTextEditConfig, { editBoxColor: 0x11111133, editBoxLineColor: 0x222222FF }),
  gizmoConfig(maskConfig, { brushColor: 0xFF000080, maskColor: 0xFF000000 }),
  gizmoConfig(shapeConfig, {
    initialFillEnabled: true,
    initialFillColor: 0x93C5FDFF,
    initialStrokeEnabled: true,
    initialStrokeColor: 0x2563EBFF,
    initialStrokeWidth: 0.02,
    rectangleRoundness: 0.1,
    // 矩形使用通用配色，其他图形只覆盖各自的颜色。
    ellipseInitProperty: { fillColor: 0x99F6E4FF, strokeColor: 0x0D9488FF },
    polygonInitProperty: { fillColor: 0xC4B5FDFF, strokeColor: 0x7C3AEDFF },
    starInitProperty: { fillColor: 0xFDE68AFF, strokeColor: 0xD97706FF },
  }),
  gizmoConfig(penConfig, {
    // 省略 initialFillEnabled，开放路径只描边，闭合后启用填充。
    initialFillColor: 0x93C5FD80,
    initialStrokeEnabled: true,
    initialStrokeColor: 0x1E40AFFF,
    initialStrokeWidth: 0.04,
    initialStrokeCap: spec.LineCap.Round,
    initialStrokeJoin: spec.LineJoin.Round,
  }),
];

export function registerEditorDemoCardTypes (artis: Artis, getLanguage: () => DesignSystemUiLanguage): void {
  const configs = createDemoCardTypeConfigs();

  configs.forEach(config => {
    if (artis.htmlCard.registry.has(config.type)) {
      artis.htmlCard.registry.unregister(config.type);
    }
  });
  artis.htmlCard.registry.registerMany(configs);
  registerDesignSystemDemoCardTypes(artis.htmlCard.registry, { getLanguage });
}

/**
 * 主体蒙版示例图（黑白蒙版，白色表示主体部分）：用于 maskConfig.maskImage 示例。
 */
export const SUBJECT_MASK_IMAGE_URL = 'https://mdn.alipayobjects.com/huamei_wspxri/afts/img/A*0bHeQJ62CaoAAAAATTAAAAgAenh5AQ/original';

export type ArtisInstance = Artis | SceneArtis

/**
 * 按元素类型提供资源加载文案，接受 ArtisItemType 值及 image 等业务简称。
 * 创建与换源路径通过 loadingTextForType(type) 读取对应文案。
 */
export const LOADING_TEXT_BY_ELEMENT_TYPE: Record<string, string> = {
  // ArtisItemType 枚举值键（覆盖所有可加载元素类型，按类型展示文案）
  sprite: '图片加载中',
  video: '视频加载中',
  effects: '动效加载中',
  frame: '画板加载中',
  card: '卡片加载中',
  // text/group/generator 本身不挂资源 loading，列默认文案兜底（text 字体预加载可单独显式传）
  text: '字体加载中',
  generator: '资源生成中',
  group: '组合加载中',
  // 业务侧简称别名
  image: '图片加载中',
};

/**
 * 按元素类型取加载文案，类型未命中回退通用「加载中」。
 * @param type ArtisItemType 枚举值或业务简称（'sprite'/'image' 等）
 * @returns 该类型对应的加载文案
 */
export const loadingTextForType = (type: string): string => LOADING_TEXT_BY_ELEMENT_TYPE[type] ?? '加载中';

/** SceneArtis 模式加载的产线场景 URL */
export const SCENE_JSON_URL = 'https://mdn.alipayobjects.com/mars/afts/file/A*VXMIS4nMuFkAAAAARuAAAAgAelB4AQ';

/** 按宿主处理 text.input 的方式，把回调字体与新文本组装成动态子集字体地址。 */
export function buildFontFamilyCallbackUrl (fontFamily: string, text: string): string {
  const params = new URLSearchParams({
    bizType: 'common',
    fontFamily,
    text,
  });

  return `https://gw.alipayobjects.com/hrn/font?${params.toString()}`;
}

let _editorKeySeed = 0;
const nextEditorKey = (): string => `k${++_editorKeySeed}`;

export const makeView = (): SceneViewEditorItem => ({
  key: nextEditorKey(),
  viewSize: [750, 1334],
  safeArea: [0, 0, 0, 0],
  direction: 'y',
  tick: 0,
});

export const makeSource = (url = ''): SceneSourceEditorItem => ({ id: `src-${nextEditorKey()}`, url, views: [] });

/**
 * 以 <a download> 触发浏览器下载，落下载文件夹（浏览器无法直写桌面路径）。
 * @param dataUrl 图片 dataURL
 * @param filename 下载文件名
 */
export function triggerDownload (dataUrl: string, filename: string): void {
  const a = document.createElement('a');

  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * 本地图片文件 → base64 dataURL。
 * 用 FileReader.readAsDataURL：得到 `data:image/...;base64,...` 字符串，
 * 可直接作为 sprite 的 property.image（Texture.fromImage 对 dataURL 透明支持），
 * 且图层持久化时保存的是 base64 而非本地路径/blob URL（blob URL 刷新即失效）。
 */
export function fileToDataURL (file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('FileReader 读取失败'));
    reader.readAsDataURL(file);
  });
}

/** 从图片 dataURL 读取原始像素尺寸，供创建前的初始落位计算使用。 */
export function getImageSize (dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.onload = () => {
      if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
        reject(new Error('无法读取图片尺寸'));

        return;
      }
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => reject(new Error('图片解码失败'));
    image.src = dataUrl;
  });
}

/**
 * 本地视频文件 → blob URL。
 * 视频用 base64 过大（百 MB 级），故走 URL.createObjectURL 临时引用；
 * Texture.fromVideo 对 blob URL 透明支持。3s 内换源时长足够，blob URL 不会过期。
 */
export function fileToBlobURL (file: File): string {
  return URL.createObjectURL(file);
}
