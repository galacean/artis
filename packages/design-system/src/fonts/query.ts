import { getFontFamilies } from './catalog';
import type { FontFamily, FontMatch, FontQuery } from './types';

const LANGUAGE_SUBSETS: Record<string, readonly string[]> = {
  'zh-cn': ['chinese-simplified'],
  'zh-hans': ['chinese-simplified'],
  'zh-tw': ['chinese-traditional'],
  'zh-hant': ['chinese-traditional'],
  ja: ['japanese'],
  ko: ['korean'],
  en: ['latin'],
};

export function supportsLanguage (font: FontFamily, language?: string): boolean {
  if (!language) {
    return true;
  }

  const normalized = language.toLocaleLowerCase();
  const subsets = LANGUAGE_SUBSETS[normalized] ?? LANGUAGE_SUBSETS[normalized.split('-')[0]];

  return !subsets || subsets.some(subset => font.subsets.includes(subset));
}

/** Search for matching font families based on the specified criteria. */
export function queryFontFamilies (query: FontQuery = {}): FontMatch[] {
  const requiredWeights = Array.from(new Set(query.requiredWeights ?? []));
  const preferredWeights = Array.from(new Set(query.preferredWeights ?? []));
  const preferredRole = query.preferredRole;
  const requestedTags = (query.tags ?? []).map(tag => tag.toLocaleLowerCase());
  const search = query.search?.trim().toLocaleLowerCase();

  return getFontFamilies()
    .filter(
      font =>
        supportsLanguage(font, query.language) &&
        (!search || font.family.toLocaleLowerCase().includes(search)) &&
        (!query.role || font.roles.includes(query.role)) &&
        (!query.categories?.length ||
          query.categories.includes(font.category)) &&
        requiredWeights.every(weight => font.weights.includes(weight)),
    )
    .map(font => {
      const tagScore = font.tags.reduce(
        (score, tag) =>
          requestedTags.some(requested =>
            tag.name.toLocaleLowerCase().includes(requested),
          )
            ? score + tag.weight
            : score,
        0,
      );
      const preferredWeightCount = preferredWeights.filter(weight => font.weights.includes(weight)).length;
      const weightScore = preferredWeights.length
        ? preferredWeightCount / preferredWeights.length * 20
        : 0;
      const exactPreferredRole = preferredRole ? font.roles.includes(preferredRole) : false;
      const displayHeadingFallback = preferredRole === 'heading' && font.roles.includes('display');
      const preferredRoleMatch = preferredRole && (
        exactPreferredRole || displayHeadingFallback
      );
      const roleScore = preferredRoleMatch
        ? exactPreferredRole ? 30 : 15
        : 0;
      const matched = [
        query.language && 'language',
        query.role && `role:${query.role}`,
        requiredWeights.length && 'weights',
        tagScore > 0 && 'tags',
        preferredWeights.length && preferredWeightCount === preferredWeights.length && 'preferred-weights:all',
        preferredWeights.length && preferredWeightCount > 0 && preferredWeightCount < preferredWeights.length && 'preferred-weights:partial',
        preferredRoleMatch && `preferred-role:${exactPreferredRole ? preferredRole : 'display'}`,
      ].filter(Boolean) as string[];

      return { font, score: tagScore + weightScore + roleScore, matched };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.font.popularity ?? Number.MAX_SAFE_INTEGER) -
          (b.font.popularity ?? Number.MAX_SAFE_INTEGER) ||
        a.font.family.localeCompare(b.font.family),
    )
    .slice(0, Math.max(0, query.limit ?? 20));
}
