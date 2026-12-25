import type {
  DesignMdFontRole,
  DesignMdTypographyConstraints,
  DesignMdTypographyExpression,
  DesignMdTypographyFamilyPreference,
  DesignMdTypographyReading,
  DesignMdTypographyTone,
} from './types';

type RoleCandidates = Record<DesignMdFontRole, readonly string[]>;
type DimensionCandidates<Value extends string> = Record<Value, RoleCandidates>;

/** Set the matching preferences for the font role in a specific language. */
export type TypographyLanguageRoleProfile = {
  tone: DimensionCandidates<DesignMdTypographyTone>;
  expression: DimensionCandidates<DesignMdTypographyExpression>;
  reading: DimensionCandidates<DesignMdTypographyReading>;
  familyPreference: DimensionCandidates<DesignMdTypographyFamilyPreference>;
}

const roles = (headline: readonly string[], body: readonly string[], label: readonly string[]): RoleCandidates => ({
  headline,
  body,
  label,
});

const zhSans = ['Noto Sans SC'] as const;
const zhSerif = ['Noto Serif SC', 'Noto Sans SC'] as const;
const zhEditorial = ['Noto Serif SC', 'ZCOOL XiaoWei', 'Noto Sans SC'] as const;
const zhPlayful = ['ZCOOL KuaiLe', 'WDXL Lubrifont SC', 'Noto Sans SC'] as const;
const zhBold = ['WDXL Lubrifont SC', 'ZCOOL KuaiLe', 'ZCOOL QingKe HuangYou', 'Noto Sans SC'] as const;
const zhFuturistic = ['ZCOOL QingKe HuangYou', 'WDXL Lubrifont SC', 'Noto Sans SC'] as const;
const zhHandwriting = ['Ma Shan Zheng', 'Long Cang', 'Zhi Mang Xing', 'Liu Jian Mao Cao'] as const;

const latinSans = ['Source Sans 3', 'IBM Plex Sans', 'Archivo', 'Roboto'] as const;
const latinSerif = ['Source Serif 4', 'Merriweather', 'Playfair Display'] as const;
const latinDisplay = ['Bangers', 'Abril Fatface', 'Alfa Slab One', 'Archivo'] as const;
const latinPlayful = ['Bangers', 'Boogaloo', 'Poppins', 'Source Sans 3'] as const;
const latinMono = ['JetBrains Mono', 'Source Code Pro'] as const;
const latinHandwriting = ['Dancing Script', 'Pacifico', 'Great Vibes', 'Ballet'] as const;

/** @hidden */
export const TYPOGRAPHY_LANGUAGE_ROLE_PROFILES: Readonly<Record<'zh-CN' | 'latin', TypographyLanguageRoleProfile>> = {
  'zh-CN': {
    tone: {
      neutral: roles(zhSans, zhSans, zhSans),
      professional: roles(['Noto Sans SC', 'Noto Serif SC'], zhSans, zhSans),
      warm: roles(['ZCOOL XiaoWei', 'Ma Shan Zheng', 'Noto Serif SC', 'Noto Sans SC'], zhSerif, zhSans),
      playful: roles(zhPlayful, zhSans, zhSans),
      bold: roles(zhBold, zhSans, zhSans),
      vintage: roles(zhEditorial, zhSerif, zhSans),
      futuristic: roles(zhFuturistic, zhSans, zhSans),
    },
    expression: {
      restrained: roles(['Noto Sans SC', 'Noto Serif SC'], zhSans, zhSans),
      balanced: roles(['Noto Sans SC', 'Noto Serif SC', 'ZCOOL XiaoWei'], ['Noto Sans SC', 'Noto Serif SC'], zhSans),
      distinctive: roles(['WDXL Lubrifont SC', 'ZCOOL KuaiLe', 'Ma Shan Zheng', 'ZCOOL QingKe HuangYou', 'ZCOOL XiaoWei'], zhSans, zhSans),
    },
    reading: {
      interface: roles(['Noto Sans SC', 'ZCOOL QingKe HuangYou'], zhSans, zhSans),
      'long-form': roles(zhEditorial, zhSerif, zhSans),
      display: roles([...zhPlayful, ...zhBold, ...zhHandwriting], zhSans, zhSans),
    },
    familyPreference: {
      auto: roles(['Noto Sans SC', 'Noto Serif SC', 'ZCOOL XiaoWei'], zhSans, zhSans),
      sans: roles(['ZCOOL XiaoWei', 'Noto Sans SC', 'ZCOOL QingKe HuangYou', 'ZCOOL KuaiLe'], zhSans, zhSans),
      serif: roles(zhEditorial, zhSerif, zhSans),
      display: roles([...zhPlayful, ...zhBold], zhSans, zhSans),
      mono: roles(zhSans, zhSans, zhSans),
      handwriting: roles(zhHandwriting, zhSans, zhSans),
    },
  },
  latin: {
    tone: {
      neutral: roles(latinSans, latinSans, latinSans),
      professional: roles(['IBM Plex Sans', 'Archivo', 'Source Sans 3'], latinSans, latinSans),
      warm: roles(['Merriweather', 'Dancing Script', 'Source Serif 4', 'Poppins'], ['Source Serif 4', 'Merriweather', 'Source Sans 3'], latinSans),
      playful: roles(latinPlayful, latinSans, ['Poppins', 'Source Sans 3', 'Archivo']),
      bold: roles(latinDisplay, ['Archivo', 'IBM Plex Sans', 'Source Sans 3'], ['Archivo', 'IBM Plex Sans']),
      vintage: roles(['Playfair Display', 'Abril Fatface', 'Source Serif 4'], latinSerif, latinSans),
      futuristic: roles(['Audiowide', 'Anta', 'IBM Plex Sans'], ['IBM Plex Sans', 'Source Sans 3'], ['IBM Plex Sans', 'Archivo']),
    },
    expression: {
      restrained: roles(latinSans, latinSans, latinSans),
      balanced: roles(['IBM Plex Sans', 'Source Serif 4', 'Source Sans 3'], ['Source Sans 3', 'Source Serif 4', 'IBM Plex Sans'], latinSans),
      distinctive: roles(['Audiowide', ...latinDisplay, ...latinPlayful, ...latinHandwriting], latinSans, ['Archivo', 'Poppins', 'Source Sans 3']),
    },
    reading: {
      interface: roles(['Audiowide', ...latinSans], latinSans, latinSans),
      'long-form': roles(latinSerif, latinSerif, latinSans),
      display: roles([...latinDisplay, ...latinHandwriting], latinSans, latinSans),
    },
    familyPreference: {
      auto: roles([...latinSans, ...latinSerif], latinSans, latinSans),
      sans: roles(latinSans, latinSans, latinSans),
      serif: roles(latinSerif, latinSerif, latinSans),
      display: roles(latinDisplay, latinSans, latinSans),
      mono: roles(latinMono, latinMono, latinMono),
      handwriting: roles(latinHandwriting, latinSans, latinSans),
    },
  },
};

const DIMENSION_WEIGHTS = {
  tone: 60,
  expression: 35,
  reading: 30,
  familyPreference: 25,
} as const;

/** @hidden */
export function typographyRoleCandidateScores (
  constraints: DesignMdTypographyConstraints & { language: 'zh-CN' | 'latin' },
  role: DesignMdFontRole,
): ReadonlyMap<string, number> {
  const profile = TYPOGRAPHY_LANGUAGE_ROLE_PROFILES[constraints.language];
  const scores = new Map<string, number>();
  const dimensions = [
    ['tone', constraints.tone],
    ['expression', constraints.expression],
    ['reading', constraints.reading],
    ['familyPreference', constraints.familyPreference ?? 'auto'],
  ] as const;

  for (const [dimension, value] of dimensions) {
    const candidates = Array.from(new Set((profile[dimension] as Record<string, RoleCandidates>)[value][role]));

    candidates.forEach((family, index) => {
      const rankMultiplier = [1, 0.65, 0.4, 0.25][index] ?? 0.15;

      scores.set(family, (scores.get(family) ?? 0) + DIMENSION_WEIGHTS[dimension] * rankMultiplier);
    });
  }

  return scores;
}
