import { getFontFamily } from './catalog';

/** Split the CSS font-family list, preserving font names enclosed in quotes that contain commas. */
export function splitFontFamilies (value: string): string[] {
  const families: string[] = [];
  let current = '';
  let quote = '';
  let escaped = false;

  for (const character of value) {
    if (escaped) {
      current += character;
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (quote) {
      if (character === quote) {
        quote = '';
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

  return [...new Set(families)];
}

/** Read the preferred weight of the fallback font stack. Use the generic weight control for system fonts or unknown fonts. */
export function getFontStackWeights (stack: string): readonly number[] | undefined {
  const family = splitFontFamilies(stack)[0];

  return family ? getFontFamily(family)?.weights : undefined;
}
