// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { PPT_ELEMENT_SCHEMA } from './element-editing/element-schema';
import { createPPTElementSession } from './element-editing/element-session';
import { createPPTPageSession, PPT_PAGE_SCHEMA } from './page-editing/page-schema';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {return value.map(canonical);}
  if (!value || typeof value !== 'object') {return value;}

  return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined && typeof item !== 'function')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, canonical(item)]));
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

it('preserves the reusable panel default field presentation and editing contract', () => {
  expect(fingerprint(PPT_ELEMENT_SCHEMA)).toBe('4e96d1aac06cd7c742510ca702929dd16d2148f34e04e276ab309a7b8d46886d');
  expect(fingerprint(PPT_PAGE_SCHEMA)).toBe('130eec12dc27f925a96f652ddb8cbb6ea1f9aab4c0841ab9270c4ac4143107c4');
});

it.each(['fill', 'stroke'] as const)('validates %s paints even with a host-provided text control', property => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="20" height="10"/></svg>';
  const element = document.querySelector('rect')!;
  const before = element.outerHTML;
  const schema = {
    ...PPT_ELEMENT_SCHEMA,
    sections: PPT_ELEMENT_SCHEMA.sections.map(section => ({
      ...section,
      fields: section.fields.map(field => field.key === property ? { ...field, control: 'text' as const } : field),
    })),
  };
  const session = createPPTElementSession(element, { schema });

  expect(() => session.apply([{ key: property, value: 'url(https://example.com/a)' }])).toThrow();
  expect(element.outerHTML).toBe(before);
  session.apply([{ key: property, value: '#123456' }]);
  expect(element.getAttribute(property)).toBe('#123456');
  session.undo();
  expect(element.outerHTML).toBe(before);
});

it('allows the host to supply page field presentation while retaining page editing', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"></svg>';
  const root = document.querySelector('svg')!;
  const onMutation = vi.fn();
  const schema = {
    ...PPT_PAGE_SCHEMA,
    sections: PPT_PAGE_SCHEMA.sections.map(section => ({
      ...section,
      fields: section.fields.map(field => field.key === 'pageBackgroundKind'
        ? { ...field, label: '宿主背景类型' }
        : field),
    })),
  };
  const session = createPPTPageSession(root, { schema, onMutation });

  expect(session.inspect('pageBackgroundKind').value).toBe('none');
  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  expect(root.querySelector('[data-pptx-role="background"]')).not.toBeNull();
  expect(onMutation.mock.calls[0][0].label).toBe('宿主背景类型');
  onMutation.mock.calls[0][0].undo();
  expect(root.querySelector('[data-pptx-role="background"]')).toBeNull();
});
