// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { PPT_ELEMENT_SCHEMA } from './element-schema';
import { PPT_FIELD_HANDLERS } from './field-handlers';
import { PPT_PAGE_FIELD_HANDLERS, PPT_PAGE_SCHEMA } from '../page-editing/page-schema';
const sessionFor = (element: Element) =>
  createElementEditorSession(PPT_ELEMENT_SCHEMA, element, { handlers: PPT_FIELD_HANDLERS });

it('registers a handler for every schema field binding', () => {
  const missing = PPT_ELEMENT_SCHEMA.sections
    .flatMap(section => section.fields)
    .flatMap(field =>
      field.binding.kind === 'handler' ? [field.binding.name] : [],
    )
    .filter(name => !PPT_FIELD_HANDLERS[name]);

  expect(missing).toEqual([]);
});

it('uses compact, meaningful labels for gradient coordinates and stops', () => {
  const fields = new Map(PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).map(field => [field.key, field]));

  expect(fields.get('fillLinearX1')?.label).toBe('填充起点X');
  expect(fields.get('fillLinearY2')?.label).toBe('填充终点Y');
  expect(fields.get('fillRadialCX')?.label).toBe('填充中心X');
  expect(fields.get('fillRadialR')?.label).toBe('填充半径');
  expect(fields.get('fillRadialFX')?.label).toBe('填充焦点X');
  expect(fields.get('fillStop9Offset')?.label).toBe('填充位置10');
  expect(fields.get('fillStop9Color')?.label).toBe('填充颜色10');
  expect(fields.get('fillStop9Delete')?.label).toBe('填充节点10');
  expect(fields.get('strokeStop9Color')?.label).toBe('描边颜色10');
  expect(fields.get('startMarkerShape')?.label).toBe('起点形状');
  expect(fields.get('endMarkerShape')?.label).toBe('终点形状');
  expect(fields.get('fillPatternTextMode')?.label).toBe('图片填充');
});

it('only offers group fill and stroke when descendants can use those paints', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g id="images"><svg><image href="image.png"/></svg><defs><rect width="1" height="1"/></defs></g>' +
    '<g id="lines"><line x1="0" y1="0" x2="10" y2="10"/></g>' +
    '<g id="shapes"><g><rect id="shape" width="10" height="10"/></g></g>' +
    '<g id="explicit"><rect width="10" height="10" fill="#ff0000" stroke="#000000"/></g>' +
    '<g id="nested-explicit"><g fill="#ff0000"><rect width="10" height="10"/></g></g>' +
    '<g id="mixed"><rect fill="#ff0000"/><rect/></g>' +
    '<g id="inline-inherit"><rect fill="#ff0000" style="fill:inherit"/></g>' +
    '<g id="styled-runs"><text><tspan fill="#ff0000">A</tspan></text></g>' +
    '<g id="mixed-runs"><text>A<tspan fill="#ff0000">B</tspan></text></g>' +
    '<g id="uses"><use href="#shape"/></g></svg>';
  const fields = new Map(PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).map(field => [field.key, field]));
  const visible = (key: string, id: string) => fields.get(key)!.visibleWhen?.({}, document.getElementById(id)!);

  for (const key of ['fill', 'stroke', 'strokeWidth', 'fillReference', 'strokeReference']) {expect(visible(key, 'images')).toBe(false);}
  expect(visible('opacity', 'images')).toBe(true);
  expect(visible('fill', 'lines')).toBe(false);
  expect(visible('stroke', 'lines')).toBe(true);
  expect(visible('fill', 'shapes')).toBe(true);
  expect(visible('stroke', 'shapes')).toBe(true);
  expect(visible('fill', 'explicit')).toBe(false);
  expect(visible('stroke', 'explicit')).toBe(false);
  expect(visible('strokeWidth', 'explicit')).toBe(true);
  expect(visible('fill-opacity', 'explicit')).toBe(true);
  expect(visible('stroke-opacity', 'explicit')).toBe(true);
  expect(visible('fill', 'nested-explicit')).toBe(false);
  expect(visible('fill', 'mixed')).toBe(true);
  expect(visible('fill', 'inline-inherit')).toBe(true);
  expect(visible('fill', 'styled-runs')).toBe(false);
  expect(visible('fill', 'mixed-runs')).toBe(true);
  expect(visible('fill', 'uses')).toBe(true);
});

it('keeps a group paint control when a matching stylesheet can override a child attribute', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><rect fill="#ff0000" stroke="#000000"/></g></svg>';
  const style = document.createElement('style');

  style.textContent = '#group rect { fill: inherit; }';
  document.head.append(style);
  try {
    const fields = new Map(PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).map(field => [field.key, field]));
    const group = document.getElementById('group')!;

    expect(fields.get('fill')!.visibleWhen?.({}, group)).toBe(true);
    expect(fields.get('stroke')!.visibleWhen?.({}, group)).toBe(false);
  } finally {
    style.remove();
  }
});

it('checks referenced use content before offering group paint controls', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs>' +
    '<image id="source-image" href="image.png"/><rect id="source-explicit" fill="#ff0000" stroke="none"/>' +
    '<g id="source-inherited"><rect width="10" height="10"/></g>' +
    '<use id="source-cycle" href="#source-cycle"/></defs>' +
    '<g id="image-use"><use href="#source-image"/></g>' +
    '<g id="explicit-use"><use href="#source-explicit"/></g>' +
    '<g id="inherited-use"><use href="#source-inherited"/></g>' +
    '<g id="missing-use"><use href="#missing"/></g>' +
    '<g id="cyclic-use"><use href="#source-cycle"/></g></svg>';
  const fields = new Map(PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).map(field => [field.key, field]));
  const visible = (key: string, id: string) => fields.get(key)!.visibleWhen?.({}, document.getElementById(id)!);

  expect(visible('fill', 'image-use')).toBe(false);
  expect(visible('stroke', 'image-use')).toBe(false);
  expect(visible('fill', 'explicit-use')).toBe(false);
  expect(visible('stroke', 'explicit-use')).toBe(false);
  expect(visible('fill', 'inherited-use')).toBe(true);
  expect(visible('stroke', 'inherited-use')).toBe(true);
  expect(visible('fill', 'missing-use')).toBe(false);
  expect(visible('fill', 'cyclic-use')).toBe(false);
});

it('edits SVG through the shared UI session and preserves source and native metadata through undo', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="title" x="40" data-pptx-role="title">Before</text></svg>';
  const element = document.getElementById('title')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(document.querySelector('svg')!, { getCTM: identity });
  Object.assign(element, {
    getCTM: identity,
    getBBox: () => ({ x: Number(element.getAttribute('x')), y: 0, width: 100, height: 20 }),
  });
  const session = sessionFor(element);

  session.apply([{ key: 'text', value: 'After' }]);
  session.apply([{ key: 'x', value: 80 }]);
  expect(element.textContent).toBe('After');
  expect(element.getAttribute('x')).toBe('40');
  expect(element.getAttribute('transform')).toBe('matrix(1,0,0,1,40,0)');
  expect(element.getAttribute('data-pptx-role')).toBe('title');
  expect(element.id).toBe('title');
  session.undo();
  session.undo();
  expect(element.textContent).toBe('Before');
  expect(element.getAttribute('x')).toBe('40');
  expect(element.hasAttribute('transform')).toBe(false);
});

it('excludes HTML and SVG definitions from slide object editing', () => {
  document.body.innerHTML =
    '<div id="html"></div><svg xmlns="http://www.w3.org/2000/svg"><defs><path id="clip" /></defs></svg>';
  expect(() => createElementEditorSession(PPT_ELEMENT_SCHEMA, document.getElementById('html')!)).toThrow();
  expect(() => createElementEditorSession(PPT_ELEMENT_SCHEMA, document.getElementById('clip')!)).toThrow();
});

it('preserves styled text runs when a hidden text field is changed programmatically', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="title"><tspan id="part" fill="red">Before</tspan></text></svg>';
  const element = document.getElementById('title')!;
  const session = sessionFor(element);

  expect(() => session.apply([{ key: 'text', value: 'After' }])).toThrow('子元素');
  expect(element.querySelector('tspan')?.textContent).toBe('Before');
});

it('protects native references and groups containing native objects', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><rect id="native" data-pptx-native-ref="shape" /></g></svg>';
  expect(() => createElementEditorSession(PPT_ELEMENT_SCHEMA, document.getElementById('native')!)).toThrow();
  const session = sessionFor(document.getElementById('group')!);

  expect(() => session.apply([{ key: 'fill', value: '#f00' }])).toThrow('原生');
  expect(document.getElementById('group')!.getAttribute('fill')).toBeNull();
});

it('protects native chart, table, formula and geometry transport subtrees', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g data-pptx-replace-with="chart"><rect id="chart-fallback"/></g>' +
    '<g data-pptx-native-authority="json"><text id="table-fallback">Table</text></g>' +
    '<g data-pptx-replace-with="formula"><path id="formula-preview" d="M0 0L1 1"/></g>' +
    '<g data-pptx-part="geometry"><path id="geometry-payload" d="M0 0L1 1"/></g>' +
    '</svg>';

  for (const id of ['chart-fallback', 'table-fallback', 'formula-preview', 'geometry-payload']) {
    expect(() => sessionFor(document.getElementById(id)!)).toThrow('选择范围');
  }
});

it('protects compatible native markers without mistaking payload metadata for an object', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg">' +
    '<g id="chart" data-pptx-native="chart"><path id="fallback" d="M0 0L1 1"/></g>' +
    '<g id="ordinary"><metadata data-pptx-native="chart">{}</metadata><rect id="shape" width="10" height="10"/></g>' +
    '</svg>';

  expect(() => sessionFor(document.getElementById('fallback')!)).toThrow('选择范围');
  const ordinary = sessionFor(document.getElementById('ordinary')!);

  expect(() => ordinary.apply([{ key: 'fill', value: '#ff0000' }])).not.toThrow();
  expect(document.getElementById('ordinary')?.getAttribute('fill')).toBe('#ff0000');
});

it('keeps project icon subtrees out of the ordinary object editor', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g data-icon="arrow"><path id="icon-path" d="M0 0L10 10"/></g></svg>';

  expect(() => createElementEditorSession(PPT_ELEMENT_SCHEMA, document.getElementById('icon-path')!)).toThrow(
    '选择范围',
  );
});

it('accepts generated shapes without ids while continuing to exclude definitions', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g><path d="M0 0L10 10Z"/></g></svg>';
  const path = document.querySelector('path')!;
  const group = document.querySelector('g')!;

  expect(sessionFor(path).element).toBe(path);
  expect(sessionFor(group).element).toBe(group);
});

it('allows local use instances while keeping their reference protected', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><path id="icon" d="M0 0L10 10"/></defs><use id="instance" href="#icon" x="10" y="20" width="10" height="10"/></svg>';
  const instance = document.getElementById('instance')!;

  expect(sessionFor(instance).element).toBe(instance);
  expect(() => sessionFor(instance).apply([{ key: 'href', value: '#other' }])).toThrow(/未知字段/);
  expect(instance.getAttribute('href')).toBe('#icon');
});

it('edits the page viewBox and native background through the shared page schema', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect id="content" width="100" height="100"/></svg>';
  const root = document.querySelector('svg')!;
  const session = createElementEditorSession(PPT_PAGE_SCHEMA, root, {
    handlers: PPT_PAGE_FIELD_HANDLERS,
  });
  const before = root.outerHTML;

  expect(session.inspect('pageWidth').value).toBe(1280);
  expect(session.inspect('pageHeight').disabledReason).toBeTruthy();
  expect(session.inspect('pageBackgroundKind').value).toBe('none');
  session.apply([
    { key: 'pageBackgroundKind', value: 'solid' },
    { key: 'pageBackgroundColor', value: '#F5F7FA' },
  ]);
  expect(root.getAttribute('viewBox')).toBe('0 0 1280 720');
  const background = root.querySelector(':scope > rect[data-pptx-role="background"]')!;

  expect(background.getAttribute('width')).toBe('1280');
  expect(background.getAttribute('height')).toBe('720');
  expect(background.getAttribute('fill')).toBe('#F5F7FA');
  session.apply([{ key: 'pageBackgroundKind', value: 'linearGradient' }]);
  expect(root.querySelector(':scope > rect')?.getAttribute('fill')).toMatch(/^url\(#ppt-page-linearGradient\)$/);
  expect(root.querySelector('linearGradient')).not.toBeNull();
  session.undo();
  session.undo();
  expect(root.outerHTML).toBe(before);
});
