import { getFontFamily } from './catalog';
import { supportsLanguage } from './query';
import type {
  FontSelection,
  FontValidationError,
  FontValidationResult,
} from './types';

/** Check the availability of the selected font and its weight, style. */
export function validateFontSelection (
  input: FontSelection | readonly FontSelection[],
): FontValidationResult {
  const errors: FontValidationError[] = [];
  const selections = (Array.isArray(input) ? input : [input]) as readonly FontSelection[];

  selections.forEach((selection, selectionIndex) => {
    const font = getFontFamily(selection.family);
    const add = (code: FontValidationError['code'], message: string) => errors.push({ code, message, family: selection.family, selectionIndex });

    if (!font) {
      add(
        'FONT_NOT_FOUND',
        `Font family "${selection.family}" was not found in the catalog.`,
      );

      return;
    }

    if (!supportsLanguage(font, selection.language)) {
      add(
        'LANGUAGE_NOT_SUPPORTED',
        `${font.family} does not support ${selection.language}.`,
      );
    }

    if (!font.roles.includes(selection.role)) {
      add(
        'ROLE_NOT_SUPPORTED',
        `${font.family} is not suitable for the ${selection.role} role.`,
      );
    }

    for (const weight of selection.weights || []) {
      if (!font.weights.includes(weight)) {
        add(
          'WEIGHT_NOT_SUPPORTED',
          `${font.family} does not support weight ${weight}.`,
        );
      }
    }

    for (const style of selection.styles || []) {
      if (!font.styles.includes(style)) {
        add(
          'STYLE_NOT_SUPPORTED',
          `${font.family} does not support style ${style}.`,
        );
      }
    }
  });

  return { valid: errors.length === 0, errors };
}
