import snapshot from './catalog-data';
import { CJK_FONT_METADATA } from './cjk-metadata';
import type { FontCatalogInfo, FontFamily, FontRole } from './types';

type SnapshotFont = Omit<FontFamily, 'roles'>;

function rolesFor (category: string): readonly FontRole[] {
  if (category === 'handwriting') {
    return ['display'];
  }
  if (category === 'display') {
    return ['heading', 'display'];
  }
  if (category === 'monospace') {
    return ['body', 'label', 'display', 'mono'];
  }

  return ['body', 'heading', 'label', 'display'];
}

const families = Object.freeze(
  (snapshot.fonts as readonly SnapshotFont[]).map(font => {
    const curated = CJK_FONT_METADATA[font.family];
    const mergedTags = new Map(font.tags.map(tag => [tag.name, tag]));

    curated?.tags.forEach(tag => mergedTags.set(tag.name, tag));

    return Object.freeze({
      ...font,
      subsets: Object.freeze([...font.subsets]),
      weights: Object.freeze([...font.weights]),
      styles: Object.freeze([...font.styles]),
      tags: Object.freeze(Array.from(mergedTags.values(), tag => Object.freeze({ ...tag }))),
      roles: Object.freeze(curated?.roles ?? rolesFor(font.category)),
    });
  },
  ),
);

const byName = new Map(
  families.map(font => [font.family.toLocaleLowerCase(), font]),
);

/** Read information about the built-in font directory. */
export function getFontCatalogInfo (): FontCatalogInfo {
  return Object.freeze({
    schemaVersion: snapshot.schemaVersion,
    generatedAt: snapshot.generatedAt,
    source: snapshot.source,
    tagsAvailable: families.some(font => font.tags.length > 0),
    fontCount: families.length,
    sourceFontCount: snapshot.sourceFontCount ?? families.length,
  });
}

/** Search for a font family by name in the directory. */
export function getFontFamily (family: string): FontFamily | undefined {
  return byName.get(family.trim().toLocaleLowerCase());
}

/** List the available font families in the font directory. */
export function getFontFamilies (): readonly FontFamily[] {
  return families;
}
