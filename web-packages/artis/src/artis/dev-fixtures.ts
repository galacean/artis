/**
 * Artis 演示页新增、切换图片、视频和动效时使用的素材。
 * 图片和视频作为 WebGL 纹理加载，URL 需要同源或允许跨域读取。
 * 每类至少配置两个素材可验证切换行为；动效素材使用 JSONScene 文件地址。
 */
export interface Fixture {
  /** 展示用标签(手测页 / 调试用) */
  label: string;
  /** 资源地址 */
  url: string;
  /** 备注(可选:尺寸 / 时长 / 来源 / 是否带 alpha) */
  note?: string;
}

/** 图片素材(SPRITE 贴图) */
export const IMAGE_FIXTURES: Fixture[] = [
  { label: '图片 1', url: 'https://mdn.alipayobjects.com/huamei_wspxri/afts/img/A*dtf6TIsZFbkAAAAAReAAAAgAenh5AQ/original', note: '默认 · 待替换' },
  { label: '图片 2', url: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*uz8ERJy3DN4AAAAAgGAAAAgAev-aAQ/original', note: '默认 · 待替换' },
  // { label: '图片 3', url: '', note: '新增条目示例' },
];

/** 帧动画素材，使用 1080 × 1080 的雪碧图。 */
export const FRAME_ANIMATION_FIXTURE = {
  width: 216,
  height: 216,
  image: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*z_uhQ5-h2O4AAAAAUwAAAAgAev-aAQ/original',
  frameAnimation: { row: 5, col: 5, total: 23, duration: 1, animate: true, loop: true },
};

/** 视频素材(VIDEO) */
export const VIDEO_FIXTURES: Fixture[] = [
  { label: '视频 1', url: 'https://gw.alipayobjects.com/v/shimmer/afts/video/Ud9-Qpe19oEAAAAASvAAAAgAeoLnAQBr', note: '默认 · 待替换' },
  { label: '视频 2', url: 'https://mdn.alipayobjects.com/huamei_wspxri/afts/file/A*5WlzS6qSgu0AAAAAgGAAAAgAenh5AQ', note: '默认 · 待替换' },
];

/** 动效素材(EFFECTS · JSONScene / 动效文件) */
export const EFFECT_FIXTURES: Fixture[] = [
  { label: '动效 1', url: 'https://mdn.alipayobjects.com/mars/afts/file/A*sipBT7hBLs0AAAAARCAAAAgAelB4AQ', note: '默认 · 待替换' },
  { label: '动效 2', url: 'https://mdn.alipayobjects.com/mars/afts/file/A*qYTvQKz22yoAAAAAQ2AAAAgAelB4AQ', note: '默认 · 待替换' },
  // 下面几条占位,填入你的动效文件地址后即生效(创建/切换菜单会自动列出非空项)
  { label: '动效 3', url: 'https://mdn.alipayobjects.com/mars/afts/file/A*n8daTKYv_iwAAAAARUAAAAgAelB4AQ', note: '默认 · 待替换' },
  { label: '动效 4', url: 'https://mdn.alipayobjects.com/mars/afts/file/A*VXMIS4nMuFkAAAAARuAAAAgAelB4AQ', note: '默认 · 待替换' },
  { label: '动效 5', url: 'https://mdn.alipayobjects.com/mars/afts/file/A*x3E4TqkbFRUAAAAAQFAAAAgAelB4AQ', note: '默认 · 待替换' },
];

/**
 * 取与当前不同的下一个可用素材(用于「切换」)。
 * 跳过空 url;全部为空或仅一个时返回首个可用项(可能为 '')。
 */
export function nextFixture (list: Fixture[], currentUrl?: string): string {
  const usable = list.filter(f => f.url);

  if (!usable.length) {
    return '';
  }
  const found = usable.find(f => f.url !== currentUrl);

  return (found ?? usable[0]).url;
}

/** 取首个可用素材(用于「新增」元素时给默认源) */
export function firstFixture (list: Fixture[]): string {
  return list.find(f => f.url)?.url ?? '';
}
