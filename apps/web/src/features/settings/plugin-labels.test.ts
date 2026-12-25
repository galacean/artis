import { expect, it } from 'vitest';
import { SUPPORTED_LOCALE_IDS } from '@galacean/artis-app-protocol';
import { uiDesign, slides, mediaGeneration } from '@galacean/artis-plugins/web';
import { localizedField, pluginError } from './plugin-labels';

it.each(SUPPORTED_LOCALE_IDS)('ships complete official settings labels in %s', locale => {
  for (const manifest of [uiDesign, slides, mediaGeneration]) {
    const translations = manifest.locales?.[locale];

    expect(translations?.[manifest.descriptionKey!]).toBeTruthy();
    for (const field of Object.values(manifest.config ?? {})) {
      expect(translations?.[field.titleKey!]).toBeTruthy();
      if (field.type === 'select') {
        for (const option of field.options) { expect(translations?.[option.labelKey!]).toBeTruthy(); }
      }
    }
  }
});

it('localizes option labels independently from values and handles plugin business errors', () => {
  const field = localizedField(uiDesign.config!.device, uiDesign.locales, 'en');

  expect(field.title).toBe('Default device');
  expect(field.type === 'select' && field.options[1]).toMatchObject({ label: 'Mobile', value: 'mobile' });
  expect(pluginError({ code: 'NO_FRAMES' }, 'fr', { fr: { 'errors.NO_FRAMES': 'Aucune image' } })).toBe('Aucune image');
});
