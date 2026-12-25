import { createFontStack, createWebFontLoadPlan, queryFontFamilies } from './fonts';
import { typographyRoleCandidateScores } from './typography-role-profiles';
import type { FontCategory, FontRole } from './fonts';
import type {
  DesignMdFontRole,
  DesignMdResolvedTypography,
  DesignMdTypographyConstraints,
  DesignMdTypographyExpression,
  DesignMdTypographyFamilyPreference,
  DesignMdTypographyReading,
  DesignMdTypographyTone,
} from './types';

/** The font role and reading preference used when no custom layout strategy is applied. */
export const DEFAULT_TYPOGRAPHY_PROFILE: DesignMdTypographyConstraints & { language: 'zh-CN' } = {
  tone: 'neutral',
  expression: 'restrained',
  reading: 'interface',
  language: 'zh-CN',
  familyPreference: 'auto',
};

const TONE_TAGS: Record<DesignMdTypographyTone, readonly string[]> = {
  neutral: ['calm', 'neutral', 'readable'],
  professional: ['business', 'competent', 'professional'],
  warm: ['sincere', 'friendly', 'humanist'],
  playful: ['playful', 'happy', 'cute'],
  bold: ['loud', 'active', 'distinctive'],
  vintage: ['vintage', 'traditional', 'sophisticated'],
  futuristic: ['futuristic', 'innovative', 'techno'],
};

const EXPRESSION_TAGS: Record<DesignMdTypographyExpression, readonly string[]> = {
  restrained: ['calm', 'readable'],
  balanced: ['competent', 'sincere'],
  distinctive: ['distinctive', 'expressive', 'artistic'],
};

function categoriesFor (
  role: DesignMdFontRole,
  preference: DesignMdTypographyFamilyPreference,
  reading: DesignMdTypographyReading,
): FontCategory[] {
  if (role === 'label') {
    return preference === 'mono' ? ['monospace', 'sans-serif'] : ['sans-serif'];
  }
  if (role === 'body') {
    if (preference === 'serif') {
      return ['serif', 'sans-serif'];
    }
    if (preference === 'mono') {
      return ['monospace', 'sans-serif'];
    }

    return reading === 'long-form' ? ['serif', 'sans-serif'] : ['sans-serif', 'serif'];
  }
  if (preference === 'sans') {
    return ['sans-serif'];
  }
  if (preference === 'serif') {
    return ['serif'];
  }
  if (preference === 'display') {
    return ['display', 'handwriting', 'sans-serif', 'serif'];
  }
  if (preference === 'handwriting') {
    return ['handwriting'];
  }
  if (preference === 'mono') {
    return ['monospace', 'sans-serif'];
  }

  return reading === 'long-form' ? ['serif', 'sans-serif'] : ['sans-serif', 'serif', 'display', 'handwriting', 'monospace'];
}

function catalogRole (role: DesignMdFontRole): FontRole {
  return role === 'headline' ? 'heading' : role;
}

function fallbackFamily (role: DesignMdFontRole, language: string): string {
  if (language === 'zh-CN') {
    return role === 'headline' ? 'Noto Serif SC' : 'Noto Sans SC';
  }

  return role === 'headline' ? 'Roboto Slab' : 'Roboto';
}

function chooseFamily (
  role: DesignMdFontRole,
  constraints: DesignMdTypographyConstraints & { language: 'zh-CN' | 'latin' },
): string {
  const tags = [...TONE_TAGS[constraints.tone], ...EXPRESSION_TAGS[constraints.expression]];
  const roleCandidateScores = typographyRoleCandidateScores(constraints, role);
  const matches = queryFontFamilies({
    language: constraints.language === 'latin' ? 'en' : constraints.language,
    ...(role === 'headline'
      ? { preferredRole: catalogRole(role) }
      : { role: catalogRole(role) }),
    categories: categoriesFor(role, constraints.familyPreference ?? 'auto', constraints.reading),
    tags,
    requiredWeights: [400],
    preferredWeights: role === 'headline' ? [400, 600, 700] : [400, 700],
    limit: 500,
  });
  const categoryOrder = categoriesFor(role, constraints.familyPreference ?? 'auto', constraints.reading);
  const ranked = [...matches].sort((left, right) => (
    (roleCandidateScores.get(right.font.family) ?? 0) - (roleCandidateScores.get(left.font.family) ?? 0) ||
    right.score - left.score ||
    categoryOrder.indexOf(left.font.category) - categoryOrder.indexOf(right.font.category) ||
    (left.font.popularity ?? Number.MAX_SAFE_INTEGER) - (right.font.popularity ?? Number.MAX_SAFE_INTEGER)
  ));

  return ranked[0]?.font.family ?? fallbackFamily(role, constraints.language);
}

/** Convert the layout preference to font selection constraints. */
export function resolveTypographyConstraints (
  input: Partial<DesignMdTypographyConstraints> = {},
): DesignMdResolvedTypography {
  const constraints = {
    ...DEFAULT_TYPOGRAPHY_PROFILE,
    ...input,
    language: input.language ?? DEFAULT_TYPOGRAPHY_PROFILE.language,
    familyPreference: input.familyPreference ?? DEFAULT_TYPOGRAPHY_PROFILE.familyPreference,
  };
  const selections = Object.fromEntries(
    (['headline', 'body', 'label'] as const).map(role => [role, chooseFamily(role, constraints)]),
  ) as Record<DesignMdFontRole, string>;
  const font = Object.fromEntries(
    (Object.entries(selections) as [DesignMdFontRole, string][]).map(([role, family]) => [
      role,
      createFontStack({ family, language: constraints.language === 'latin' ? 'en' : constraints.language }).join(', '),
    ]),
  ) as DesignMdResolvedTypography['font'];
  const fontLoadPlan = createWebFontLoadPlan(
    (Object.entries(selections) as [DesignMdFontRole, string][]).map(([role, family]) => ({
      family,
      role: catalogRole(role),
      weights: role === 'headline' ? [400, 600, 700] : [400, 700],
    })),
  );

  return { constraints, selections, font, fontLoadPlan };
}
