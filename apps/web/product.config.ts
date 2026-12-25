import type { ThemeMode } from './shared/product';

const lightTokens = {
  bg: '#ffffff',
  panel: '#fafafa',
  subtle: '#f1f2f2',
  muted: '#e3e5e4',
  border: '#dcdedd',
  borderStrong: '#bdc2c0',
  text: '#494d4b',
  textStrong: '#1f2422',
  textMuted: '#6d7471',
  textSoft: '#69746e',
  primary: '#56d5aa',
  primaryStrong: '#137f60',
  primarySoft: '#e8faf3',
  primaryAction: '#137f60',
  primaryActionHover: '#117657',
  primaryActionText: '#ffffff',
  onStrong: '#ffffff',
  dangerActionText: '#ffffff',
  danger: '#c43a3a',
  dangerSoft: '#fff1f0',
  dangerAction: '#c43a3a',
  dangerActionHover: '#b63333',
  dangerText: '#a73232',
  warning: '#906310',
  warningSoft: '#fff7e3',
  success: '#137b49',
  successSoft: '#edf5f1',
  focus: '#168b68',
  overlay: 'rgba(28, 27, 26, 0.42)',
  overlayLight: 'rgba(255, 255, 255, 0.94)',
  overlaySurface: 'rgba(255, 255, 255, 0.98)',
  tooltipBg: '#191827',
  tooltipText: '#ffffff',
  shadowColor: '24 31 28',
  shadowSm: '0 1px 2px rgb(var(--shadow-color) / 6%), 0 2px 6px rgb(var(--shadow-color) / 4%)',
  shadowMd: '0 4px 12px rgb(var(--shadow-color) / 10%), 0 2px 6px rgb(var(--shadow-color) / 6%)',
  shadowLg: '0 24px 60px rgb(var(--shadow-color) / 16%), 0 8px 20px rgb(var(--shadow-color) / 8%)',
  input: '#ffffff',
  // Canvas colors include the final alpha byte for each use.
  selection: '#137f60ff',
  selectionStrong: '#168b68ff',
  selectionRegionFill: '#137f602b',
  selectionRegionBorder: '#137f60c7',
  textEditFill: '#137f6026',
  textEditHoverFill: '#137f6040',
  frameCreateBorder: '#137f60cc',
  frameCreateFill: '#137f6026',
  frameCreateChildBorder: '#137f6059',
  codeBg: '#f6f8fa',
  codeText: '#24292f',
  codeComment: '#626c77',
  codeKeyword: '#cf222e',
  codeString: '#0a3069',
  codeNumber: '#0550ae',
  codeTitle: '#8250df',
  codeAttr: '#953800',
  codeBuiltIn: '#116329',
  codeMeta: '#0550ae',
  mediaBg: '#f2f3f4',
  mediaCheckerLight: '#ffffff',
  mediaCheckerDark: '#cccccc',
  chatUserBg: '#ededed',
  chatUserText: '#2f3034',
  disabled: '#b8b8c4',
} satisfies Record<string, string>;

export type ProductThemeTokens = typeof lightTokens

const darkTokens: ProductThemeTokens = {
  bg: '#141816', panel: '#1b211e', subtle: '#252d29', muted: '#313c36',
  border: '#35433b', borderStrong: '#60776a',
  text: '#d5ded8', textStrong: '#f0f5f2', textMuted: '#a6b8ad', textSoft: '#95a99c',
  primary: '#56d5aa', primaryStrong: '#7ce5bd', primarySoft: '#153d2d',
  primaryAction: '#137f60', primaryActionHover: '#117657', primaryActionText: '#ffffff',
  onStrong: '#141816', dangerActionText: '#ffffff',
  danger: '#ff9891', dangerSoft: '#442321', dangerAction: '#b63333', dangerActionHover: '#a72c2c', dangerText: '#ffb4ae',
  warning: '#efc36d', warningSoft: '#3b301b', success: '#73d5a1', successSoft: '#1c382a', focus: '#7ce5bd',
  overlay: 'rgba(0, 0, 0, 0.62)', overlayLight: 'rgba(27, 33, 30, 0.94)', overlaySurface: 'rgba(27, 33, 30, 0.98)',
  tooltipBg: '#e6efe9', tooltipText: '#141816', shadowColor: '0 0 0',
  shadowSm: '0 1px 2px rgb(var(--shadow-color) / 24%), 0 2px 6px rgb(var(--shadow-color) / 16%)',
  shadowMd: '0 4px 12px rgb(var(--shadow-color) / 32%), 0 2px 6px rgb(var(--shadow-color) / 24%)',
  shadowLg: '0 24px 60px rgb(var(--shadow-color) / 48%), 0 8px 20px rgb(var(--shadow-color) / 32%)',
  input: '#1b211e',
  selection: '#56d5aaff', selectionStrong: '#7ce5bdff',
  selectionRegionFill: '#56d5aa2b', selectionRegionBorder: '#56d5aac7',
  textEditFill: '#56d5aa26', textEditHoverFill: '#56d5aa40',
  frameCreateBorder: '#56d5aacc', frameCreateFill: '#56d5aa26', frameCreateChildBorder: '#56d5aa59',
  codeBg: '#101511', codeText: '#d5ded8', codeComment: '#95a99c', codeKeyword: '#ff9b9b',
  codeString: '#a6d5ff', codeNumber: '#8bcaff', codeTitle: '#d5b4ff', codeAttr: '#ffbe8c',
  codeBuiltIn: '#8bdfa6', codeMeta: '#8bcaff',
  mediaBg: '#101511', mediaCheckerLight: '#35433b', mediaCheckerDark: '#252d29',
  chatUserBg: '#29362f', chatUserText: '#e2ebe5', disabled: '#63766a',
};

export const themeTokenKeys = Object.keys(lightTokens);

export type ProductConfig = {
  brand: {
    name: string;
    title: string;
    traceTitle: string;
    assets: Record<ThemeMode, { logo: string; mark: string; favicon: string }>;
  };
  theme: {
    defaultMode: ThemeMode;
    fontFamily: string;
    fontStylesheetUrls: string[];
    modes: Record<ThemeMode, ProductThemeTokens>;
    shape: {
      radiusSm: string;
      radius: string;
      radiusLg: string;
      iconSize: string;
      iconButtonSize: string;
      chatWidth: string;
    };
  };
}

export const productConfig: ProductConfig = {
  brand: {
    name: 'Artis', title: 'Artis Agent Studio', traceTitle: 'Artis Agent Studio',
    assets: {
      light: { logo: 'brand/artis-logo.svg', mark: 'brand/artis-mark-light.svg', favicon: 'brand/artis-mark-light.svg' },
      dark: { logo: 'brand/artis-logo-dark.svg', mark: 'brand/artis-mark-dark.svg', favicon: 'brand/artis-mark-dark.svg' },
    },
  },
  theme: {
    defaultMode: 'light',
    fontFamily: 'Manrope, "Noto Sans SC", "PingFang SC", sans-serif',
    fontStylesheetUrls: ['https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Noto+Sans+SC:wght@400;500;600;700&display=swap'],
    modes: { light: lightTokens, dark: darkTokens },
    shape: { radiusSm: '4px', radius: '8px', radiusLg: '12px', iconSize: '14px', iconButtonSize: '30px', chatWidth: '460px' },
  },
};
