import type { FontRole, FontTag } from './types';

export type CuratedFontMetadata = {
  roles: readonly FontRole[];
  tags: readonly FontTag[];
}

const tags = (...names: string[]): readonly FontTag[] =>
  names.map((name, index) => ({ name, weight: 100 - index * 5 }));

// Google Fonts supplies general family tags. This reviewed layer only adds
// CJK-specific role suitability and vocabulary not represented by those tags.
export const CJK_FONT_METADATA: Readonly<Record<string, CuratedFontMetadata>> = Object.freeze({
  'Noto Sans SC': { roles: ['body', 'heading', 'label', 'display'], tags: tags('neutral', 'modern', 'readable', 'ui') },
  'Noto Serif SC': { roles: ['body', 'heading', 'display'], tags: tags('editorial', 'traditional', 'readable') },
  'Ma Shan Zheng': { roles: ['display'], tags: tags('expressive', 'handwritten', 'traditional', 'distinctive') },
  'Long Cang': { roles: ['display'], tags: tags('expressive', 'handwritten', 'traditional') },
  'Liu Jian Mao Cao': { roles: ['display'], tags: tags('expressive', 'handwritten', 'traditional') },
  'ZCOOL KuaiLe': { roles: ['heading', 'display'], tags: tags('playful', 'distinctive', 'expressive') },
  'ZCOOL QingKe HuangYou': { roles: ['heading', 'display'], tags: tags('distinctive', 'condensed', 'modern') },
  'ZCOOL XiaoWei': { roles: ['heading', 'display'], tags: tags('editorial', 'traditional', 'distinctive') },
  'Zhi Mang Xing': { roles: ['display'], tags: tags('expressive', 'handwritten', 'distinctive') },
  'WDXL Lubrifont SC': { roles: ['heading', 'display'], tags: tags('playful', 'distinctive', 'expressive') },
  'Noto Sans TC': { roles: ['body', 'heading', 'label', 'display'], tags: tags('neutral', 'modern', 'readable', 'ui') },
  'Noto Serif TC': { roles: ['body', 'heading', 'display'], tags: tags('editorial', 'traditional', 'readable') },
  'LXGW WenKai TC': { roles: ['body', 'heading', 'display'], tags: tags('friendly', 'humanist', 'readable', 'handwritten') },
  'Chiron GoRound TC': { roles: ['body', 'heading', 'label', 'display'], tags: tags('friendly', 'rounded', 'readable', 'modern') },
  'Cactus Classical Serif': { roles: ['heading', 'display'], tags: tags('editorial', 'traditional', 'distinctive') },
});
