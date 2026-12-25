import type { StaticTranslationKey } from '../../shared/i18n';
/**
 * Available fonts for the text toolbar.
 *
 * - Open-source woff2 fonts are hosted on unpkg (see \@fontsource/*) with `Access-Control-Allow-Origin: *` for direct FontFace API loading;
 * - Alimama ShuHeiTi is downloaded locally at public/fonts/AlimamaShuHeiTi-Bold.ttf;
 * - sans-serif / serif / monospace system fonts remain available without loading files.
 *
 * Only the Alimama font remains in public/fonts/ (~1.3 MB in one file); other open-source fonts
 * load on demand from unpkg. If network access becomes restricted, download the relevant fonts to
 * public/fonts/ and point their fontUrl to local paths.
 */

export type TextFontInfo = {
  /** Family name passed to Artis item.setFontFamily. */
  fontFamily: string;
  /** Display name in the toolbar dropdown. */
  labelKey: StaticTranslationKey;
  /** Remote font file URL; an empty string denotes a built-in system font requiring no load. */
  fontURL?: string;
  /** Font weight: normal/bold; provides style hints in the toolbar. */
  fontWeight?: string;
}

const systemFonts: TextFontInfo[] = [
  { fontFamily: 'sans-serif', labelKey: 'canvas:textFonts.systemFont', fontURL: '', fontWeight: 'normal' },
  { fontFamily: 'serif', labelKey: 'canvas:textFonts.systemSerif', fontURL: '', fontWeight: 'normal' },
  { fontFamily: 'monospace', labelKey: 'canvas:textFonts.monowidthFontSiyuanBlackBody', fontURL: '', fontWeight: 'normal' },
];

const bundledFonts: TextFontInfo[] = [
  {
    fontFamily: 'Noto Sans SC',
    labelKey: 'canvas:textFonts.siyuanBlackBody',
    fontURL: 'https://unpkg.com/@fontsource/noto-sans-sc@4.5.0/files/noto-sans-sc-chinese-simplified-400-normal.woff2',
    fontWeight: 'normal',
  },
  {
    fontFamily: 'Noto Sans SC Bold',
    labelKey: 'canvas:textFonts.siyuanBlackBodyBold',
    fontURL: 'https://unpkg.com/@fontsource/noto-sans-sc@4.5.0/files/noto-sans-sc-chinese-simplified-700-normal.woff2',
    fontWeight: 'bold',
  },
  {
    fontFamily: 'Noto Serif SC',
    labelKey: 'canvas:textFonts.siyuanSongDynasty',
    fontURL: 'https://unpkg.com/@fontsource/noto-serif-sc@4.5.7/files/noto-serif-sc-chinese-simplified-400-normal.woff2',
    fontWeight: 'normal',
  },
  {
    fontFamily: 'ZCOOL QingKe HuangYou',
    labelKey: 'canvas:textFonts.zhankuqingkeButterBody',
    fontURL: 'https://unpkg.com/@fontsource/zcool-qingke-huangyou@4.5.4/files/zcool-qingke-huangyou-chinese-simplified-400-normal.woff2',
    fontWeight: 'normal',
  },
  {
    fontFamily: 'Long Cang',
    labelKey: 'canvas:textFonts.longTibetanBody',
    fontURL: 'https://unpkg.com/@fontsource/long-cang@4.5.1/files/long-cang-chinese-simplified-400-normal.woff2',
    fontWeight: 'normal',
  },
  {
    fontFamily: 'Ma Shan Zheng',
    labelKey: 'canvas:textFonts.maShanzhengSCalligraphyStyle',
    fontURL: 'https://unpkg.com/@fontsource/ma-shan-zheng@4.5.2/files/ma-shan-zheng-chinese-simplified-400-normal.woff2',
    fontWeight: 'normal',
  },
  {
    fontFamily: 'AlimamaShuHeiTi-Bold',
    labelKey: 'canvas:textFonts.alimamaCountsBlackBodies',
    // The complete font is stored at public/fonts/AlimamaShuHeiTi-Bold.ttf;
    // Artis loads it with FontFace in the same way as an unpkg URL.
    fontURL: './fonts/AlimamaShuHeiTi-Bold.ttf',
    fontWeight: 'bold',
  },
];

/** All available fonts, with system fonts first for quick choices requiring no downloads. */
export const TEXT_FONTS: TextFontInfo[] = [...systemFonts, ...bundledFonts];

/** Look up Table by fontFamily; return undefined if absent. */
export function findFont (fontFamily: string): TextFontInfo | undefined {
  return TEXT_FONTS.find(font => font.fontFamily === fontFamily);
}

/** FontFace instances already loaded in browser memory, to avoid duplicate loads. */
const loadedFontFaces = new Set<string>();

/**
 * Preload a font into Document asynchronously through FontFaceSet;
 * once loaded, ContentDOM renders with the font, and the canvas TextComponent
 * applies it through the Artis synchronized item's fontFamily.
 *
 * System fonts need no loading and resolve immediately.
 */
export async function preloadFont (info: TextFontInfo): Promise<void> {
  if (!info.fontURL) {
    return;
  }
  if (loadedFontFaces.has(info.fontURL)) {
    return;
  }

  try {
    const fontFace = new FontFace(info.fontFamily, `url("${info.fontURL}")`);

    await fontFace.load();
    document.fonts.add(fontFace);
    loadedFontFaces.add(info.fontURL);
  } catch (error) {
    console.error(`[text-fonts] preloadFont fail: ${info.fontFamily}`, info.fontURL, error);
  }
}
