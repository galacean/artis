// @vitest-environment jsdom
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { afterEach, expect, it } from 'vitest';
import { PPT_ELEMENT_SCHEMA } from '../../element-schema';
import { PPT_FIELD_HANDLERS } from '../../field-handlers';
import { PATTERN_PRESETS } from './paint-resources';
import { renderPresetPatternPreview } from './pattern-preview';

afterEach(() => {
  document.body.innerHTML = '';
});

it.each(PATTERN_PRESETS)('writes a visible SVG tile and native preset for %s, with undo', preset => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="pattern" data-pptx-pattern="ltUpDiag" data-pptx-fg="#123456" data-pptx-bg="#FEDCBA" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#FEDCBA"/><path d="M0 0L8 8" fill="none" stroke="#123456"/></pattern></defs><rect id="shape" width="80" height="80" fill="url(#pattern)"/></svg>';
  const root = document.querySelector('svg')!;
  const shape = root.querySelector('#shape')!;
  const pattern = root.querySelector('#pattern')!;
  const before = root.outerHTML;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, shape, { handlers: PPT_FIELD_HANDLERS });

  session.apply([{ key: 'fillPatternPreset', value: preset }]);

  expect(pattern.getAttribute('data-pptx-pattern')).toBe(preset);
  expect(pattern.getAttribute('viewBox')).toBe('0 0 8 8');
  const paths = pattern.querySelectorAll('g > path');

  expect(paths[0]?.getAttribute('fill')).toBe('#FEDCBA');
  expect(paths[1]?.getAttribute('fill')).toBe('#123456');
  expect(paths[1]?.getAttribute('d')).not.toBe('M0 0L8 8');
  expect(pattern.querySelector('image')).toBeNull();
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('mixes the cross-pattern half-tone without losing foreground or background alpha', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="pattern" data-pptx-pattern="ltUpDiag" data-pptx-fg="#FF0000" data-pptx-bg="#0000FF" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#0000FF" fill-opacity="0.3"/><path d="M0 0L8 8" fill="none" stroke="#FF0000" stroke-opacity="0.5"/></pattern></defs><rect id="shape" width="80" height="80" fill="url(#pattern)"/></svg>';
  const root = document.querySelector('svg')!;
  const shape = root.querySelector('#shape')!;
  const pattern = root.querySelector('#pattern')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, shape, { handlers: PPT_FIELD_HANDLERS });

  session.apply([{ key: 'fillPatternPreset', value: 'diagCross' }]);
  const paths = pattern.querySelectorAll('g > path');

  expect(paths).toHaveLength(3);
  expect(paths[2].getAttribute('fill')).toBe('rgba(128, 0, 128, 0.4)');
  expect(pattern.querySelector(':scope > g')?.hasAttribute('fill')).toBe(false);
  session.apply([{ key: 'fillPatternForeground', value: '#00FF00' }]);
  expect(pattern.querySelectorAll('g > path')[2].getAttribute('fill')).toBe('rgba(0, 128, 128, 0.65)');
});

it('preserves the exported alpha of an imported pattern when changing its preset or color', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="pattern" data-pptx-pattern="ltUpDiag" data-pptx-fg="#FF0000" data-pptx-bg="#0000FF" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#0000FF" fill-opacity="0.3"/><path d="M0 0L8 8" fill="none" stroke="#FF0000" stroke-opacity="0.5"/></pattern></defs><rect id="shape" width="80" height="80" fill="url(#pattern)"/></svg>';
  const root = document.querySelector('svg')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, root.querySelector('#shape')!, {
    handlers: PPT_FIELD_HANDLERS,
  });
  const pattern = root.querySelector('#pattern')!;
  const before = root.outerHTML;

  expect(session.inspect('fillPatternForeground').value).toBe('rgba(255, 0, 0, 0.5)');
  expect(session.inspect('fillPatternBackground').value).toBe('rgba(0, 0, 255, 0.3)');
  session.apply([{ key: 'fillPatternPreset', value: 'diagCross' }]);
  expect(pattern.getAttribute('data-pptx-fg')).toBe('rgba(255, 0, 0, 0.5)');
  expect(pattern.getAttribute('data-pptx-bg')).toBe('rgba(0, 0, 255, 0.3)');
  session.apply([{ key: 'fillPatternForeground', value: 'rgba(0, 255, 0, 0.4)' }]);
  expect(pattern.getAttribute('data-pptx-fg')).toBe('rgba(0, 255, 0, 0.4)');
  expect(pattern.getAttribute('data-pptx-bg')).toBe('rgba(0, 0, 255, 0.3)');
  session.undo();
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('lets an imported preset with nested or absent fallback shapes update its native colors', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="pattern" data-pptx-pattern="wave" data-pptx-fg="#000000" data-pptx-bg="#FFFFFF"><g><path d="M0 0L8 8" stroke="#000000"/></g></pattern></defs><rect id="shape" width="80" height="80" fill="url(#pattern)"/></svg>';
  const root = document.querySelector('svg')!;
  const pattern = root.querySelector('#pattern')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, root.querySelector('#shape')!, {
    handlers: PPT_FIELD_HANDLERS,
  });

  session.apply([{ key: 'fillPatternBackground', value: '#FF0000' }]);
  expect(pattern.getAttribute('data-pptx-bg')).toBe('#FF0000');
  expect(pattern.querySelector('g > path')?.getAttribute('fill')).toBe('#FF0000');
});

it('renders named colors in a standalone SVG XML document', () => {
  const doc = new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="p" data-pptx-fg="red" data-pptx-bg="blue"/></defs></svg>',
    'image/svg+xml',
  );
  const pattern = doc.querySelector('pattern')!;

  renderPresetPatternPreview(pattern, 'diagCross');
  expect(pattern.querySelectorAll('g > path')[2]?.getAttribute('fill')).toBe('rgba(128, 0, 128, 1)');
});
