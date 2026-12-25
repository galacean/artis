import { createWebFontLoadPlan } from './load-plan';
import type { FontRole, FontSelection, WebFontLoadPlan } from './types';

type JsonRecord = Record<string, unknown>

function isRecord (value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function splitFontFamilyList (value: string): string[] {
  const families: string[] = [];
  let current = '';
  let quote: string | undefined;

  for (const character of value) {
    if (quote) {
      if (character === quote) {
        quote = undefined;
      } else {
        current += character;
      }
    } else if (character === '"' || character === '\'') {
      quote = character;
    } else if (character === ',') {
      if (current.trim()) {
        families.push(current.trim());
      }
      current = '';
    } else {
      current += character;
    }
  }

  if (current.trim()) {
    families.push(current.trim());
  }

  return families;
}

function fontRoleForKey (key: string): FontRole {
  if (/display/i.test(key)) {
    return 'display';
  }
  if (/headline|heading|title/i.test(key)) {
    return 'heading';
  }
  if (/label|caption|button/i.test(key)) {
    return 'label';
  }
  if (/mono|code/i.test(key)) {
    return 'mono';
  }

  return 'body';
}

function weightsForRole (role: FontRole): number[] {
  return role === 'heading' || role === 'display'
    ? [400, 600, 700]
    : [400, 700];
}

function selectionsFromFontFamilyRecord (value: unknown): FontSelection[] {
  if (!isRecord(value)) {
    return [];
  }

  return Object.entries(value).flatMap(([key, rawValue]) => {
    const role = fontRoleForKey(key);
    const values = Array.isArray(rawValue) ? rawValue : [rawValue];

    return values
      .filter((entry): entry is string => typeof entry === 'string')
      .flatMap(splitFontFamilyList)
      .map(family => ({
        family,
        role,
        styles: ['normal'],
        weights: weightsForRole(role),
      }));
  });
}

/** Extract the Web font loading plan from the Tailwind CSS typography configuration. */
export function createTailwindFontLoadPlan (tailwindConfig: unknown): WebFontLoadPlan {
  const theme = isRecord(tailwindConfig) && isRecord(tailwindConfig.theme)
    ? tailwindConfig.theme
    : {};
  const extend = isRecord(theme.extend) ? theme.extend : {};

  return createWebFontLoadPlan([
    ...selectionsFromFontFamilyRecord(theme.fontFamily),
    ...selectionsFromFontFamilyRecord(extend.fontFamily),
  ]);
}
