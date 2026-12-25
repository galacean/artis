import { createFontStylesheetUrls } from '@galacean/design-system/fonts';
import type { WebFontLoadPlan } from '@galacean/design-system/fonts';

export function resolveFontStylesheetUrls (loadPlan: WebFontLoadPlan): string[] {
  return createFontStylesheetUrls(loadPlan, { endpoint: 'https://fonts.googleapis.com/css2' });
}
