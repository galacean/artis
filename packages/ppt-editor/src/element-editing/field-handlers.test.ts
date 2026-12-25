// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { applyPPTElementChange } from './apply-change';
import { PPT_ELEMENT_SCHEMA } from './element-schema';
import { PPT_FIELD_HANDLERS } from './field-handlers';
import { capturePPTComputedStyle } from './svg-attributes';
import { clipPathContractReason } from './resources/clipping/clips';
import { samePPTResourceOrigin } from './resources/resource-definitions';
import { roundedClipNeedsPath } from './resources/clipping/rounded-clip-resize';

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});
function mockLoadedImage(width: number, height: number) {
  class LoadedImage {
    complete = true;
    naturalWidth = width;
    naturalHeight = height;
    crossOrigin: string | null = null;
    src = '';
  }
  vi.stubGlobal('Image', LoadedImage);
}
function fixture(content: string) {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' + content + '</svg>';
  const root = document.querySelector('svg')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  [root, ...Array.from(root.querySelectorAll('*'))].forEach(element => {
    Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 10, height: 20 }) });
  });

  return root.firstElementChild!;
}
function sessionFor(element: Element) {
  return createElementEditorSession(PPT_ELEMENT_SCHEMA, element, { handlers: PPT_FIELD_HANDLERS });
}

function mockOwnTransform(element: Element, owner = element) {
  Object.assign(element, { getCTM: () => {
    const match = /^matrix\(([^)]+)\)$/.exec(owner.getAttribute('transform') ?? '');
    const [a, b, c, d, e, f] = match ? match[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];

    return { a, b, c, d, e, f };
  } });
}

function rawSessionFor(element: Element, property: string) {
  return createElementEditorSession(
    {
      id: 'raw-attribute-test',
      selection: {
        namespace: 'svg',
        includeSelector: '*',
      },
      sections: [
        {
          title: '原始属性',
          fields: [
            {
              key: `raw:${property}`,
              label: property,
              control: 'text',
              binding: {
                kind: 'handler',
                name: 'ppt.raw-attribute',
                property,
              },
            },
          ],
        },
      ],
    },
    element,
    { handlers: PPT_FIELD_HANDLERS },
  );
}

it.each([
  ['<rect id="shape" width="40" height="20" ry="4"/>', 'rx', 4, 7],
  ['<circle id="shape" cx="12px" cy="9" r="3"/>', 'cx', 12, 15],
  ['<ellipse id="shape" rx="12" ry="5"/>', 'ry', 5, 7],
  ['<line id="shape" x1="5" x2="25" y1="10" y2="10"/>', 'y2', 10, 20],
] as const)('edits native geometry without modifying other source attributes: %s', (markup, key, original, next) => {
  const element = fixture(markup);
  const before = element.outerHTML;
  const session = sessionFor(element);

  expect(session.inspect(key).value).toBe(original);
  session.apply([{ key, value: next }]);
  expect(element.getAttribute(key)).toBe(String(next));
  session.undo();
  expect(element.outerHTML).toBe(before);
  session.redo();
  expect(element.getAttribute(key)).toBe(String(next));
});

it('does not add an opacity attribute for an already opaque color', () => {
  const rect = fixture('<rect width="20" height="10" fill="#FFFFFF"/>');
  const session = sessionFor(rect);

  session.apply([{ key: 'fill', value: '#123456' }]);
  expect(rect.getAttribute('fill')).toBe('#123456');
  expect(rect.hasAttribute('fill-opacity')).toBe(false);
});

it.each([
  ['fill', '<rect width="20" height="10" fill="#FF0000"/>', 'fill'],
  ['stroke', '<rect width="20" height="10" stroke="#FF0000"/>', 'stroke'],
  ['textFill', '<text fill="#FF0000">Text</text>', 'fill'],
] as const)('clears %s as an SVG none paint and restores it on undo', (key, markup, attribute) => {
  const element = fixture(markup);
  const before = element.outerHTML;
  const session = sessionFor(element);

  session.apply([{ key, value: '' }]);
  expect(element.getAttribute(attribute)).toBe('none');
  session.undo();
  expect(element.outerHTML).toBe(before);
});

it('edits functional colors in a standalone SVG XML document', () => {
  const doc = new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="#FFFFFF"/></svg>',
    'image/svg+xml',
  );
  const rect = doc.querySelector('rect')!;
  const session = sessionFor(rect);

  session.apply([{ key: 'fill', value: 'hsla(240, 100%, 50%, 0.3)' }]);
  expect(rect.getAttribute('fill')).toBe('#0000FF');
  expect(rect.getAttribute('fill-opacity')).toBe('0.3');
});

it('does not expose native fields on unrelated elements or edit protected geometry', () => {
  const line = fixture('<line id="shape" x1="5" x2="25"/>');

  expect(sessionFor(line).inspect('rx').disabledReason).toBeTruthy();
  const ellipse = fixture('<ellipse id="shape" data-pptx-native-ref="native" rx="5"/>');

  expect(() => sessionFor(ellipse).apply([{ key: 'rx', value: 7 }])).toThrow();
  expect(ellipse.getAttribute('rx')).toBe('5');
});

it('edits only authored attributes with ppt-master staged-edit validation', () => {
  const rect = fixture(
    '<rect id="card" width="20" height="10" fill="#fff" style="fill:#fff"/>',
  );
  const fill = rawSessionFor(rect, 'fill');

  fill.apply([{ key: 'raw:fill', value: '#123456' }]);
  expect(rect.getAttribute('fill')).toBe('#123456');
  expect((rect as SVGElement).style.getPropertyValue('fill')).toBe('');
  fill.undo();
  expect(rect.getAttribute('fill')).toBe('#fff');
  expect((rect as SVGElement).style.getPropertyValue('fill')).toBe(
    'rgb(255, 255, 255)',
  );

  expect(() =>
    fill.apply([{ key: 'raw:fill', value: 'url(#unsafe)' }]),
  ).toThrow(/不安全/);
  expect(rect.getAttribute('fill')).toBe('#fff');
  expect(() => rawSessionFor(rect, 'stroke').inspect('raw:stroke')).not.toThrow();
});

it('keeps id and href outside the generic authored-attribute handler', () => {
  const image = fixture(
    '<image id="photo" href="old.png" width="20" height="10"/>',
  );

  expect(() =>
    rawSessionFor(image, 'id').apply([{ key: 'raw:id', value: 'new-id' }]),
  ).toThrow(/只读/);
  expect(() =>
    rawSessionFor(image, 'href').apply([
      { key: 'raw:href', value: 'new.png' },
    ]),
  ).toThrow(/只读/);
  expect(image.getAttribute('id')).toBe('photo');
  expect(image.getAttribute('href')).toBe('old.png');
});

it('validates vertex pairs and restores the original vertex list', () => {
  const polygon = fixture('<polygon id="shape" points="0,0 10,0 10,10"/>');
  const session = sessionFor(polygon);

  expect(() => session.apply([{ key: 'points', value: '0,0 7,0 8' }])).toThrow(/顶点/);
  expect(polygon.getAttribute('points')).toBe('0,0 10,0 10,10');
  session.apply([{ key: 'points', value: '0,0 7,0 8,10' }]);
  expect(polygon.getAttribute('points')).toBe('0,0 7,0 8,10');
  session.undo();
  expect(polygon.getAttribute('points')).toBe('0,0 10,0 10,10');
});

it('validates complete canonical path grammar including compact arc flags', () => {
  const path = fixture('<path id="shape" d="M0 0L10 10"/>');
  const session = sessionFor(path);
  const before = path.getAttribute('d');

  session.apply([
    {
      key: 'd',
      value: 'M20 20A10 10 0 0110 30Q20 40 30 30T40 20Z',
    },
  ]);
  expect(path.getAttribute('d')).toContain('A10 10 0 0110 30');
  expect(() => session.apply([{ key: 'd', value: 'M0 0L10' }])).toThrow(/参数/);
  expect(() => session.apply([{ key: 'd', value: 'M0 0A10 10 0 2010 20' }])).toThrow(/标志位/);
  expect(() => session.apply([{ key: 'd', value: 'X0 0L10 10' }])).toThrow(/M 或 m/);
  session.undo();
  expect(path.getAttribute('d')).toBe(before);
});

it.each([
  ['<rect id="shape" fill-opacity="0.7"/>', 'fill-opacity', 0.25],
  ['<line id="shape" stroke-linecap="butt"/>', 'stroke-linecap', 'round'],
  ['<path id="shape" d="M0 0L10 10"/>', 'stroke-dasharray', '4,4'],
  ['<circle id="shape" r="10" stroke-dasharray="none"/>', 'stroke-dasharray', '2 2'],
  ['<path id="shape" d="M0 0L10 10" stroke="black"/>', 'vector-effect', 'non-scaling-stroke'],
  ['<text id="shape">A  B</text>', 'xml:space', 'preserve', 'xml:space'],
  ['<image id="shape" href="image.png"/>', 'preserveAspectRatio', 'xMidYMid slice'],
  ['<text id="shape">Title</text>', 'fontStyle', 'italic', 'font-style'],
  ['<text id="shape">Title</text>', 'textDecoration', 'underline line-through', 'text-decoration'],
] as const)('writes and restores exportable appearance for %s', (markup, key, value, attribute?: string) => {
  const element = fixture(markup);
  const before = element.outerHTML;
  const session = sessionFor(element);

  session.apply([{ key, value }]);
  expect(element.getAttribute(attribute ?? key)).toBe(String(value));
  session.undo();
  expect(element.outerHTML).toBe(before);
});

it('rejects appearance values outside the editable contract', () => {
  const line = fixture('<line id="shape" x1="5" x2="25"/>');
  const session = sessionFor(line);

  expect(() => session.apply([{ key: 'fill-opacity', value: 0.5 }])).toThrow();
  expect(() => session.apply([{ key: 'stroke-linecap', value: 'invalid' }])).toThrow();
  expect(() => session.apply([{ key: 'stroke-opacity', value: 1.5 }])).toThrow();
  expect(line.hasAttribute('stroke-linecap')).toBe(false);
  const rounded = fixture('<rect id="shape" transform="matrix(2,0,0,2,0,0)"/>');

  expect(() => sessionFor(rounded).apply([{ key: 'rx', value: 5 }])).toThrow(/矩阵/);
  expect(rounded.hasAttribute('rx')).toBe(false);
});

it('adds inherited or missing appearance attributes without flattening other data', () => {
  const rect = fixture('<rect id="shape" width="40" height="20"/>');
  const session = sessionFor(rect);
  const before = rect.outerHTML;

  session.apply([
    { key: 'fill', value: '#336699' },
    { key: 'stroke', value: '#112233' },
    { key: 'strokeWidth', value: 2 },
    { key: 'opacity', value: 0.6 },
  ]);
  expect(rect.outerHTML).toContain('fill="#336699"');
  expect(rect.outerHTML).toContain('stroke="#112233"');
  expect(rect.outerHTML).toContain('stroke-width="2"');
  expect(rect.outerHTML).toContain('opacity="0.6"');
  session.undo();
  expect(rect.outerHTML).toBe(before);
});

it('edits actual template fill rules and custom dash values with validation', () => {
  const path = fixture('<path id="shape" d="M0 0L10 10Z"/>');
  const session = sessionFor(path);

  session.apply([{ key: 'fill-rule', value: 'evenodd' }]);
  session.apply([{ key: 'stroke-dasharray', value: '6 3' }]);
  expect(path.getAttribute('fill-rule')).toBe('evenodd');
  expect(path.getAttribute('stroke-dasharray')).toBe('6 3');
  expect(() => session.apply([{ key: 'stroke-dasharray', value: '6' }])).toThrow(/虚线/);
  expect(path.getAttribute('stroke-dasharray')).toBe('6 3');
});

it('edits tspan superscript and restores the authored baseline', () => {
  const span = fixture('<text id="title" x="10" y="20">A<tspan id="run">2</tspan></text>') as SVGElement;
  const tspan = span.localName === 'tspan' ? span : span.querySelector('tspan')!;
  const session = sessionFor(tspan);
  const before = tspan.outerHTML;

  expect(session.inspect('baselineShift').value).toBe('none');
  session.apply([{ key: 'baselineShift', value: 'super' }]);
  expect(tspan.getAttribute('baseline-shift')).toBe('super');
  session.undo();
  expect(tspan.outerHTML).toBe(before);
});

it('selects existing local markers, rejects missing markers and restores the reference', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><marker id="arrow" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L4 2L0 4Z" fill="#000000"/></marker></defs><line id="line" x1="0" y1="0" x2="10" y2="10" stroke="#000000"/>';
  document.body.append(svg);
  const line = svg.querySelector('line')!;

  Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  Object.assign(line, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, line, { handlers: PPT_FIELD_HANDLERS });
  const before = line.outerHTML;

  session.apply([{ key: 'markerEnd', value: 'arrow' }]);
  expect(line.getAttribute('marker-end')).toBe('url(#arrow)');
  expect(session.inspect('endMarkerShape').value).toBe('triangle');
  expect(session.inspect('endMarkerShape').disabledReason).toBeUndefined();
  session.undo();
  expect(line.outerHTML).toBe(before);
  expect(() => session.apply([{ key: 'markerEnd', value: 'missing' }])).toThrow(/不存在/);
  expect(line.hasAttribute('marker-end')).toBe(false);
});

it('rejects markers that are not in the exportable arrow contract', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><marker id="bad" orient="auto"><circle r="2"/><circle r="1"/></marker></defs><line id="line" x1="0" y1="0" x2="10" y2="10"/>';
  document.body.append(svg);
  const line = svg.querySelector('line')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(line, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, line, { handlers: PPT_FIELD_HANDLERS });

  expect(() => session.apply([{ key: 'markerStart', value: 'bad' }])).toThrow(/形状/);
  expect(line.hasAttribute('marker-start')).toBe(false);
});

it('only enables dash offset for the exportable thick-circle arc contract', () => {
  const valid = fixture(
    '<circle id="arc" cx="50" cy="50" r="40" fill="none" stroke="#003344" stroke-width="8" stroke-dasharray="180 72" stroke-dashoffset="-12"/>',
  );

  expect(sessionFor(valid).inspect('stroke-dashoffset').value).toBe(-12);
  const invalid = fixture(
    '<circle id="bad" cx="50" cy="50" r="40" fill="none" stroke="#003344" stroke-width="2" stroke-dasharray="120 80" stroke-dashoffset="-12"/>',
  );

  expect(sessionFor(invalid).inspect('stroke-dashoffset').disabledReason).toBeTruthy();
  const zeroGap = fixture(
    '<circle id="arc" cx="50" cy="50" r="40" fill="none" stroke="#003344" stroke-width="8" stroke-dasharray="251 0"/>',
  );
  const zeroGapSession = sessionFor(zeroGap);

  zeroGapSession.apply([{ key: 'stroke-dasharray', value: '250.9 0' }]);
  expect(zeroGap.getAttribute('stroke-dasharray')).toBe('250.9 0');
  expect(zeroGapSession.inspect('stroke-dashoffset').disabledReason).toBeUndefined();
});

it('resizes paths and groups through the existing geometry model, then restores their exact authored DOM', () => {
  for (const content of ['<path id="p" d="M0 0 L10 20"/>', '<g id="g"><path d="M0 0 L10 20"/></g>']) {
    const element = fixture(content);
    const before = element.outerHTML;
    const session = sessionFor(element);

    session.apply([{ key: 'width', value: 20 }]);
    session.endInteraction();
    expect(element.getAttribute('transform')).toBe('matrix(2,0,0,1,0,0)');
    session.undo();
    expect(element.outerHTML).toBe(before);
    expect(session.isDirty).toBe(false);
    session.redo();
    session.reset();
    expect(element.outerHTML).toBe(before);
    session.undo();
    expect(element.getAttribute('transform')).toBe('matrix(2,0,0,1,0,0)');
  }
});

it('edits appearance without changing path geometry or source metadata', () => {
  const element = fixture('<path id="p" d="M0 0 L10 20" transform="translate(1 2)" data-pptx-role="icon"/>');
  const session = sessionFor(element);

  session.apply([
    { key: 'fill', value: 'red' },
    { key: 'strokeWidth', value: 2 },
  ]);
  expect(element.getAttribute('fill')).toBe('red');
  expect(element.getAttribute('stroke-width')).toBe('2');
  expect(element.getAttribute('d')).toBe('M0 0 L10 20');
  expect(element.getAttribute('transform')).toBe('translate(1 2)');
  expect(element.id).toBe('p');
  expect(element.getAttribute('data-pptx-role')).toBe('icon');
  session.undo();
  expect(element.hasAttribute('fill')).toBe(false);
  expect(element.hasAttribute('stroke-width')).toBe(false);
  expect(session.isDirty).toBe(false);
});

it.each([
  ['line', '<line id="shape" x1="0" y1="0" x2="10" y2="10" stroke="#000000"/>'],
  ['path', '<path id="shape" d="M0 0 L10 10" stroke="#000000"/>'],
] as const)('selects local markers on %s endpoints', (_, markup) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><marker id="arrow" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L4 2L0 4Z" fill="#000000"/></marker></defs>' +
    markup;
  document.body.append(svg);
  const element = svg.querySelector('[id="shape"]')!;

  Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  Object.assign(element, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, element, { handlers: PPT_FIELD_HANDLERS });
  const before = element.outerHTML;

  expect(session.inspect('markerStart').value).toBe('none');
  session.apply([
    { key: 'markerStart', value: 'arrow' },
    { key: 'markerEnd', value: 'arrow' },
  ]);
  expect(element.getAttribute('marker-start')).toBe('url(#arrow)');
  expect(element.getAttribute('marker-end')).toBe('url(#arrow)');
  session.undo();
  expect(element.outerHTML).toBe(before);
});

it('exposes marker definition fields for a valid existing same-page marker', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><marker id="arrow" orient="auto" markerWidth="3" markerHeight="3"><polygon points="0,0 10,5 0,10" fill="#000"/></marker></defs>' +
    '<line id="line" x1="0" y1="0" x2="100" y2="0" stroke="#000" marker-start="url(#arrow)"/>';
  document.body.append(svg);
  const line = svg.querySelector('line')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(line, {
    getCTM: identity,
    getBBox: () => ({ x: 0, y: 0, width: 100, height: 1 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, line, {
    handlers: PPT_FIELD_HANDLERS,
  });

  expect(session.inspect('startMarkerShape').value).toBe('triangle');
  expect(session.inspect('startMarkerShape').disabledReason).toBeUndefined();
});

it('does not select a marker whose id is duplicated on the SVG page', () => {
  fixture('<defs><marker id="arrow" orient="auto" markerWidth="3" markerHeight="3"><polygon points="0,0 10,5 0,10" fill="#000"/></marker><marker id="arrow" orient="auto" markerWidth="3" markerHeight="3"><polygon points="0,0 10,5 0,10" fill="#000"/></marker></defs><line id="line" x1="0" y1="0" x2="100" y2="0" stroke="#000"/>');
  const line = document.getElementById('line')!;
  const before = line.outerHTML;

  expect(() => sessionFor(line).apply([{ key: 'markerStart', value: 'arrow' }])).toThrow(/重复/);
  expect(line.outerHTML).toBe(before);
});

it('selects same-page existing filters and image clips without accepting external references', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><filter id="shadow"><feDropShadow dx="1" dy="2" stdDeviation="2" flood-color="#000000" flood-opacity="0.1"/></filter><filter id="bad"><feGaussianBlur stdDeviation="2"/><feFlood/></filter><clipPath id="oval"><ellipse cx="10" cy="5" rx="10" ry="5"/></clipPath><clipPath id="multi"><rect width="10" height="10"/><circle r="5"/></clipPath></defs>' +
    '<rect id="card" width="20" height="10"/>' +
    '<image id="photo" href="image.png" width="20" height="10"/>';
  document.body.append(svg);
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  for (const element of [svg.querySelector('rect')!, svg.querySelector('image')!]) {
    Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 20, height: 10 }) });
  }
  const card = svg.querySelector('rect#card')!;
  const image = svg.querySelector('image')!;
  const filterSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, card, { handlers: PPT_FIELD_HANDLERS });
  const imageSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS });

  filterSession.apply([{ key: 'filter', value: 'shadow' }]);
  imageSession.apply([{ key: 'clipPath', value: 'oval' }]);
  expect(card.getAttribute('filter')).toBe('url(#shadow)');
  expect(image.getAttribute('clip-path')).toBe('url(#oval)');
  expect(() => filterSession.apply([{ key: 'filter', value: 'missing' }])).toThrow(/不存在/);
  expect(() => filterSession.apply([{ key: 'filter', value: 'bad' }])).toThrow(/效果/);
  expect(() => imageSession.apply([{ key: 'clipPath', value: 'https://example.com/clip.svg' }])).toThrow();
  expect(() => imageSession.apply([{ key: 'clipPath', value: 'multi' }])).toThrow(/一个/);
});

it('selects existing gradient and pattern paint resources', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><linearGradient id="tint"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="bad" x1="0" x2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><pattern id="grid"><rect width="2" height="2" fill="#eee"/></pattern></defs>' +
    '<rect id="card" width="20" height="10"/>';
  document.body.append(svg);
  const rect = svg.querySelector('rect#card')!;

  Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  Object.assign(rect, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 20, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, rect, { handlers: PPT_FIELD_HANDLERS });

  session.apply([{ key: 'fillReference', value: 'tint' }]);
  expect(rect.getAttribute('fill')).toBe('url(#tint)');
  session.apply([{ key: 'fillReference', value: 'grid' }]);
  expect(rect.getAttribute('fill')).toBe('url(#grid)');
  expect(() => session.apply([{ key: 'fillReference', value: 'missing' }])).toThrow(/不存在/);
  expect(() => session.apply([{ key: 'fillReference', value: 'bad' }])).toThrow(/端点/);
});

it('rejects a gradient shadowed by a document element outside the SVG', () => {
  fixture('<defs><linearGradient id="tint"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect id="card" width="20" height="10" fill="#123456"/>');
  const svg = document.querySelector('svg')!;
  const card = svg.querySelector('#card')!;
  const outside = document.createElement('div');

  outside.id = 'tint';
  document.body.prepend(outside);
  const before = svg.outerHTML;

  expect(() => sessionFor(card).apply([{ key: 'fillReference', value: 'tint' }])).toThrow(/同名|遮挡/);
  expect(svg.outerHTML).toBe(before);
});

it('keeps created resource ids unique across the rendered document', () => {
  fixture('<rect id="card" width="20" height="10" fill="#123456"/>');
  const svg = document.querySelector('svg')!;
  const card = svg.querySelector('#card')!;
  const outside = document.createElement('div');

  outside.id = 'ppt-linear-fill';
  document.body.prepend(outside);
  const session = sessionFor(card);

  session.apply([{ key: 'fillReference', value: '__create-linear' }]);
  expect(card.getAttribute('fill')).toBe('url(#ppt-linear-fill-2)');
  expect(svg.querySelector('#ppt-linear-fill-2')).not.toBeNull();
  session.undo();
  expect(card.getAttribute('fill')).toBe('#123456');
  expect(svg.querySelector('#ppt-linear-fill-2')).toBeNull();
});

it('validates the effective inline stop opacity before selecting a gradient', () => {
  fixture('<defs><linearGradient id="bad"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.5" style="stop-opacity:1.5"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect id="shape" width="20" height="10" fill="#123456"/>');
  const svg = document.querySelector('svg')!;
  const rect = svg.querySelector('#shape')!;
  const before = svg.outerHTML;
  const session = sessionFor(rect);

  expect(() => session.apply([{ key: 'fillReference', value: 'bad' }])).toThrow(/透明度/);
  expect(svg.outerHTML).toBe(before);
});

it('validates the controlled one-image text pattern contract', () => {
  fixture(
    '<defs><pattern id="texture" data-pptx-text-image-fill="stretch" patternUnits="objectBoundingBox" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="texture.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none"/></pattern></defs><text id="title" fill="url(#texture)">Title</text>',
  );
  expect(sessionFor(document.getElementById('title')!).inspect('fillReference').value).toBe('texture');

  fixture(
    '<defs><pattern id="bad" data-pptx-text-image-fill="tile" data-pptx-pattern="ltUpDiag"><image href="texture.png" x="0" y="0" width="1" height="1"/><rect width="1" height="1"/></pattern></defs><text id="title" fill="url(#bad)">Title</text>',
  );
  expect(() => sessionFor(document.getElementById('title')!).apply([{ key: 'fillReference', value: 'bad' }])).toThrow(
    /文字图片填充/,
  );

  fixture(
    '<defs><pattern id="missing-size" data-pptx-text-image-fill="stretch"><image href="texture.png" x="0" y="0" height="1"/></pattern></defs><text id="title" fill="url(#missing-size)">Title</text>',
  );
  expect(() =>
    sessionFor(document.getElementById('title')!).apply([{ key: 'fillReference', value: 'missing-size' }]),
  ).toThrow(/正 width/);

  fixture(
    '<defs><pattern id="external" data-pptx-text-image-fill="stretch"><image href="file:///tmp/texture.png" x="0" y="0" width="1" height="1"/></pattern></defs><text id="title" fill="url(#external)">Title</text>',
  );
  expect(() =>
    sessionFor(document.getElementById('title')!).apply([{ key: 'fillReference', value: 'external' }]),
  ).toThrow(/项目本地/);
});

it('keeps text image fill separate from preset patterns and removes it without rewriting its source', () => {
  fixture('<defs><pattern id="texture" data-pptx-text-image-fill="stretch" patternUnits="objectBoundingBox" patternContentUnits="objectBoundingBox" width="1" height="1"><image href="texture.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none"/></pattern></defs><text id="title" fill="url(#texture)">Title</text>');
  const text = document.querySelector('#title')!;
  const pattern = document.querySelector('#texture')!;
  const before = pattern.outerHTML;
  const fields = PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields);

  expect(fields.find(field => field.key === 'fillPatternPreset')?.visibleWhen?.({}, text)).toBe(false);
  expect(fields.find(field => field.key === 'fillPatternTextMode')?.visibleWhen?.({}, text)).toBe(true);
  const session = sessionFor(text);

  session.apply([{ key: 'fillPatternTextMode', value: 'tile' }]);
  expect(pattern.getAttribute('data-pptx-text-image-fill')).toBe('tile');
  session.undo();
  expect(pattern.outerHTML).toBe(before);
  session.apply([{ key: 'fillPatternTextMode', value: 'none' }]);
  expect(text.getAttribute('fill')).toBeNull();
  expect(pattern.outerHTML).toBe(before);
  session.undo();
  expect(text.getAttribute('fill')).toBe('url(#texture)');
  expect(pattern.outerHTML).toBe(before);
});

it('matches ppt-master gradient projection and radial focus bounds', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><linearGradient id="projected" x1="-0.1" y1="0" x2="1.1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><radialGradient id="focus" cx="0.9" cy="0.5" r="0.2" fx="0.5" fy="0.5"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><radialGradient id="outside" cx="0.5" cy="0.5" r="0.5" fx="1.01" fy="0.5"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs>' +
    '<rect id="card" width="20" height="10"/>';
  document.body.append(svg);
  const rect = svg.querySelector('rect')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(rect, {
    getCTM: identity,
    getBBox: () => ({ x: 0, y: 0, width: 20, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, rect, {
    handlers: PPT_FIELD_HANDLERS,
  });

  session.apply([{ key: 'fillReference', value: 'projected' }]);
  session.apply([{ key: 'fillReference', value: 'focus' }]);
  expect(rect.getAttribute('fill')).toBe('url(#focus)');
  expect(() => session.apply([{ key: 'fillReference', value: 'outside' }])).toThrow(/焦点/);
});

it('edits gradient stops through one object using copy-on-write for shared definitions', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><linearGradient id="tint"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs>' +
    '<rect id="first" width="20" height="10" fill="url(#tint)"/><rect id="second" width="20" height="10" fill="url(#tint)"/>';
  document.body.append(svg);
  const first = svg.querySelector('#first')!;
  const second = svg.querySelector('#second')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  for (const element of [first, second]) {
Object.assign(element, {
      getCTM: identity,
      getBBox: () => ({ x: 0, y: 0, width: 20, height: 10 }),
    });
}
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, first, {
    handlers: PPT_FIELD_HANDLERS,
  });
  const before = svg.outerHTML;

  expect(session.inspect('fillStop0Color').value).toBe('#FFFFFF');
  session.apply([{ key: 'fillStop0Color', value: '#FF0000' }]);
  const firstReference = /url\(#([^)]+)\)/.exec(first.getAttribute('fill') ?? '')?.[1];

  expect(firstReference).toMatch(/^tint-2$/);
  expect(second.getAttribute('fill')).toBe('url(#tint)');
  expect(document.getElementById('tint')?.querySelector('stop')?.getAttribute('stop-color')).toBe('#FFFFFF');
  expect(document.getElementById(firstReference!)?.querySelector('stop')?.getAttribute('stop-color')).toBe('#FF0000');
  session.undo();
  expect(svg.outerHTML).toBe(before);

  session.apply([{ key: 'fillStopCount', value: 3 }]);
  const countReference = /url\(#([^)]+)\)/.exec(first.getAttribute('fill') ?? '')?.[1];

  expect(document.getElementById(countReference!)?.querySelectorAll('stop')).toHaveLength(3);
  session.apply([{ key: 'fillGradientType', value: 'radialGradient' }]);
  const radial = document.getElementById(/url\(#([^)]+)\)/.exec(first.getAttribute('fill') ?? '')?.[1] ?? '')!;

  expect(radial.localName).toBe('radialGradient');
  expect(radial.getAttribute('fx')).toBe('0.5');
});

it('edits a gradient stop color and its effective opacity as one undoable value', () => {
  fixture('<defs><linearGradient id="gradient"><stop offset="0" stop-color="rgba(255, 0, 0, 0.5)" stop-opacity="0.4"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="shape" width="20" height="10" fill="url(#gradient)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const stop = svg.querySelector('#gradient stop')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('fillStop0Color').value).toBe('rgba(255, 0, 0, 0.2)');
  session.apply([{ key: 'fillStop0Color', value: 'rgba(0, 255, 0, 0.75)' }]);
  expect(stop.getAttribute('stop-color')).toBe('#00FF00');
  expect(stop.getAttribute('stop-opacity')).toBe('0.75');
  expect(session.inspect('fillStop0Color').value).toBe('rgba(0, 255, 0, 0.75)');
  session.undo();
  expect(svg.outerHTML).toBe(before);
  session.redo();
  expect(svg.querySelector('#gradient stop')?.getAttribute('stop-opacity')).toBe('0.75');
});

it.each(['fill', 'stroke'] as const)('deletes a %s gradient stop and restores it with history', property => {
  fixture(`<defs><linearGradient id="gradient"><stop offset="0" stop-color="#FF0000"/><stop offset="0.5" stop-color="#00FF00"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="shape" width="20" height="10" ${property}="url(#gradient)"/>`);
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect(`${property}Stop1Delete`).value).toBe('keep');
  session.apply([{ key: `${property}Stop1Delete`, value: 'delete' }]);
  expect(Array.from(svg.querySelectorAll('#gradient stop'), stop => stop.getAttribute('offset'))).toEqual(['0', '1']);
  expect(() => session.apply([{ key: `${property}Stop0Delete`, value: 'delete' }])).toThrow(/至少/);
  session.undo();
  expect(svg.outerHTML).toBe(before);
  session.redo();
  expect(svg.querySelectorAll('#gradient stop')).toHaveLength(2);
});

it('updates an inline gradient stop opacity rather than leaving it overriding the edit', () => {
  fixture('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#FF0000" stop-opacity="0.8" style="stop-opacity:0.4"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="shape" width="20" height="10" fill="url(#gradient)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const stop = svg.querySelector('#gradient stop')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('fillStop0Opacity').value).toBe(0.4);
  session.apply([{ key: 'fillStop0Opacity', value: 0.6 }]);
  expect(stop.getAttribute('stop-opacity')).toBe('0.6');
  expect((stop as SVGElement).style.getPropertyValue('stop-opacity')).toBe('');
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it.each(['fill', 'stroke'] as const)(
  'edits an inherited %s gradient without changing a sibling using the same parent paint',
  property => {
    fixture(`<defs><linearGradient id="InheritedPaint"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><g ${property}="url(#InheritedPaint)"><rect id="first" width="20" height="10"/><rect id="second" x="30" width="20" height="10"/></g>`);
    const svg = document.querySelector('svg')!;
    const first = svg.querySelector('#first')!;
    const second = svg.querySelector('#second')!;
    const before = svg.outerHTML;
    const session = sessionFor(first);

    expect(session.inspect(`${property}Reference`).value).toBe('InheritedPaint');
    expect(session.inspect(`${property}Stop0Color`).value).toBe('#FFFFFF');
    session.apply([{ key: `${property}Stop0Color`, value: '#FF0000' }]);
    const reference = first.getAttribute(property);

    expect(reference).toBe('url(#InheritedPaint-2)');
    expect(second.hasAttribute(property)).toBe(false);
    expect(svg.querySelector('#InheritedPaint stop')?.getAttribute('stop-color')).toBe('#FFFFFF');
    expect(svg.querySelector('#InheritedPaint-2 stop')?.getAttribute('stop-color')).toBe('#FF0000');
    session.undo();
    expect(svg.outerHTML).toBe(before);
    session.redo();
    expect(first.getAttribute(property)).toBe('url(#InheritedPaint-2)');
    expect(svg.querySelector('#InheritedPaint stop')?.getAttribute('stop-color')).toBe('#FFFFFF');
    expect(svg.querySelector('#InheritedPaint-2 stop')?.getAttribute('stop-color')).toBe('#FF0000');
    session.undo();
    expect(svg.outerHTML).toBe(before);
  },
);

it('can clear an inherited gradient for one object and restore it on undo', () => {
  fixture('<defs><linearGradient id="paint"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><g fill="url(#paint)"><rect id="first" width="20" height="10"/><rect id="second" width="20" height="10"/></g>');
  const svg = document.querySelector('svg')!;
  const first = svg.querySelector('#first')!;
  const before = svg.outerHTML;
  const session = sessionFor(first);

  session.apply([{ key: 'fillReference', value: 'none' }]);
  expect(first.getAttribute('fill')).toBe('none');
  expect(session.inspect('fillReference').value).toBe('none');
  expect(svg.querySelector('#second')?.hasAttribute('fill')).toBe(false);
  session.undo();
  expect(svg.outerHTML).toBe(before);
  session.redo();
  expect(first.getAttribute('fill')).toBe('none');
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('creates and edits a registered preset pattern from the shared paint selector', () => {
  const rect = fixture('<rect id="card" width="20" height="10"/>');
  const svg = document.querySelector('svg')!;
  const session = sessionFor(rect);

  session.apply([{ key: 'fillReference', value: '__create-pattern' }]);
  const pattern = svg.querySelector('pattern')!;

  expect(pattern.getAttribute('data-pptx-pattern')).toBe('ltUpDiag');
  expect(pattern.getAttribute('data-pptx-fg')).toBe('#000000');
  expect(pattern.getAttribute('data-pptx-bg')).toBe('#FFFFFF');
  expect(pattern.getAttribute('patternUnits')).toBe('userSpaceOnUse');
  expect(pattern.getAttribute('viewBox')).toBe('0 0 8 8');
  const beforeGeometry = pattern.querySelectorAll('g > path')[1]?.getAttribute('d');

  session.apply([
    { key: 'fillPatternPreset', value: 'lgGrid' },
    { key: 'fillPatternForeground', value: '#123456' },
    { key: 'fillPatternBackground', value: '#FEDCBA' },
  ]);
  expect(pattern.getAttribute('data-pptx-pattern')).toBe('lgGrid');
  expect(pattern.getAttribute('data-pptx-fg')).toBe('#123456');
  expect(pattern.getAttribute('data-pptx-bg')).toBe('#FEDCBA');
  expect(pattern.querySelectorAll('g > path')[1]?.getAttribute('d')).not.toBe(beforeGeometry);
  expect(pattern.querySelectorAll('g > path')[1]?.getAttribute('fill')).toBe('#123456');
  expect(pattern.querySelectorAll('g > path')[0]?.getAttribute('fill')).toBe('#FEDCBA');
  expect(() => session.apply([{ key: 'fillPatternPreset', value: 'ltGrid' }])).toThrow(/图案/);
});

it('updates pattern preview colors without changing unrelated shared resources', () => {
  fixture('<defs><pattern id="shared" data-pptx-pattern="ltUpDiag" data-pptx-fg="#000000" data-pptx-bg="#FFFFFF" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="#FFFFFF"/><path d="M0 8L8 0" fill="none" stroke="#000000"/></pattern></defs><rect id="first" width="20" height="10" fill="url(#shared)"/><rect id="second" width="20" height="10" fill="url(#shared)"/>');
  const first = document.querySelector('#first')!;
  const second = document.querySelector('#second')!;
  const original = document.querySelector('#shared')!;
  const session = sessionFor(first);

  session.apply([{ key: 'fillPatternForeground', value: '#FF0000' }]);
  const editedId = first.getAttribute('fill')!.match(/#([^)]*)/)![1];
  const edited = document.getElementById(editedId)!;

  expect(edited.querySelectorAll('g > path')[1]?.getAttribute('fill')).toBe('#FF0000');
  expect(original.querySelector('path')?.getAttribute('stroke')).toBe('#000000');
  expect(second.getAttribute('fill')).toBe('url(#shared)');
  session.undo();
  expect(first.getAttribute('fill')).toBe('url(#shared)');
  expect(document.getElementById(editedId)).toBeNull();
});

it('switches a solid inline fill to a gradient and restores the original style on undo', () => {
  const rect = fixture('<rect id="card" width="20" height="10" fill="#112233" style="fill:#445566"/>');
  const root = document.querySelector('svg')!;
  const before = root.outerHTML;
  const session = sessionFor(rect);

  expect(session.inspect('fillReference').value).toBe('none');
  expect(session.inspect('fillReference').disabledReason).toBeUndefined();
  session.apply([{ key: 'fillReference', value: '__create-linear' }]);
  expect(rect.getAttribute('fill')).toMatch(/^url\(#ppt-linear-fill/);
  expect((rect as SVGElement).style.getPropertyValue('fill')).toBe('');
  expect(root.querySelector('linearGradient')).toBeTruthy();
  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.querySelector('linearGradient')).toBeTruthy();
  expect((rect as SVGElement).style.getPropertyValue('fill')).toBe('');
});

it('reads the visible inline presentation style before conflicting SVG attributes', () => {
  const rect = fixture('<rect id="card" width="20" height="10" fill="#FF0000" opacity="0.8" stroke="#FF0000" stroke-width="2" style="fill:#0000FF;opacity:0.4;stroke:#112233;stroke-width:4"/>');
  const before = rect.outerHTML;
  const session = sessionFor(rect);

  expect(session.inspect('fill').value).toBe((rect as SVGElement).style.getPropertyValue('fill'));
  expect(session.inspect('stroke').value).toBe((rect as SVGElement).style.getPropertyValue('stroke'));
  expect(session.inspect('opacity').value).toBe(0.4);
  expect(session.inspect('strokeWidth').value).toBe(4);
  session.apply([{ key: 'fill', value: '#00FF00' }]);
  expect(rect.getAttribute('fill')).toBe('#00FF00');
  expect(session.inspect('fill').value).toBe((rect as SVGElement).style.getPropertyValue('fill') || '#00FF00');
  session.undo();
  expect(rect.outerHTML).toBe(before);
});

it.each(['fill', 'stroke'] as const)('edits %s color and effective opacity as one transaction', property => {
  const rect = fixture(`<rect width="20" height="10" ${property}="rgba(255, 0, 0, 0.5)" ${property}-opacity="0.4"/>`);
  const before = rect.outerHTML;
  const session = sessionFor(rect);

  expect(session.inspect(property).value).toBe('rgba(255, 0, 0, 0.2)');
  session.apply([{ key: property, value: 'rgba(0, 0, 255, 0.75)' }]);
  expect(rect.getAttribute(property)).toBe('#0000FF');
  expect(rect.getAttribute(`${property}-opacity`)).toBe('0.75');
  expect(session.inspect(property).value).toBe('rgba(0, 0, 255, 0.75)');
  session.undo();
  expect(rect.outerHTML).toBe(before);
  session.redo();
  expect(rect.getAttribute(`${property}-opacity`)).toBe('0.75');
});

it.each([
  ['red', 'red', '1'],
  ['hsla(240, 100%, 50%, 0.3)', '#0000FF', '0.3'],
] as const)('normalizes solid paint %s without retaining the previous alpha', (value, expectedColor, expectedOpacity) => {
  const rect = fixture('<rect width="20" height="10" fill="#FFFFFF" fill-opacity="0.4"/>');
  const before = rect.outerHTML;
  const session = sessionFor(rect);

  session.apply([{ key: 'fill', value }]);
  expect(rect.getAttribute('fill')).toBe(expectedColor);
  expect(rect.getAttribute('fill-opacity')).toBe(expectedOpacity);
  session.undo();
  expect(rect.outerHTML).toBe(before);
});

it('reads stylesheet paint and opacity when they override presentation attributes', () => {
  const rect = fixture('<rect id="card" class="ppt-paint-test" width="20" height="10" fill="#FF0000" fill-opacity="0.8"/>');
  const style = document.createElement('style');

  style.textContent = '.ppt-paint-test { fill: #0000ff; fill-opacity: 0.3; }';
  document.head.append(style);
  try {
    const before = rect.outerHTML;
    const session = sessionFor(rect);

    expect(session.inspect('fill').value).toBe('rgba(0, 0, 255, 0.3)');
    session.apply([{ key: 'fill', value: '#00FF00' }]);
    expect(getComputedStyle(rect).getPropertyValue('fill')).toBe('rgb(0, 255, 0)');
    expect(getComputedStyle(rect).getPropertyValue('fill-opacity')).toBe('1');
    session.undo();
    expect(rect.outerHTML).toBe(before);
    expect(getComputedStyle(rect).getPropertyValue('fill')).toBe('rgb(0, 0, 255)');
  } finally {
    style.remove();
  }
});

it('selects the actual stylesheet gradient and preserves it through undo', () => {
  fixture('<defs><linearGradient id="source"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient><linearGradient id="next"><stop offset="0" stop-color="#FF0000"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="target" class="paint" width="20" height="10" fill="#ABCDEF"/><rect id="sibling" class="paint" width="20" height="10"/>');
  const style = document.createElement('style');

  style.textContent = '.paint { fill: url(#source); }';
  document.head.append(style);
  try {
    const target = document.getElementById('target')!;
    const sibling = document.getElementById('sibling')!;
    const before = target.outerHTML;
    const session = sessionFor(target);

    expect(session.inspect('fillReference').value).toBe('source');
    session.apply([{ key: 'fillReference', value: 'next' }]);
    expect(getComputedStyle(target).fill).toContain('#next');
    expect(getComputedStyle(sibling).fill).toContain('#source');
    session.undo();
    expect(target.outerHTML).toBe(before);
    expect(getComputedStyle(target).fill).toContain('#source');
    session.redo();
    expect(getComputedStyle(target).fill).toContain('#next');
  } finally {
    style.remove();
  }
});

it('clones a gradient shared through a stylesheet before editing its stops', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect id="target" class="paint" width="20" height="10" fill="url(#shared)"/><rect id="sibling" class="paint" width="20" height="10"/>');
  const style = document.createElement('style');

  style.textContent = '.paint { fill: url(#shared); }';
  document.head.append(style);
  try {
    const root = document.querySelector('svg')!;
    const target = document.getElementById('target')!;
    const sibling = document.getElementById('sibling')!;
    const before = root.outerHTML;
    const session = sessionFor(target);

    session.apply([{ key: 'fillStop0Color', value: '#FF0000' }]);
    expect(document.querySelector('#shared stop')?.getAttribute('stop-color')).toBe('#FFFFFF');
    expect(getComputedStyle(sibling).fill).toContain('#shared');
    expect(getComputedStyle(target).fill).not.toContain('#shared)');
    expect(root.querySelectorAll('linearGradient')).toHaveLength(2);
    const cloned = root.querySelector('linearGradient:not(#shared)')!;

    session.endInteraction();
    session.apply([{ key: 'fillStop0Color', value: '#00FF00' }]);
    expect(root.querySelectorAll('linearGradient')).toHaveLength(2);
    expect(cloned.querySelector('stop')?.getAttribute('stop-color')).toBe('#00FF00');
    session.undo();
    expect(cloned.querySelector('stop')?.getAttribute('stop-color')).toBe('#FF0000');
    session.undo();
    expect(root.outerHTML).toBe(before);
    session.redo();
    expect(root.querySelectorAll('linearGradient')).toHaveLength(2);
  } finally {
    style.remove();
  }
});

it('keeps a stylesheet stroke unchanged when the same gradient is edited as a fill', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect id="target" class="stroke-paint" width="20" height="10" fill="url(#shared)"/>');
  const style = document.createElement('style');

  style.textContent = '.stroke-paint { stroke: url(#shared); }';
  document.head.append(style);
  try {
    const root = document.querySelector('svg')!;
    const target = document.getElementById('target')!;
    const before = root.outerHTML;
    const session = sessionFor(target);

    session.apply([{ key: 'fillStop0Color', value: '#FF0000' }]);
    expect(document.querySelector('#shared stop')?.getAttribute('stop-color')).toBe('#FFFFFF');
    expect(getComputedStyle(target).stroke).toContain('#shared');
    expect(root.querySelectorAll('linearGradient')).toHaveLength(2);
    session.undo();
    expect(root.outerHTML).toBe(before);
  } finally {
    style.remove();
  }
});

it('keeps an authored gradient readable when another stylesheet is unrelated', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient><linearGradient id="next"><stop offset="0" stop-color="#FF0000"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="target" width="20" height="10" fill="url(#shared)"/>');
  const style = document.createElement('style');

  style.textContent = '.unrelated { fill: #123456; }';
  document.head.append(style);
  try {
    const target = document.getElementById('target')!;
    const session = sessionFor(target);

    expect(session.inspect('fillReference').value).toBe('shared');
    session.apply([{ key: 'fillReference', value: 'next' }]);
    expect(target.getAttribute('fill')).toBe('url(#next)');
    expect((target as unknown as SVGElement).style.getPropertyValue('fill')).toBe('');
  } finally {
    style.remove();
  }
});

it('can clear a stylesheet gradient without changing another object', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect id="target" class="paint" width="20" height="10"/><rect id="sibling" class="paint" width="20" height="10"/>');
  const style = document.createElement('style');

  style.textContent = '.paint { fill: url(#shared); }';
  document.head.append(style);
  try {
    const target = document.querySelector<SVGRectElement>('#target')!;
    const sibling = document.getElementById('sibling')!;
    const before = target.outerHTML;
    const session = sessionFor(target);

    session.apply([{ key: 'fillReference', value: 'none' }]);
    expect(target.getAttribute('fill')).toBe('none');
    expect((target as SVGElement).style.getPropertyValue('fill')).toBe('none');
    expect(getComputedStyle(sibling).fill).toContain('#shared');
    session.undo();
    expect(target.outerHTML).toBe(before);
    expect(getComputedStyle(target).fill).toContain('#shared');
  } finally {
    style.remove();
  }
});

it('reads and edits the visible color of a gradient stop controlled by a stylesheet', () => {
  fixture('<defs><linearGradient id="shared"><stop class="styled-stop" offset="0" stop-color="#FF0000" stop-opacity="0.9"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect id="target" class="styled-paint" width="20" height="10" fill="url(#shared)"/>');
  const style = document.createElement('style');

  style.textContent = '.styled-paint { fill: url(#shared); } .styled-stop { stop-color: rgb(0, 255, 0); stop-opacity: 0.4; }';
  document.head.append(style);
  try {
    const root = document.querySelector('svg')!;
    const target = document.getElementById('target')!;
    const stop = root.querySelector('stop')!;
    const before = root.outerHTML;
    const session = sessionFor(target);

    expect(session.inspect('fillStop0Color').value).toBe('rgba(0, 255, 0, 0.4)');
    session.apply([{ key: 'fillStop0Color', value: '#0000FF' }]);
    expect(getComputedStyle(stop).getPropertyValue('stop-color')).toBe('rgb(0, 0, 255)');
    expect(getComputedStyle(stop).getPropertyValue('stop-opacity')).toBe('1');
    session.undo();
    expect(root.outerHTML).toBe(before);
    expect(getComputedStyle(stop).getPropertyValue('stop-color')).toBe('rgb(0, 255, 0)');
  } finally {
    style.remove();
  }
});

it('preserves ID-scoped stop styles when cloning a shared stylesheet gradient', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FF0000"/><stop offset="1" stop-color="#0000FF"/></linearGradient></defs><rect id="target" class="paint" width="20" height="10"/><rect id="sibling" class="paint" width="20" height="10"/>');
  const style = document.createElement('style');

  style.textContent = '.paint { fill: url(#shared); } #shared stop:last-child { stop-color: rgb(0, 255, 0); stop-opacity: 0.4; }';
  document.head.append(style);
  try {
    const root = document.querySelector('svg')!;
    const target = document.getElementById('target')!;
    const sibling = document.getElementById('sibling')!;
    const before = root.outerHTML;
    const session = sessionFor(target);

    session.apply([{ key: 'fillStop0Color', value: '#123456' }]);
    const gradient = root.querySelector('linearGradient:not(#shared)')!;
    const unchangedStop = gradient.querySelector('stop:last-child')!;

    expect(getComputedStyle(unchangedStop).getPropertyValue('stop-color')).toBe('rgb(0, 255, 0)');
    expect(getComputedStyle(unchangedStop).getPropertyValue('stop-opacity')).toBe('0.4');
    expect(getComputedStyle(sibling).fill).toContain('#shared');
    session.undo();
    expect(root.outerHTML).toBe(before);
  } finally {
    style.remove();
  }
});

it('does not silently alter an ID-styled pattern when cloning it', () => {
  fixture('<defs><pattern id="shared-pattern" data-pptx-pattern="ltUpDiag" data-pptx-fg="#000000" data-pptx-bg="#FFFFFF" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#FFFFFF"/><path d="M0 0L8 8" stroke="#000000"/></pattern></defs><rect id="target" class="pattern-paint" width="20" height="10"/><rect id="sibling" class="pattern-paint" width="20" height="10"/>');
  const style = document.createElement('style');

  style.textContent = '.pattern-paint { fill: url(#shared-pattern); } #shared-pattern rect { fill: rgb(0, 255, 0); }';
  document.head.append(style);
  try {
    const root = document.querySelector('svg')!;
    const target = document.getElementById('target')!;
    const before = root.outerHTML;

    expect(() => sessionFor(target).apply([{ key: 'fillPatternPreset', value: 'lgGrid' }]))
      .toThrow('图案样式依赖原资源');
    expect(root.outerHTML).toBe(before);
    expect(root.querySelectorAll('pattern')).toHaveLength(1);
  } finally {
    style.remove();
  }
});

it('does not treat a replacement resource with the same ID as the original baseline', () => {
  fixture('<defs><linearGradient id="shared"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#000000"/></linearGradient></defs>');
  const original = document.querySelector('#shared')!;
  const baseline = original.cloneNode(true) as Element;

  capturePPTComputedStyle(original, baseline);
  const replacement = original.cloneNode(true) as Element;

  original.replaceWith(replacement);
  expect(samePPTResourceOrigin(original, baseline)).toBe(true);
  expect(samePPTResourceOrigin(replacement, baseline)).toBe(false);
});

it('selects an existing gradient without leaving a conflicting inline paint', () => {
  fixture('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#000000"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient></defs><rect id="card" width="20" height="10" style="fill:#445566"/>');
  const rect = document.querySelector('#card')!;
  const session = sessionFor(rect);

  session.apply([{ key: 'fillReference', value: 'gradient' }]);
  expect(rect.getAttribute('fill')).toBe('url(#gradient)');
  expect((rect as SVGElement).style.getPropertyValue('fill')).toBe('');
  session.undo();
  expect((rect as SVGElement).style.getPropertyValue('fill')).toMatch(/#445566|rgb\(68, 85, 102\)/);
});

it('reads a gradient declared in inline style ahead of a solid presentation attribute', () => {
  fixture('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#000000"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient></defs><rect id="card" width="20" height="10" fill="#445566" style="fill:url(#gradient)"/>');
  const rect = document.querySelector('#card')!;
  const session = sessionFor(rect);

  expect(session.inspect('fillReference').value).toBe('gradient');
  const solidFill = PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).find(field => field.key === 'fill')!;

  expect(solidFill.visibleWhen?.({}, rect)).toBe(false);
});

it('creates and edits one native shadow or glow filter through the shared controls', () => {
  const rect = fixture('<rect id="card" width="20" height="10"/>');
  const svg = document.querySelector('svg')!;
  const session = sessionFor(rect);

  session.apply([{ key: 'filter', value: '__create-shadow' }]);
  const filter = svg.querySelector('filter')!;

  expect(filter.querySelector('feDropShadow')?.getAttribute('dy')).toBe('6');
  expect(session.inspect('effectKind').value).toBe('shadow');
  session.apply([
    { key: 'effectColor', value: '#334455' },
    { key: 'effectOpacity', value: 0.2 },
    { key: 'effectDy', value: 8 },
    { key: 'effectDeviation', value: 10 },
  ]);
  expect(filter.querySelector('feDropShadow')?.getAttribute('flood-color')).toBe('#334455');
  expect(filter.querySelector('feDropShadow')?.getAttribute('dy')).toBe('8');
  expect(session.inspect('effectDeviation').value).toBe(10);
  session.apply([{ key: 'effectKind', value: 'glow' }]);
  expect(filter.querySelector('feDropShadow')?.getAttribute('dx')).toBe('0');
  expect(filter.querySelector('feDropShadow')?.getAttribute('dy')).toBe('0');
  expect(() => session.apply([{ key: 'effectDeviation', value: 0 }])).toThrow(/模糊半径/);
  expect(filter.querySelector('feDropShadow')?.getAttribute('stdDeviation')).toBe('10');
});

it('reads supported filter paint from inline style', () => {
  fixture(
    '<defs><filter id="styled"><feDropShadow dx="2" dy="4" stdDeviation="3" style="flood-color:#112233;flood-opacity:0.25"/></filter></defs><rect id="card" width="20" height="10" filter="url(#styled)"/>',
  );
  const card = document.getElementById('card')!;
  const session = sessionFor(card);

  expect(session.inspect('effectColor').value).toBe('rgba(17, 34, 51, 0.25)');
  expect(session.inspect('effectOpacity').value).toBe(0.25);
  session.apply([{ key: 'effectColor', value: '#445566' }]);
  const shadow = Array.from(document.getElementById('styled')!.children).find(
    child => child.localName.toLowerCase() === 'fedropshadow',
  );

  expect(shadow?.getAttribute('flood-color')).toBe('#445566');
});

it('edits shadow color and opacity without replacing the existing filter primitive', () => {
  fixture('<defs><filter id="shadow"><feDropShadow in="SourceAlpha" result="shadowLayer" dx="2" dy="4" stdDeviation="3" flood-color="rgba(255, 0, 0, 0.5)" flood-opacity="0.4"/></filter></defs><rect id="shape" width="20" height="10" filter="url(#shadow)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const filter = svg.querySelector('#shadow')!;
  const primitive = Array.from(filter.children).find(child => child.localName.toLowerCase() === 'fedropshadow')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('effectColor').value).toBe('rgba(255, 0, 0, 0.2)');
  session.apply([{ key: 'effectColor', value: 'rgba(0, 255, 0, 0.75)' }]);
  expect(Array.from(filter.children).find(child => child.localName.toLowerCase() === 'fedropshadow')).toBe(primitive);
  expect(primitive.getAttribute('in')).toBe('SourceAlpha');
  expect(primitive.getAttribute('result')).toBe('shadowLayer');
  expect(primitive.getAttribute('flood-color')).toBe('#00FF00');
  expect(primitive.getAttribute('flood-opacity')).toBe('0.75');
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('changes compound filter blur without flattening its graph', () => {
  fixture('<defs><filter id="shadow"><feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur"/><feOffset in="blur" dx="2" dy="4" result="offset"/><feFlood flood-color="#112233" flood-opacity="0.4" result="paint"/><feComposite in="paint" in2="offset" operator="in" result="shadow"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><rect id="shape" width="20" height="10" filter="url(#shadow)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const filter = svg.querySelector('#shadow')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  session.apply([{ key: 'effectDeviation', value: 5 }]);
  expect(filter.querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('5');
  expect(filter.querySelector('feComposite')?.getAttribute('in2')).toBe('offset');
  expect(filter.querySelectorAll('feMergeNode')).toHaveLength(2);
  expect(filter.querySelector('feDropShadow')).toBeNull();
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('preserves compound filter opacity transfer and rejects values it cannot represent', () => {
  fixture('<defs><filter id="shadow"><feGaussianBlur stdDeviation="3" result="blur"/><feOffset dx="2" dy="4" result="offset"/><feFlood flood-color="#112233" flood-opacity="0.8" result="paint"/><feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer><feMerge><feMergeNode in="offset"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><rect id="shape" width="20" height="10" filter="url(#shadow)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const filter = svg.querySelector('#shadow')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('effectColor').value).toBe('rgba(17, 34, 51, 0.4)');
  session.apply([{ key: 'effectColor', value: 'rgba(0, 255, 0, 0.3)' }]);
  expect(filter.querySelector('feFlood')?.getAttribute('flood-opacity')).toBe('0.6');
  expect(filter.querySelector('feFuncA')?.getAttribute('slope')).toBe('0.5');
  expect(filter.querySelectorAll('feMergeNode')).toHaveLength(2);
  const changed = svg.outerHTML;

  expect(() => session.apply([{ key: 'effectColor', value: 'rgba(0, 255, 0, 0.8)' }])).toThrow(/透明度传递/);
  expect(svg.outerHTML).toBe(changed);
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('accounts for every alpha transfer when editing a shadow filter', () => {
  fixture('<defs><filter id="shadow"><feDropShadow dx="2" dy="4" stdDeviation="3" flood-color="#112233" flood-opacity="0.8"/><feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer><feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer></filter></defs><rect id="shape" width="20" height="10" filter="url(#shadow)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const filter = svg.querySelector('#shadow')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('effectColor').value).toBe('rgba(17, 34, 51, 0.2)');
  session.apply([{ key: 'effectColor', value: 'rgba(0, 255, 0, 0.1)' }]);
  const shadow = Array.from(filter.children).find(child => child.localName.toLowerCase() === 'fedropshadow')!;

  expect(shadow.getAttribute('flood-opacity')).toBe('0.4');
  expect(filter.querySelectorAll('feFuncA')).toHaveLength(2);
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('keeps editable blur while explaining unavailable color controls for a blur-only filter', () => {
  fixture('<defs><filter id="blur"><feGaussianBlur stdDeviation="3" result="blurred"/><feMerge><feMergeNode in="blurred"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><rect id="shape" width="20" height="10" filter="url(#blur)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const session = sessionFor(shape);

  expect(session.inspect('effectColor').disabledReason).toContain('没有独立的颜色节点');
  expect(session.inspect('effectDeviation').disabledReason).toBeUndefined();
  session.apply([{ key: 'effectDeviation', value: 5 }]);
  expect(svg.querySelector('#blur feGaussianBlur')?.getAttribute('stdDeviation')).toBe('5');
  expect(svg.querySelectorAll('#blur feMergeNode')).toHaveLength(2);
});

it('uses alpha transfer directly when a blur filter has no flood node', () => {
  fixture('<defs><filter id="blur"><feGaussianBlur stdDeviation="3"/><feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer></filter></defs><rect id="shape" width="20" height="10" filter="url(#blur)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(session.inspect('effectOpacity').value).toBe(0.5);
  expect(session.inspect('effectOpacity').disabledReason).toBeUndefined();
  session.apply([{ key: 'effectOpacity', value: 0.25 }]);
  expect(svg.querySelector('#blur feFuncA')?.getAttribute('slope')).toBe('0.25');
  session.undo();
  expect(svg.outerHTML).toBe(before);
});

it('keeps blur editable when a compound filter has ambiguous multiple color nodes', () => {
  fixture('<defs><filter id="complex"><feGaussianBlur stdDeviation="3"/><feFlood flood-color="#112233" flood-opacity="0.5"/><feFlood flood-color="#445566" flood-opacity="0.5"/></filter></defs><rect id="shape" width="20" height="10" filter="url(#complex)"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const session = sessionFor(shape);

  expect(session.inspect('effectColor').disabledReason).toContain('多个颜色节点');
  expect(session.inspect('effectOpacity').disabledReason).toContain('多个颜色节点');
  expect(session.inspect('effectDeviation').disabledReason).toBeUndefined();
  session.apply([{ key: 'effectDeviation', value: 5 }]);
  expect(svg.querySelector('#complex feGaussianBlur')?.getAttribute('stdDeviation')).toBe('5');
  expect(svg.querySelectorAll('#complex feFlood')).toHaveLength(2);
});

it('rejects a filter alpha intercept that the PPTX exporter does not support', () => {
  fixture('<defs><filter id="bad"><feGaussianBlur stdDeviation="3"/><feComponentTransfer><feFuncA type="linear" slope="0.5" intercept="0"/></feComponentTransfer></filter></defs><rect id="shape" width="20" height="10"/>');
  const svg = document.querySelector('svg')!;
  const shape = svg.querySelector('#shape')!;
  const before = svg.outerHTML;
  const session = sessionFor(shape);

  expect(() => session.apply([{ key: 'filter', value: 'bad' }])).toThrow(/intercept/);
  expect(svg.outerHTML).toBe(before);
});

it('creates and edits the registered image clip geometry without accepting partial preset contours', () => {
  const image = fixture('<image id="photo" href="image.png" x="10" y="20" width="200" height="100"/>');
  const svg = document.querySelector('svg')!;
  const session = sessionFor(image);

  session.apply([{ key: 'clipPath', value: '__create-path' }]);
  expect(session.inspect('clipShapeType').value).toBe('path');
  session.apply([
    {
      key: 'clipPathData',
      value: 'M0 0L0.8 0L0.8 1L0 1Z',
    },
  ]);
  expect(svg.querySelector('clipPath path')?.getAttribute('d')).toBe('M0 0L0.8 0L0.8 1L0 1Z');
  session.apply([{ key: 'clipShapeType', value: 'ellipse' }]);
  expect(session.inspect('clipShapeType').value).toBe('ellipse');
  expect(svg.querySelector('clipPath ellipse')?.getAttribute('rx')).toBe('0.5');
  session.apply([{ key: 'clipShapeType', value: 'rect' }]);
  expect(() => session.apply([{ key: 'clipWidth', value: 0.8 }])).toThrow(/完整画框/);
  expect(svg.querySelector('clipPath rect')?.getAttribute('width')).toBe('1');
});

it('validates nested rounded clips in the same physical coordinates as the exporter', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1" rx="0.05" ry="0.2"/></clipPath></defs>' +
    '<svg x="0" y="0" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="photo" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#clip)"/></svg>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const clip = root.querySelector('#clip')!;

  expect(clipPathContractReason(clip, image)).toBeUndefined();
  clip.querySelector('rect')!.setAttribute('ry', '0.05');
  expect(clipPathContractReason(clip, image)).toMatch(/完整画框/);
});

it('keeps rounded clip radii physically equal when either radius is edited and supports clearing them', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1" rx="0.05" ry="0.2"/></clipPath></defs>' +
    '<svg x="0" y="0" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="photo" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#clip)"/></svg>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const shape = root.querySelector('#clip rect')!;

  Object.assign(image, { getCTM: () => ({ a: 400, b: 0, c: 0, d: 100, e: 0, f: 0 }) });
  const session = sessionFor(image);
  const original = root.outerHTML;

  session.apply([{ key: 'clipRx', value: 0.075 }]);
  expect(shape.getAttribute('rx')).toBe('0.075');
  expect(shape.getAttribute('ry')).toBe('0.3');
  session.undo();
  expect(root.outerHTML).toBe(original);
  session.redo();
  expect(shape.getAttribute('ry')).toBe('0.3');
  session.apply([{ key: 'clipRy', value: 0 }]);
  expect(shape.getAttribute('rx')).toBe('0');
  expect(shape.getAttribute('ry')).toBe('0');
});

it('keeps rounded object-bounding-box clips editable and rejects unrepresentable corners', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect x="0" y="0" width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const shape = root.querySelector('#clip rect')!;
  const session = sessionFor(image);

  session.apply([{ key: 'clipRy', value: 0.3 }]);
  expect(shape.getAttribute('rx')).toBe('0.15');
  expect(shape.getAttribute('ry')).toBe('0.3');
  const before = root.outerHTML;

  expect(() => session.apply([{ key: 'clipRy', value: 0.6 }])).toThrow(/圆角/);
  expect(() => session.apply([{ key: 'clipRx', value: -0.1 }])).toThrow(/圆角/);
  expect(root.outerHTML).toBe(before);
});

it('reads an implicit second rectangular clip radius from the explicit one', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect width="100" height="100" rx="12"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="100" height="100" clip-path="url(#clip)"/>');
  const session = sessionFor(document.querySelector('#photo')!);

  expect(session.inspect('clipRx').value).toBe(12);
  expect(session.inspect('clipRy').value).toBe(12);
});

it('writes tiny rounded radii using the exporter\'s plain decimal syntax', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="100" height="100" clip-path="url(#clip)"/>');
  const session = sessionFor(document.querySelector('#photo')!);

  session.apply([{ key: 'clipRx', value: 0.00000001 }]);
  expect(document.querySelector('#clip rect')?.getAttribute('rx')).toBe('0.00000001');
  expect(document.querySelector('#clip rect')?.getAttribute('ry')).toBe('0.00000001');
});

it('keeps effective inline and authored rectangular clip radii in sync for export', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect width="100" height="100" rx="4" ry="4" style="rx:12px;ry:12px"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="100" height="100" clip-path="url(#clip)"/>');
  const shape = document.querySelector('#clip rect') as SVGElement;
  const before = shape.outerHTML;
  const session = sessionFor(document.querySelector('#photo')!);

  session.apply([{ key: 'clipRx', value: 15 }]);
  expect(shape.getAttribute('rx')).toBe('15');
  expect(shape.getAttribute('ry')).toBe('15');
  expect(shape.style.getPropertyValue('rx')).toBe('15px');
  expect(shape.style.getPropertyValue('ry')).toBe('15px');
  session.undo();
  expect(shape.outerHTML).toBe(before);
});

it('keeps a rounded image contour editable and isolated after resizing', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="first" href="a.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>' +
    '<image id="second" href="b.png" x="250" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;

  mockOwnTransform(image);
  const before = root.outerHTML;
  const session = sessionFor(image);

  session.apply([{ key: 'width', value: 20 }]);
  session.endInteraction();

  expect(image.getAttribute('clip-path')).toBe('url(#clip-2)');
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
  expect(root.querySelector('#clip rect')?.getAttribute('rx')).toBe('0.1');
  expect(second.getAttribute('clip-path')).toBe('url(#clip)');
  expect(session.inspect('clipShapeType').value).toBe('rect');
  expect(session.inspect('clipRx').value).toBe(0.1);
  session.apply([{ key: 'clipRx', value: 0.15 }]);
  session.endInteraction();
  expect(session.inspect('clipRx').value).toBe(0.15);
  expect(session.inspect('clipRy').value).toBe(0.3);
  session.undo();
  expect(session.inspect('clipRx').value).toBe(0.1);
  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
  session.redo();
  expect(session.inspect('clipRx').value).toBe(0.15);
});

it('preserves rounded image contours through the direct SVG geometry API', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="a.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const before = root.outerHTML;
  const image = root.querySelector('#photo')!;

  mockOwnTransform(image);
  const undo = applyPPTElementChange(image, { kind: 'resize', width: 20, height: 20 });

  expect(root.querySelector('#clip path')).not.toBeNull();
  undo();
  expect(root.outerHTML).toBe(before);
});

it('preserves an already stretched image when its rectangular clip receives a radius', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1"/></clipPath></defs>' +
    '<image id="photo" href="a.png" x="0" y="0" width="200" height="100" transform="scale(2 1)" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  Object.assign(image, { getCTM: () => ({ a: 2, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  const session = sessionFor(image);
  const before = root.outerHTML;

  session.apply([{ key: 'clipRx', value: 0.1 }]);
  expect(root.querySelector('#clip path')).not.toBeNull();
  expect(session.inspect('clipShapeType').value).toBe('rect');
  expect(session.inspect('clipRy').value).toBe(0.2);
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('keeps a round-rectangle clip as a native preset after a translated image receives a radius', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1"/></clipPath></defs>' +
    '<image id="photo" href="a.png" x="0" y="0" width="200" height="100" transform="translate(20 10)" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  Object.assign(image, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 20, f: 10 }) });
  sessionFor(image).apply([{ key: 'clipRx', value: 0.1 }]);
  expect(root.querySelector('#clip rect')?.getAttribute('rx')).toBe('0.1');
  expect(root.querySelector('#clip path')).toBeNull();
});

it('converts a shared rounded clip when it is assigned to an already stretched image', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="first" href="a.png" x="0" y="0" width="200" height="100" transform="scale(2 1)"/>' +
    '<image id="second" href="b.png" x="250" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#first')!;

  Object.assign(image, { getCTM: () => ({ a: 2, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  const session = sessionFor(image);
  const before = root.outerHTML;

  session.apply([{ key: 'clipPath', value: 'clip' }]);
  expect(image.getAttribute('clip-path')).toBe('url(#clip-2)');
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
  expect(root.querySelector('#second')?.getAttribute('clip-path')).toBe('url(#clip)');
  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
});

it('converts a rounded clip when an already stretched image is cropped', () => {
  mockLoadedImage(200, 100);
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="a.png" x="0" y="0" width="200" height="100" transform="scale(2 1)" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  Object.assign(image, { getCTM: () => {
    const wrapper = image.parentElement;

    if (wrapper?.localName !== 'svg' || !wrapper.hasAttribute('viewBox')) {return { a: 2, b: 0, c: 0, d: 1, e: 0, f: 0 };}
    const [, , width, height] = wrapper.getAttribute('viewBox')!.split(/\s+/).map(Number);

    return { a: 400 / width, b: 0, c: 0, d: 100 / height, e: 0, f: 0 };
  } });
  const session = sessionFor(image);
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(root.querySelector('#clip path')).not.toBeNull();
  expect(session.inspect('clipShapeType').value).toBe('rect');
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('preserves a rounded image contour when resizing a group that contains it', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<g id="group"><image id="first" href="a.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/></g>' +
    '<image id="second" href="b.png" x="250" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const image = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;

  mockOwnTransform(group);
  mockOwnTransform(image, group);
  const before = root.outerHTML;
  const session = sessionFor(group);

  session.apply([{ key: 'width', value: 20 }]);
  expect(image.getAttribute('clip-path')).toBe('url(#clip-2)');
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
  expect(second.getAttribute('clip-path')).toBe('url(#clip)');
  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.querySelector('#clip-2 path')).not.toBeNull();
});

it('keeps the native rounded preset when an image is resized uniformly', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="a.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  mockOwnTransform(image);
  applyPPTElementChange(image, { kind: 'resize', width: 20, height: 40 });
  expect(root.querySelector('#clip rect')).not.toBeNull();
  expect(root.querySelector('#clip path')).toBeNull();
});

it('includes an outer group transform when deciding whether a nested crop needs a path', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1" rx="0.05" ry="0.1"/></clipPath></defs>' +
    '<g transform="scale(0.75 1)"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="photo" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#clip)"/></svg></g>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  Object.assign(root, { getScreenCTM: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }) });
  Object.assign(image, {
    getCTM: () => ({ a: 600, b: 0, c: 0, d: 300, e: 0, f: 0 }),
    getScreenCTM: () => ({ a: 900, b: 0, c: 0, d: 600, e: 0, f: 0 }),
  });
  expect(roundedClipNeedsPath(image, root.querySelector('#clip')!)).toBe(true);
});

it('detects visually unequal corners after SVG clamps oversized radii', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect width="50" height="100" rx="40" ry="40"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="50" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  expect(roundedClipNeedsPath(image, root.querySelector('#clip')!)).toBe(true);
});

it('keeps a converted rounded contour editable through crop changes and reopening', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1" rx="0.05" ry="0.1"/></clipPath></defs>' +
    '<svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="photo" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#clip)"/></svg>');
  let root = document.querySelector('svg')!;
  let image = root.querySelector('#photo')!;
  const wrapper = image.parentElement!;
  const cropMatrix = () => {
    const match = /^matrix\(([^)]+)\)$/.exec(wrapper.getAttribute('transform') ?? '');
    const [a, b, c, d, e, f] = match ? match[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];

    return { a: a * 600, b: b * 600, c: c * 300, d: d * 300, e: a * -50 + c * 120 + e, f: b * -50 + d * 120 + f };
  };

  Object.assign(wrapper, { getCTM: cropMatrix });
  Object.assign(image, { getCTM: cropMatrix });
  let session = sessionFor(image);

  session.apply([{ key: 'width', value: 450 }]);
  session.endInteraction();
  expect(root.querySelector('#clip path')).not.toBeNull();
  expect(session.inspect('clipShapeType').value).toBe('rect');
  session.apply([{ key: 'imageCropX', value: 0.3 }]);
  session.apply([{ key: 'imageCropWidth', value: 0.4 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('0.3 0 0.4 1');
  expect(session.inspect('clipRx').value).toBe(0.04);
  expect(session.inspect('clipRy').value).toBe(0.1);
  expect(clipPathContractReason(root.querySelector('#clip')!, image)).toBeUndefined();

  const saved = root.outerHTML;

  document.body.innerHTML = saved;
  root = document.querySelector('svg')!;
  image = root.querySelector('#photo')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  [root, ...Array.from(root.querySelectorAll('*'))].forEach(element => {
    Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 10, height: 20 }) });
  });
  session = sessionFor(image);
  expect(session.inspect('clipShapeType').value).toBe('rect');
  expect(session.inspect('clipRx').value).toBe(0.04);
  session.apply([{ key: 'clipRx', value: 0.02 }]);
  expect(session.inspect('clipRy').value).toBe(0.05);
  expect(clipPathContractReason(root.querySelector('#clip')!, image)).toBeUndefined();
});

it('treats a converted contour as an ordinary path if its geometry is externally edited', () => {
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;

  mockOwnTransform(image);
  const session = sessionFor(image);

  session.apply([{ key: 'width', value: 20 }]);
  const shape = root.querySelector('#clip path')!;

  shape.setAttribute('d', 'M0 0L1 0L1 1Z');
  expect(session.inspect('clipShapeType').value).toBe('path');
  expect(session.inspect('clipPathData').value).toBe('M0 0L1 0L1 1Z');
});

it('preserves a rounded clip in physical coordinates as an image is cropped and restored', () => {
  mockLoadedImage(200, 100);
  fixture('<defs><clipPath id="clip" clipPathUnits="objectBoundingBox"><rect x="0" y="0" width="1" height="1" rx="0.1" ry="0.2"/></clipPath></defs>' +
    '<image id="photo" href="image.png" x="0" y="0" width="200" height="100" clip-path="url(#clip)"/>');
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const shape = root.querySelector('#clip rect')!;
  const session = sessionFor(image);
  const original = root.outerHTML;

  session.apply([{ key: 'imageCropWidth', value: 0.5 }]);
  expect(shape.getAttribute('rx')).toBe('0.05');
  expect(shape.getAttribute('ry')).toBe('0.2');
  expect(clipPathContractReason(root.querySelector('#clip')!, image)).toBeUndefined();
  session.undo();
  expect(root.outerHTML).toBe(original);
  session.redo();
  session.apply([{ key: 'imageCropWidth', value: 1 }]);
  expect(shape.getAttribute('rx')).toBe('0.1');
  expect(shape.getAttribute('ry')).toBe('0.2');
  expect(clipPathContractReason(root.querySelector('#clip')!, image)).toBeUndefined();
});

it('isolates a shared crop definition used by nested images across the full page', () => {
  fixture(
    '<defs><clipPath id="shared" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1"/></clipPath>' +
    '<clipPath id="shared-2" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1"/></clipPath></defs>' +
    '<svg x="0" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="first" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#shared)"/></svg>' +
    '<svg x="110" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="second" href="image.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" clip-path="url(#shared)"/></svg>',
  );
  const root = document.querySelector('svg')!;
  const first = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;
  const original = root.querySelector('#shared')!;
  const before = original.outerHTML;
  const session = sessionFor(first);

  session.apply([{ key: 'clipShapeType', value: 'ellipse' }]);
  expect(first.getAttribute('clip-path')).toBe('url(#shared-3)');
  expect(root.querySelector('#shared-3 ellipse')).not.toBeNull();
  expect(second.getAttribute('clip-path')).toBe('url(#shared)');
  expect(original.outerHTML).toBe(before);
  session.undo();
  expect(first.getAttribute('clip-path')).toBe('url(#shared)');
  expect(root.querySelector('#shared-3')).toBeNull();
  expect(original.outerHTML).toBe(before);
  session.redo();
  expect(first.getAttribute('clip-path')).toBe('url(#shared-3)');
  expect(original.outerHTML).toBe(before);
});

it('creates and edits marker definitions while keeping arrow paint aligned with the line', () => {
  const line = fixture('<line id="connector" x1="0" y1="10" x2="100" y2="10" stroke="#2563EB"/>');
  const svg = document.querySelector('svg')!;
  const session = sessionFor(line);

  session.apply([{ key: 'markerEnd', value: '__create-triangle' }]);
  const marker = svg.querySelector('marker')!;

  expect(marker.querySelector('polygon')?.getAttribute('fill')).toBe('#2563eb');
  expect(session.inspect('endMarkerShape').value).toBe('triangle');
  session.apply([
    { key: 'endMarkerShape', value: 'arrow' },
    { key: 'endMarkerOrientation', value: 'auto-start-reverse' },
    { key: 'endMarkerUnits', value: 'userSpaceOnUse' },
    { key: 'endMarkerWidth', value: 8 },
    { key: 'endMarkerHeight', value: 5 },
  ]);
  expect(marker.querySelector('path')?.getAttribute('fill')).toBe('none');
  expect(marker.querySelector('path')?.getAttribute('stroke')).toBe('#2563eb');
  expect(marker.getAttribute('orient')).toBe('auto-start-reverse');
  expect(marker.getAttribute('markerUnits')).toBe('userSpaceOnUse');
  expect(marker.getAttribute('markerWidth')).toBe('8');
  expect(marker.getAttribute('markerHeight')).toBe('5');

  session.apply([{ key: 'stroke', value: '#FF0000' }]);
  expect(marker.querySelector('path')?.getAttribute('stroke')).toBe('#FF0000');
  expect(line.getAttribute('stroke')).toBe('#FF0000');
});

it('keeps a non-uniformly resized image editable across rotations and undo', () => {
  const image = fixture('<image width="10" height="20" transform="matrix(1,0,0,1.0375,0,-9.75)"/>');

  mockOwnTransform(image);
  const session = sessionFor(image);

  for (const angle of [6, 12]) {
    session.apply([{ key: 'groupRotation', value: angle }]);
    session.endInteraction();
    expect(session.inspect('groupRotation').value).toBe(angle);
    const { a, b, c, d } = (image as SVGImageElement).getCTM()!;

    expect(Math.hypot(a, b)).toBeCloseTo(1, 5);
    expect(Math.hypot(c, d)).toBeCloseTo(1.0375, 5);
  }
  session.undo();
  expect(session.inspect('groupRotation').value).toBe(6);
});

it('still rejects independent rotation for a sheared image', () => {
  const image = fixture('<image width="10" height="20" transform="matrix(1,0,0.2,1,0,0)"/>');

  mockOwnTransform(image);
  const session = sessionFor(image);

  expect(session.inspect('groupRotation').disabledReason).toContain('剪切');
  expect(() => session.apply([{ key: 'groupRotation', value: 6 }])).toThrow();
  expect(image.getAttribute('transform')).toBe('matrix(1,0,0.2,1,0,0)');
});

it('rotates, mirrors and reorders geometry-only groups through shared controls', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<rect id="back" width="10" height="10"/><g id="group"><path d="M0 0L10 10Z"/><path d="M10 0L0 10Z"/></g><rect id="front" width="10" height="10"/>';
  document.body.append(svg);
  const group = svg.querySelector('#group')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  const parse = () => {
    const value = group.getAttribute('transform') ?? '';
    const matrix = /^matrix\(([^)]+)\)$/.exec(value);

    if (!matrix) {return identity();}
    const [a, b, c, d, e, f] = matrix[1].split(',').map(Number);

    return { a, b, c, d, e, f };
  };

  Object.assign(svg, { getCTM: identity });
  Object.assign(group, {
    getCTM: parse,
    getBBox: () => ({ x: 10, y: 10, width: 20, height: 20 }),
  });
  const session = sessionFor(group);

  expect(session.inspect('groupRotation').value).toBe(0);
  session.apply([{ key: 'groupRotation', value: 45 }]);
  expect(group.getAttribute('transform')).toMatch(/^matrix\(/);
  expect(session.inspect('groupRotation').value).toBeCloseTo(45, 5);
  expect(session.inspect('groupMirror').value).toBe('keep');
  session.apply([{ key: 'groupMirror', value: 'horizontal' }]);
  const mirrored = /^matrix\(([^)]+)\)$/.exec(group.getAttribute('transform') ?? '')!;
  const [a, b, c, d] = mirrored[1].split(',').map(Number);

  expect(a * d - b * c).toBeLessThan(0);
  session.apply([{ key: 'groupLayerOrder', value: 'front' }]);
  expect(Array.from(svg.children).at(-1)).toBe(group);
  session.apply([{ key: 'groupLayerOrder', value: 'back' }]);
  expect(Array.from(svg.children)[0]).toBe(group);
});

it.each([
  ['horizontal', -1, 1],
  ['vertical', 1, -1],
] as const)('flips %s in the expected direction and restores it on undo', (direction, expectedX, expectedY) => {
  const group = fixture('<g id="group"><rect x="10" y="20" width="30" height="40"/></g>');
  const root = document.querySelector('svg')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(root, { getCTM: identity });
  Object.assign(group, {
    getCTM: identity,
    getBBox: () => ({ x: 10, y: 20, width: 30, height: 40 }),
  });
  const session = sessionFor(group);
  const before = group.outerHTML;

  session.apply([{ key: 'groupMirror', value: direction }]);

  const match = /^matrix\(([^)]+)\)$/.exec(group.getAttribute('transform') ?? '');

  expect(match).not.toBeNull();
  const [a, , , d] = match![1].split(',').map(Number);

  expect(a).toBe(expectedX);
  expect(d).toBe(expectedY);
  session.undo();
  expect(group.outerHTML).toBe(before);
  session.redo();
  expect(group.getAttribute('transform')).toMatch(/^matrix\(/);
});

it('reads and edits text paint without losing SVG fill opacity', () => {
  const element = fixture('<text id="label" fill="#FF0000" fill-opacity="0.4">Text</text>');
  const session = sessionFor(element);
  const before = element.outerHTML;

  expect(session.inspect('textFill').value).toBe('rgba(255, 0, 0, 0.4)');
  session.apply([{ key: 'textFill', value: 'rgba(0, 0, 255, 0.4)' }]);
  expect(session.inspect('textFill').value).toBe('rgba(0, 0, 255, 0.4)');
  session.undo();
  expect(element.outerHTML).toBe(before);
  session.redo();
  expect(session.inspect('textFill').value).toBe('rgba(0, 0, 255, 0.4)');
});

it('combines embedded and inherited text paint alpha without applying either twice', () => {
  const element = fixture('<g fill-opacity="0.4"><text id="label" fill="rgba(255, 0, 0, 0.5)">Text</text></g>');
  const text = element.querySelector('text')!;
  const session = sessionFor(text);
  const before = element.outerHTML;

  expect(session.inspect('textFill').value).toBe('rgba(255, 0, 0, 0.2)');
  session.apply([{ key: 'textFill', value: 'rgba(0, 0, 255, 0.2)' }]);
  expect(session.inspect('textFill').value).toBe('rgba(0, 0, 255, 0.2)');
  expect(element.getAttribute('fill-opacity')).toBe('0.4');
  session.undo();
  expect(element.outerHTML).toBe(before);
});

it('reports mixed text paint when only fill opacity differs', () => {
  const element = fixture('<text><tspan fill="#FF0000" fill-opacity="0.4">A</tspan><tspan fill="#FF0000" fill-opacity="0.8">B</tspan></text>');
  const session = sessionFor(element);

  expect(session.inspect('textFill').mixed).toBe(true);
});

it('keeps text groups to supported rotation transforms and rejects mirroring', () => {
  const group = fixture('<g id="group" transform="translate(900 60)"><text x="10" y="20">Title</text></g>');
  const svg = document.querySelector('svg')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  const parse = () => {
    const value = group.getAttribute('transform') ?? '';
    const combined = /^translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)$/.exec(value);

    if (combined) {
      const angle = Number(combined[3]) * Math.PI / 180;

      return {
        a: Math.cos(angle),
        b: Math.sin(angle),
        c: -Math.sin(angle),
        d: Math.cos(angle),
        e: Number(combined[1]),
        f: Number(combined[2]),
      };
    }
    const translated = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(value);

    return translated
      ? { ...identity(), e: Number(translated[1]), f: Number(translated[2]) }
      : identity();
  };

  Object.assign(svg, { getCTM: identity });
  Object.assign(group, {
    getCTM: parse,
    getBBox: () => ({ x: 10, y: 10, width: 100, height: 20 }),
  });
  const session = sessionFor(group);

  session.apply([{ key: 'groupRotation', value: 15 }]);
  expect(group.getAttribute('transform')).toMatch(/^translate\([^)]+\) rotate\(15\)$/);
  expect(parse().e).toBeGreaterThan(850);
  expect(() => session.apply([{ key: 'groupMirror', value: 'horizontal' }])).toThrow(/文字/);
});

it('crops an image through the canonical nested viewport while keeping object geometry on the visible frame', () => {
  mockLoadedImage(200, 100);
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="10" y="20" width="200" height="100" href="image.png" preserveAspectRatio="xMidYMid meet"/></svg>';
  const image = document.querySelector('image')!;
  const svg = document.querySelector('svg')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  const bbox = function (this: Element) {
    return {
      x: Number(this.getAttribute('x') ?? 0),
      y: Number(this.getAttribute('y') ?? 0),
      width: Number(this.getAttribute('width') ?? 10),
      height: Number(this.getAttribute('height') ?? 10),
    };
  };

  Object.assign(svg, { getCTM: identity, getBBox: bbox });
  Object.assign(image, { getCTM: identity, getBBox: bbox });
  const session = sessionFor(image);
  const before = svg.outerHTML;

  session.apply([
    { key: 'imageCropX', value: 0.1 },
    { key: 'imageCropWidth', value: 0.8 },
  ]);
  const wrapper = image.parentElement!;

  expect(wrapper.localName).toBe('svg');
  expect(wrapper.getAttribute('viewBox')).toBe('0.1 0 0.8 1');
  expect(wrapper.getAttribute('x')).toBe('10');
  expect(image.getAttribute('x')).toBe('0');
  expect(image.getAttribute('preserveAspectRatio')).toBe('none');
  Object.assign(wrapper, {
    getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    getCTM: () => {
      const [vx, vy, vw, vh] = wrapper.getAttribute('viewBox')!.split(/\s+/).map(Number);
      const sx = Number(wrapper.getAttribute('width')) / vw;
      const sy = Number(wrapper.getAttribute('height')) / vh;
      const tx = Number(wrapper.getAttribute('x')) - vx * sx;
      const ty = Number(wrapper.getAttribute('y')) - vy * sy;
      const transform = wrapper.getAttribute('transform')?.match(/^matrix\(([^)]+)\)$/);
      const [a, b, c, d, e, f] = transform ? transform[1].split(',').map(Number) : [1, 0, 0, 1, 0, 0];

      return { a: a * sx, b: b * sx, c: c * sy, d: d * sy, e: a * tx + c * ty + e, f: b * tx + d * ty + f };
    },
  });
  expect(session.inspect('x').value).toBe(10);
  expect(session.inspect('width').value).toBe(200);
  session.apply([{ key: 'clipPath', value: '__create-ellipse' }]);
  expect(wrapper.getAttribute('data-pptx-crop')).toBe('1');
  expect(svg.querySelector('clipPath')?.getAttribute('clipPathUnits')).toBe('userSpaceOnUse');
  expect(svg.querySelector('clipPath ellipse')?.getAttribute('cx')).toBe('0.5');
  expect(svg.querySelector('clipPath ellipse')?.getAttribute('rx')).toBe('0.4');
  session.apply([{ key: 'clipPath', value: 'none' }]);
  expect(wrapper.hasAttribute('data-pptx-crop')).toBe(false);
  session.apply([{ key: 'x', value: 50 }]);
  expect(wrapper.getAttribute('transform')).toBe('matrix(1,0,0,1,40,0)');
  session.apply([{ key: 'imageCropX', value: 0 }]);
  session.apply([{ key: 'imageCropWidth', value: 1 }]);
  expect(image.parentElement).toBe(svg);
  expect(image.getAttribute('x')).toBe('10');
  expect(image.getAttribute('transform')).toBe('matrix(1,0,0,1,40,0)');
  expect(image.getAttribute('width')).toBe('200');
  expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  for (let index = 0; index < 6; index++) {session.undo();}
  expect(svg.outerHTML).toBe(before);
});

it('restores the original image aspect ratio after crop data is saved and reopened', () => {
  mockLoadedImage(200, 100);
  const image = fixture('<image id="photo" x="10" y="20" width="200" height="100" href="image.png" preserveAspectRatio="xMaxYMax slice"/>');
  const session = sessionFor(image);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  const saved = document.querySelector('svg')!.outerHTML;

  document.body.innerHTML = saved;
  const root = document.querySelector('svg')!;
  const reopened = root.querySelector('image')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  [root, ...Array.from(root.querySelectorAll('*'))].forEach(element => {
    Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 10, height: 20 }) });
  });
  const reopenedSession = sessionFor(reopened);

  reopenedSession.apply([{ key: 'imageCropX', value: 0 }]);

  expect(reopened.parentElement).toBe(root);
  expect(reopened.getAttribute('preserveAspectRatio')).toBe('xMaxYMax slice');
  reopenedSession.undo();
  expect(root.outerHTML).toBe(saved);
});

it('keeps a shaped image clip aligned when crop is changed and cleared', () => {
  const image = fixture('<image id="photo" x="10" y="20" width="200" height="100" href="image.png" preserveAspectRatio="none"/>');
  const root = document.querySelector('svg')!;
  const session = sessionFor(image);

  session.apply([{ key: 'clipPath', value: '__create-ellipse' }]);
  session.apply([{ key: 'imageCropX', value: 0.1 }, { key: 'imageCropWidth', value: 0.8 }]);
  let wrapper = image.parentElement!;
  let clip = root.querySelector('clipPath')!;
  let ellipse = clip.querySelector('ellipse')!;

  expect(wrapper.getAttribute('data-pptx-crop')).toBe('1');
  expect(clip.getAttribute('clipPathUnits')).toBe('userSpaceOnUse');
  expect(Number(ellipse.getAttribute('cx'))).toBeCloseTo(0.5);
  expect(Number(ellipse.getAttribute('rx'))).toBeCloseTo(0.4);

  session.apply([{ key: 'imageCropX', value: 0.2 }]);
  expect(Number(ellipse.getAttribute('cx'))).toBeCloseTo(0.6);
  expect(Number(ellipse.getAttribute('rx'))).toBeCloseTo(0.4);

  session.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropWidth', value: 1 }]);
  expect(image.parentElement).toBe(root);
  clip = root.querySelector('clipPath')!;
  ellipse = clip.querySelector('ellipse')!;
  expect(clip.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
  expect(Number(ellipse.getAttribute('cx'))).toBeCloseTo(0.5);
  expect(Number(ellipse.getAttribute('rx'))).toBeCloseTo(0.5);
  expect(image.getAttribute('clip-path')).toMatch(/^url\(#/);

  session.undo();
  wrapper = image.parentElement!;
  expect(wrapper.localName).toBe('svg');
  expect(wrapper.getAttribute('data-pptx-crop')).toBe('1');
  session.redo();
  expect(image.parentElement).toBe(root);
});

it('does not change another image sharing the same clip while cropping', () => {
  mockLoadedImage(200, 100);
  fixture('<defs><clipPath id="shared" clipPathUnits="objectBoundingBox"><ellipse cx="0.5" cy="0.5" rx="0.5" ry="0.5"/></clipPath></defs><image id="first" x="0" y="0" width="200" height="100" href="a.png" clip-path="url(#shared)"/><image id="second" x="250" y="0" width="200" height="100" href="b.png" clip-path="url(#shared)"/>');
  const root = document.querySelector('svg')!;
  const first = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;
  const original = root.outerHTML;
  const session = sessionFor(first);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);

  expect(second.getAttribute('clip-path')).toBe('url(#shared)');
  expect(root.querySelector('#shared')?.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
  expect(first.getAttribute('clip-path')).not.toBe('url(#shared)');
  expect(root.querySelectorAll('clipPath')).toHaveLength(2);
  session.undo();
  expect(root.outerHTML).toBe(original);
});

it('edits an existing SVG anchor through the object link field without creating wrappers', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML = '<a href="https://example.com"><text id="label">Read</text></a><text id="plain">No link</text>';
  document.body.append(svg);
  const label = svg.querySelector('text#label')!;

  Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  Object.assign(label, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, label, { handlers: PPT_FIELD_HANDLERS });

  expect(session.inspect('link').value).toBe('https://example.com');
  session.apply([{ key: 'link', value: 'https://openai.com' }]);
  expect(svg.querySelector('a')?.getAttribute('href')).toBe('https://openai.com');
  session.undo();
  expect(svg.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  session.apply([{ key: 'link', value: '' }]);
  expect(svg.querySelector('a')).toBeNull();
  expect(label.parentElement?.localName).toBe('svg');
  session.undo();
  expect(label.parentElement?.getAttribute('href')).toBe('https://example.com');
  expect(() => session.apply([{ key: 'link', value: 'javascript:alert(1)' }])).toThrow(/链接/);
  expect(() => session.apply([{ key: 'link', value: '#notes' }])).toThrow(/slide/);
  const plain = svg.querySelector('text#plain')!;

  Object.assign(plain, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const plainSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, plain, {
    handlers: PPT_FIELD_HANDLERS,
  });

  expect(plainSession.inspect('link').value).toBe('');
  plainSession.apply([{ key: 'link', value: '#slide-2' }]);
  expect(plain.parentElement?.localName).toBe('a');
  expect(plain.parentElement?.getAttribute('href')).toBe('#slide-2');
  plainSession.undo();
  expect(plain.parentElement?.localName).toBe('svg');
  expect(plain.parentElement?.getAttribute('href')).toBeNull();
});

it('edits a local use reference without exposing arbitrary href values', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><path id="one" d="M0 0L10 10"/><g id="two"><rect width="10" height="10"/></g></defs><use id="instance" href="#one" width="10" height="10"/>';
  document.body.append(svg);
  const use = svg.querySelector('use')!;

  Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  Object.assign(use, {
    getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, use, {
    handlers: PPT_FIELD_HANDLERS,
  });

  expect(session.inspect('useReference').value).toBe('one');
  session.apply([{ key: 'useReference', value: 'two' }]);
  expect(use.getAttribute('href')).toBe('#two');
  session.undo();
  expect(use.getAttribute('href')).toBe('#one');
  expect(() => session.apply([{ key: 'useReference', value: 'https://example.com/icon.svg#x' }])).toThrow(/ID/);
});

it('validates a use target without temporarily mutating the canvas node', () => {
  fixture('<defs><path id="one" d="M0 0L10 10"/><path id="two" d="M0 0L20 20"/></defs><use id="instance" href="#one"/>');
  const instance = document.getElementById('instance')!;
  const observer = new MutationObserver(() => {});

  observer.observe(instance, { attributes: true, attributeOldValue: true });

  const reason = PPT_FIELD_HANDLERS['ppt.use-reference'].validate!(instance, 'two', {
    kind: 'handler',
    name: 'ppt.use-reference',
    property: 'href',
  });

  expect(reason).toBeUndefined();
  expect(instance.getAttribute('href')).toBe('#one');
  expect(observer.takeRecords()).toEqual([]);
  observer.disconnect();
});

it('detects a use cycle that would be created by the proposed target', () => {
  fixture('<defs><path id="one" d="M0 0L10 10"/><use id="loop" href="#instance"/></defs><use id="instance" href="#one"/>');
  const instance = document.getElementById('instance')!;

  expect(() => sessionFor(instance).apply([{ key: 'useReference', value: 'loop' }])).toThrow(/循环/);
  expect(instance.getAttribute('href')).toBe('#one');
});

it('does not allow a use reference into a protected native object', () => {
  fixture('<defs><path id="one" d="M0 0L10 10"/></defs><g data-pptx-replace-with="chart"><path id="internal" d="M0 0L5 5"/></g><use id="instance" href="#one"/>');
  const instance = document.getElementById('instance')!;

  expect(() => sessionFor(instance).apply([{ key: 'useReference', value: 'internal' }])).toThrow(/原生|保护/);
  expect(instance.getAttribute('href')).toBe('#one');
});

it('continues to allow existing icon-backed use references', () => {
  fixture('<defs><path id="one" d="M0 0L10 10"/><g id="icon-group"><use data-icon="arrow" href="#one"/></g></defs><use id="instance" href="#one"/>');
  const instance = document.getElementById('instance')!;
  const session = sessionFor(instance);

  session.apply([{ key: 'useReference', value: 'icon-group' }]);
  expect(instance.getAttribute('href')).toBe('#icon-group');
  session.undo();
  expect(instance.getAttribute('href')).toBe('#one');
});

it('rejects a use target shadowed by another document element with the same id', () => {
  fixture('<defs><path id="one" d="M0 0L10 10"/><path id="target" d="M0 0L20 20"/></defs><use id="instance" href="#one"/>');
  const outside = document.createElement('div');

  outside.id = 'target';
  document.body.prepend(outside);
  const instance = document.getElementById('instance')!;
  const session = sessionFor(instance);

  expect(() => session.apply([{ key: 'useReference', value: 'target' }])).toThrow();
  expect(instance.getAttribute('href')).toBe('#one');
});

it('rejects unsupported symbol viewports and recursive local use cycles', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><symbol id="bad"><rect width="10" height="10"/></symbol><use id="a" href="#b"/><use id="b" href="#a"/></defs><use id="instance" href="#bad" width="10" height="10"/>';
  document.body.append(svg);
  const instance = svg.querySelector('#instance')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(instance, {
    getCTM: identity,
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, instance, {
    handlers: PPT_FIELD_HANDLERS,
  });

  expect(() => session.apply([{ key: 'useReference', value: 'bad' }])).toThrow(/viewBox/);
  expect(() => session.apply([{ key: 'useReference', value: 'a' }])).toThrow(/循环/);
  expect(instance.getAttribute('href')).toBe('#bad');
});

it('accepts the defer prefix on symbol aspect ratio and still rejects slice', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

  svg.innerHTML =
    '<defs><symbol id="deferred" viewBox="0 0 10 10" preserveAspectRatio="defer xMidYMid meet"><rect width="10" height="10"/></symbol><symbol id="sliced" viewBox="0 0 10 10" preserveAspectRatio="xMidYMid slice"><rect width="10" height="10"/></symbol></defs><use id="instance" href="#deferred" width="10" height="10"/>';
  document.body.append(svg);
  const instance = svg.querySelector('#instance')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(instance, {
    getCTM: identity,
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 10 }),
  });
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, instance, {
    handlers: PPT_FIELD_HANDLERS,
  });

  expect(() => session.apply([{ key: 'useReference', value: 'deferred' }])).not.toThrow();
  expect(() => session.apply([{ key: 'useReference', value: 'sliced' }])).toThrow(/slice/);
});

it('validates nested local use references and duplicate ids', () => {
  fixture(
    '<defs><g id="group"><use href="#leaf"/></g><path id="leaf" d="M0 0L1 1"/></defs><use id="instance" href="#group"/>',
  );
  const instance = document.getElementById('instance')!;

  expect(() => sessionFor(instance).apply([{ key: 'useReference', value: 'group' }])).not.toThrow();

  fixture('<defs><path id="leaf" d="M0 0L1 1"/><path id="leaf" d="M2 2L3 3"/></defs><use id="instance" href="#leaf"/>');
  expect(() =>
    sessionFor(document.getElementById('instance')!).apply([{ key: 'useReference', value: 'leaf' }]),
  ).toThrow(/重复 id/);
});

it('rejects duplicate ids anywhere in a local use instance or target subtree', () => {
  fixture(
    '<defs><g id="group"><path id="dup" d="M0 0L1 1"/><circle id="dup" r="1"/></g></defs><use id="instance" href="#group"/>',
  );
  expect(() =>
    sessionFor(document.getElementById('instance')!).apply([{ key: 'useReference', value: 'group' }]),
  ).toThrow(/重复/);

  fixture('<defs><path id="leaf" d="M0 0L1 1"/></defs><use id="dup" href="#leaf"/><use id="dup" href="#leaf"/>');
  expect(() => sessionFor(document.querySelectorAll('use')[0]).apply([{ key: 'useReference', value: 'leaf' }])).toThrow(
    /实例存在重复 id/,
  );
});

it('rejects protected metadata anywhere inside a local use target', () => {
  fixture(
    '<defs><g id="group"><path data-pptx-replace-with="chart" d="M0 0L1 1"/></g></defs><use id="instance" href="#group"/>',
  );

  expect(() =>
    sessionFor(document.getElementById('instance')!).apply([{ key: 'useReference', value: 'group' }]),
  ).toThrow(/受保护/);
});

it('reports group text mixed values, modifies descendants and redirects tspan alignment to its owning text', () => {
  const group = fixture(
    '<g id="g"><text id="a" font-size="10" style="font-size:10px">A</text><text id="b" font-size="20" style="font-size:20px">B</text></g>',
  );
  const session = sessionFor(group);

  expect(session.inspect('fontSize').mixed).toBe(true);
  session.apply([{ key: 'fontSize', value: 30 }]);
  expect(document.getElementById('a')!.getAttribute('font-size')).toBe('30');
  expect(document.getElementById('b')!.getAttribute('font-size')).toBe('30');
  session.undo();
  expect(session.inspect('fontSize').mixed).toBe(true);
  expect(session.isDirty).toBe(false);
  fixture('<text id="text" text-anchor="start"><tspan id="span">Span</tspan></text>');
  const span = document.getElementById('span')!;
  const spanSession = sessionFor(span);

  spanSession.apply([{ key: 'textAnchor', value: 'middle' }]);
  expect(document.getElementById('text')!.getAttribute('text-anchor')).toBe('middle');
  expect(span.hasAttribute('text-anchor')).toBe(false);
  spanSession.undo();
  expect(document.getElementById('text')!.getAttribute('text-anchor')).toBe('start');
});

it('does not report inherited text fill as mixed when parent and child formats differ', () => {
  const text = fixture(
    '<text id="title" fill="#1F2937" font-size="20" letter-spacing="0">Title<tspan>Second</tspan></text>',
  );
  const session = sessionFor(text);

  expect(session.inspect('textFill').mixed).toBe(false);
  expect(session.inspect('letterSpacing').mixed).toBe(false);
  expect(String(session.inspect('textFill').value).toLowerCase()).toMatch(/#1f2937|rgb\(\s*31,\s*41,\s*55\s*\)/);
  expect(session.inspect('fill').value).toBe('#1F2937');
  expect(session.inspect('fill-opacity').value).toBe(1);
});

it('preserves case-sensitive resource references when inspecting text fill', () => {
  const text = fixture('<text fill="url(#TextAccent)">Gradient</text>');
  const session = sessionFor(text);

  expect(session.inspect('textFill').value).toBe('url(#TextAccent)');
  expect(text.getAttribute('fill')).toBe('url(#TextAccent)');
});

it('edits mixed SVG letter spacing as one undoable text-style change', () => {
  const group = fixture(
    '<g id="g"><text id="a" letter-spacing="1" style="letter-spacing:1px">A</text><text id="b" letter-spacing="3" style="letter-spacing:3px">B</text></g>',
  );
  const session = sessionFor(group);
  const before = group.outerHTML;

  expect(session.inspect('letterSpacing').mixed).toBe(true);
  session.apply([{ key: 'letterSpacing', value: '2px' }]);
  expect(document.getElementById('a')!.getAttribute('letter-spacing')).toBe('2px');
  expect(document.getElementById('b')!.getAttribute('letter-spacing')).toBe('2px');
  session.undo();
  expect(group.outerHTML).toBe(before);
  expect(session.inspect('letterSpacing').mixed).toBe(true);
  session.redo();
  expect(document.getElementById('a')!.getAttribute('letter-spacing')).toBe('2px');
  session.endInteraction();
  session.apply([{ key: 'letterSpacing', value: 'normal' }]);
  expect(document.getElementById('a')!.getAttribute('letter-spacing')).toBe('0');
  session.undo();
  expect(document.getElementById('a')!.getAttribute('letter-spacing')).toBe('2px');
  expect(() => session.apply([{ key: 'letterSpacing', value: 'invalid' }])).toThrow();
  expect(document.getElementById('a')!.getAttribute('letter-spacing')).toBe('2px');
});

it('rejects negative tracking against the emitted DrawingML run advance', () => {
  const text = fixture('<text id="title" font-size="16">ii</text>');
  const session = sessionFor(text);

  expect(() => session.apply([{ key: 'letterSpacing', value: '-20' }])).toThrow(/推进量/);
  expect(text.hasAttribute('letter-spacing')).toBe(false);
  session.apply([{ key: 'letterSpacing', value: '-1' }]);
  expect(text.getAttribute('letter-spacing')).toBe('-1');
});

it('writes font-size units accepted by the PPT export contract', () => {
  const text = fixture('<text id="title" font-size="24">Title</text>');
  const session = sessionFor(text);
  const before = text.outerHTML;

  expect(session.inspect('fontSize').value).toBe('24');
  session.apply([{ key: 'fontSize', value: '12pt' }]);
  expect(text.getAttribute('font-size')).toBe('12pt');
  session.undo();
  expect(text.outerHTML).toBe(before);
  expect(() => session.apply([{ key: 'fontSize', value: '0pt' }])).toThrow(/正数/);
  expect(() => session.apply([{ key: 'fontSize', value: '0.1px' }])).toThrow(/1pt/);
  expect(() => session.apply([{ key: 'fontSize', value: '6000px' }])).toThrow(/4000pt/);
  expect(text.getAttribute('font-size')).toBe('24');
});

it('preserves paragraph spacing when editing line height, records unit metadata, and supports undo and redo', () => {
  const text = fixture(
    '<text id="paragraph" x="10" y="20">First<tspan x="10" dy="30" fill="red">Second</tspan><tspan x="10" dy="40">Third</tspan></text>',
  );
  const lines = Array.from(text.querySelectorAll('tspan'));
  const before = text.outerHTML;
  const session = sessionFor(text);

  expect(session.inspect('lineHeight').value).toBe('30px');
  session.apply([{ key: 'lineHeight', value: '40px' }]);
  // Change base line spacing from 30 to 40 while retaining the second line's extra paragraph gap of 10, yielding [40,50] rather than [40,40].
  expect(lines.map(line => line.getAttribute('dy'))).toEqual(['40', '50']);
  expect(lines[0].getAttribute('fill')).toBe('red');
  expect(text.querySelectorAll('tspan')[0]).toBe(lines[0]);
  // dy fully expresses px intent; multiline text needs no additional metadata.
  expect(text.hasAttribute('data-ppt-editor-line-height')).toBe(false);
  // Display px when no metadata is available and the actual baseline spacing is used.
  expect(session.inspect('lineHeight').value).toBe('40px');
  session.undo();
  expect(text.outerHTML).toBe(before);
  session.redo();
  expect(lines.map(line => line.getAttribute('dy'))).toEqual(['40', '50']);
  session.endInteraction();
  expect(() => session.apply([{ key: 'lineHeight', value: '0px' }])).toThrow();
  expect(lines.map(line => line.getAttribute('dy'))).toEqual(['40', '50']);
});

it('exposes ppt-master tspan dy in object attributes', () => {
  fixture(
    '<text id="paragraph"><tspan id="line" x="10" dy="28">Second</tspan></text>',
  );
  const line = document.getElementById('line')!;
  const session = sessionFor(line);

  expect(session.inspect('textDy').value).toBe(28);
  session.apply([{ key: 'textDy', value: 40 }]);
  expect(line.getAttribute('dy')).toBe('40');
  session.undo();
  expect(line.getAttribute('dy')).toBe('28');
});

it('computes ratio line height from the effective font size and keeps the ratio across font-size edits', () => {
  const text = fixture(
    '<text id="mixed" x="10" y="30" font-size="20">Leading <tspan font-weight="700">bold</tspan><tspan x="10" dy="28">Second line</tspan></text>',
  );
  const session = sessionFor(text);
  const second = Array.from(text.querySelectorAll('tspan')).pop()!;

  expect(session.inspect('lineHeight').value).toBe('28px');
  session.apply([{ key: 'lineHeight', value: '1.5' }]);
  // 20 * 1.5 = 30; Adjust the `dy` value to make the node bold without affecting its position.
  expect(second.getAttribute('dy')).toBe('30');
  expect(JSON.parse(text.getAttribute('data-ppt-editor-line-height') ?? '').lineHeight).toEqual({
    unit: 'ratio',
    value: 1.5,
  });
  expect(session.inspect('lineHeight').value).toBe('1.5');
  // Direct text nodes on <text> must also receive text-style edits alongside child tspans.
  session.apply([{ key: 'fontSize', value: 24 }]);
  expect(text.getAttribute('font-size')).toBe('24');
  expect(
    Array.from(text.querySelectorAll('tspan')).map(span =>
      span.getAttribute('font-size'),
    ),
  ).toEqual(['24', '24']);
  expect(second.getAttribute('dy')).toBe('36');
  expect(session.inspect('lineHeight').value).toBe('1.5');
  session.undo();
  expect(text.getAttribute('font-size')).toBe('20');
  expect(
    Array.from(text.querySelectorAll('tspan')).map(span =>
      span.getAttribute('font-size'),
    ),
  ).toEqual([null, null]);
  expect(second.getAttribute('dy')).toBe('30');
  session.redo();
  expect(second.getAttribute('dy')).toBe('36');
});

it('preserves multiline editing and ratio line-height metadata across moving text', () => {
  const text = fixture(
    '<text id="para" x="100" y="180" font-size="20">First<tspan id="l2" x="100" dy="28">Second</tspan><tspan id="l3" x="100" dy="28">Third</tspan></text>',
  );
  const svg = text.closest('svg')!;
  const l2 = document.getElementById('l2')!;
  const l3 = document.getElementById('l3')!;
  const identity = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

  Object.assign(svg, { getCTM: () => identity });
  Object.assign(text, {
    getCTM: () => identity,
    getBBox: () => ({
      x: Number(text.getAttribute('x') ?? 0),
      y: Number(text.getAttribute('y') ?? 0) - 20,
      width: 120,
      height: 76,
    }),
  });
  const session = sessionFor(text);

  session.apply([{ key: 'lineHeight', value: '1.5' }]);
  expect(session.inspect('lineHeight').value).toBe('1.5');
  session.apply([
    { key: 'x', value: 140 },
    { key: 'y', value: 200 },
  ]);
  expect(text.getAttribute('x')).toBe('140');
  expect(l2.getAttribute('x')).toBe('140');
  expect(l3.getAttribute('x')).toBe('140');
  expect(session.inspect('lineHeight').value).toBe('1.5');
  expect(session.inspect('multilineText').value).toBe('First\nSecond\nThird');

  session.undo();
  expect(text.getAttribute('x')).toBe('100');
  expect(l2.getAttribute('x')).toBe('100');
  expect(l3.getAttribute('x')).toBe('100');
  expect(session.inspect('lineHeight').value).toBe('1.5');

  session.redo();
  expect(text.getAttribute('x')).toBe('140');
  expect(l2.getAttribute('x')).toBe('140');
  expect(l3.getAttribute('x')).toBe('140');
});

it('records line-height intent for single-line text without inventing dy values', () => {
  const text = fixture('<text id="solo" x="10" y="20" font-size="20">Hello</text>');
  const session = sessionFor(text);

  expect(session.inspect('lineHeight').value).toBeNull();
  session.apply([{ key: 'lineHeight', value: '1.4' }]);
  expect(text.querySelectorAll('tspan').length).toBe(0);
  expect(JSON.parse(text.getAttribute('data-ppt-editor-line-height') ?? '').lineHeight).toEqual({
    unit: 'ratio',
    value: 1.4,
  });
  expect(session.inspect('lineHeight').value).toBe('1.4');
  session.undo();
  expect(text.hasAttribute('data-ppt-editor-line-height')).toBe(false);
});

it('rejects unsupported line-height units and invalid input without modifying the document', () => {
  const text = fixture('<text id="p" x="10" y="20">First<tspan x="10" dy="30">Second</tspan></text>');
  const before = text.outerHTML;
  const session = sessionFor(text);

  for (const value of ['2rem', '-2', 'abc', '0']) {
    expect(() => session.apply([{ key: 'lineHeight', value }])).toThrow();
    expect(text.outerHTML).toBe(before);
  }
});

it('ignores stale line-height metadata when the layout changes externally, without deleting it', () => {
  const text = fixture('<text id="p" x="10" y="20" font-size="20">First<tspan x="10" dy="30">Second</tspan></text>');
  const session = sessionFor(text);

  session.apply([{ key: 'lineHeight', value: '1.5' }]);
  // External direct modification of dy is not allowed; dy should be displayed as px, without deletion or modification.
  text.querySelector('tspan')!.setAttribute('dy', '34');
  expect(session.inspect('lineHeight').value).toBe('34px');
  expect(text.hasAttribute('data-ppt-editor-line-height')).toBe(true);
  // Perform a new calculation from the current layout and write the new valid intent.
  session.apply([{ key: 'lineHeight', value: '2' }]);
  expect(text.querySelector('tspan')!.getAttribute('dy')).toBe('40');
  expect(session.inspect('lineHeight').value).toBe('2');
});

it('disables line spacing for invalid absolute or nested positioned text and protected objects', () => {
  for (const content of [
    '<text id="p" x="10" y="20">First<tspan x="10" y="15">Second</tspan></text>',
    '<text id="p" x="10" y="20">First<tspan x="10" y="50" dy="10">Second</tspan></text>',
    '<text id="p" x="10" y="20">First<tspan x="10" dy="30"><tspan dy="10">Second</tspan></tspan></text>',
    '<text id="p" x="10" y="20">First<tspan x="10" dy="30" data-pptx-native-ref="protected">Second</tspan></text>',
  ]) {
    const text = fixture(content);
    const session = sessionFor(text);
    const before = text.outerHTML;

    expect(session.inspect('lineHeight').disabledReason).toBeTruthy();
    expect(() => session.apply([{ key: 'lineHeight', value: '40px' }])).toThrow();
    expect(text.outerHTML).toBe(before);
  }
});

it('edits multiline text and line spacing for absolute-y tspan lines', () => {
  const text = fixture(
    '<text id="p" x="488" y="428" font-size="20">第一行<tspan x="488" y="460">第二行</tspan><tspan x="488" y="492">第三行</tspan></text>',
  );
  const session = sessionFor(text);
  const before = text.outerHTML;

  expect(session.inspect('multilineText').value).toBe('第一行\n第二行\n第三行');
  expect(session.inspect('lineHeight').value).toBe('32px');

  session.apply([{ key: 'multilineText', value: '首行改\n二行改\n三行改\n四行新增' }]);
  const spans = Array.from(text.querySelectorAll('tspan'));

  expect(spans.map(span => span.getAttribute('y'))).toEqual(['460', '492', '524']);
  expect(spans.map(span => span.textContent)).toEqual(['二行改', '三行改', '四行新增']);

  session.apply([{ key: 'lineHeight', value: '40px' }]);
  expect(Array.from(text.querySelectorAll('tspan')).map(span => span.getAttribute('y'))).toEqual(['468', '508', '548']);

  session.undo();
  expect(Array.from(text.querySelectorAll('tspan')).map(span => span.getAttribute('y'))).toEqual(['460', '492', '524']);
  session.undo();
  expect(text.outerHTML).toBe(before);
});

it('accepts a zero-offset first run and preserves it when changing line spacing', () => {
  const text = fixture(
    '<text id="p" x="10" y="20"><tspan x="10" dy="0">First</tspan><tspan x="10" dy="30">Second</tspan></text>',
  );
  const session = sessionFor(text);
  const lines = Array.from(text.querySelectorAll('tspan'));

  expect(session.inspect('lineHeight').value).toBe('30px');
  session.apply([{ key: 'lineHeight', value: '42px' }]);
  expect(lines.map(line => line.getAttribute('dy'))).toEqual(['0', '42']);
  session.undo();
  expect(lines.map(line => line.getAttribute('dy'))).toEqual(['0', '30']);
});

it('edits simple multiline text and safely adds or removes trailing positioned lines', () => {
  const text = fixture('<text id="p" x="10" y="20">First<tspan x="10" dy="30" fill="red">Second</tspan></text>');
  const session = sessionFor(text);
  const span = text.querySelector('tspan')!;
  const before = text.outerHTML;

  expect(session.inspect('multilineText').value).toBe('First\nSecond');
  session.apply([{ key: 'multilineText', value: 'New first\nNew second' }]);
  expect(text.querySelector('tspan')).toBe(span);
  expect(span.getAttribute('fill')).toBe('red');
  expect(span.getAttribute('dy')).toBe('30');
  expect(text.textContent).toBe('New firstNew second');
  session.undo();
  expect(text.outerHTML).toBe(before);
  session.redo();
  expect(text.textContent).toBe('New firstNew second');
  session.endInteraction();
  session.apply([{ key: 'multilineText', value: 'Changed first\nChanged second\nNew third' }]);
  expect(text.textContent).toBe('Changed firstChanged secondNew third');
  expect(text.querySelectorAll('tspan')).toHaveLength(2);
  expect(Array.from(text.querySelectorAll('tspan')).map(line => line.getAttribute('dy'))).toEqual(['30', '30']);
  session.undo();
  expect(text.querySelectorAll('tspan')).toHaveLength(1);
  expect(text.textContent).toBe('New firstNew second');
  session.apply([{ key: 'multilineText', value: 'New first' }]);
  expect(text.querySelectorAll('tspan')).toHaveLength(0);
  expect(text.textContent).toBe('New first');
  session.undo();
  expect(text.querySelectorAll('tspan')).toHaveLength(1);
  expect(text.textContent).toBe('New firstNew second');
  session.apply([{ key: 'multilineText', value: 'First\n\nThird' }]);
  expect(text.querySelectorAll('tspan')).toHaveLength(2);
  expect(text.querySelectorAll('tspan')[0].textContent).toBe('\u00A0');
  expect(text.querySelectorAll('tspan')[1].textContent).toBe('Third');
  expect(session.inspect('multilineText').value).toBe('First\n\nThird');
  session.undo();
  expect(text.textContent).toBe('New firstNew second');
  session.apply([{ key: 'multilineText', value: '' }]);
  expect(text.querySelectorAll('tspan')).toHaveLength(0);
  expect(text.textContent).toBe('');
  expect(session.inspect('text').value).toBe('');
  session.apply([{ key: 'text', value: 'Re-entered' }]);
  expect(text.textContent).toBe('Re-entered');
  session.undo();
  expect(text.textContent).toBe('');
  session.undo();
  expect(text.querySelectorAll('tspan')).toHaveLength(1);
  expect(text.textContent).toBe('New firstNew second');
});

it('keeps tspan-wrapped multiline text editable after clearing, re-typing, adding blank lines, and undo/redo', () => {
  const text = fixture(
    '<text id="ai-p" x="10" y="20" font-size="20"><tspan x="10" y="20">First</tspan><tspan x="10" y="48">Second</tspan></text>',
  );
  const session = sessionFor(text);

  expect(session.inspect('multilineText').value).toBe('First\nSecond');
  session.apply([{ key: 'multilineText', value: '' }]);
  expect(text.querySelectorAll('tspan')).toHaveLength(1);
  expect(text.querySelectorAll('tspan')[0].textContent).toBe('\u00A0');
  expect(session.inspect('multilineText').value).toBe('');
  expect(session.inspect('multilineText').disabledReason).toBeUndefined();

  session.endInteraction();
  session.apply([{ key: 'multilineText', value: 'Rebuilt first' }]);
  expect(session.inspect('multilineText').value).toBe('Rebuilt first');

  session.endInteraction();
  session.apply([{ key: 'multilineText', value: '\nMiddle\n\nLast' }]);
  expect(text.querySelectorAll('tspan')).toHaveLength(4);
  expect(session.inspect('multilineText').value).toBe('\nMiddle\n\nLast');
  expect(Array.from(text.querySelectorAll('tspan')).map(span => Number(span.getAttribute('y')))).toEqual([
    20, 48, 76, 104,
  ]);

  session.undo();
  expect(session.inspect('multilineText').value).toBe('Rebuilt first');
  session.redo();
  expect(session.inspect('multilineText').value).toBe('\nMiddle\n\nLast');
});

it('does not rewrite imported break-only lines while the exporter collapses them', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">First<tspan x="10" dy="30"></tspan><tspan x="10" dy="30">Third</tspan></text>',
  );
  const before = text.outerHTML;
  const session = sessionFor(text);

  expect(session.inspect('multilineText').disabledReason).toBeTruthy();
  expect(() =>
    session.apply([{ key: 'multilineText', value: 'Changed\n\nChanged third' }]),
  ).toThrow();
  expect(text.outerHTML).toBe(before);
});

it('preserves inline run structure while editing supported multiline text', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">First<tspan fill="red">emphasis</tspan><tspan x="10" dy="30">Second</tspan></text>',
  );
  const session = sessionFor(text);
  const before = text.outerHTML;
  const red = text.querySelector('tspan[fill="red"]')!;

  expect(session.inspect('multilineText').value).toBe('Firstemphasis\nSecond');
  session.apply([{ key: 'multilineText', value: 'New first text\nNew second' }]);
  expect(text.querySelector('tspan[fill="red"]')).toBe(red);
  expect(text.textContent).toBe('New first textNew second');
  session.undo();
  expect(text.outerHTML).toBe(before);
});

it('preserves nested inline tspan styling while editing supported multiline text', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">First<tspan fill="red">A<tspan font-weight="700">B</tspan></tspan><tspan x="10" dy="30">Second</tspan></text>',
  );
  const session = sessionFor(text);
  const outer = text.querySelector('tspan[fill="red"]')!;
  const nested = outer.querySelector('tspan[font-weight="700"]')!;

  expect(session.inspect('multilineText').value).toBe('FirstAB\nSecond');
  session.apply([{ key: 'multilineText', value: 'New first text\nNew second' }]);
  expect(text.querySelector('tspan[fill="red"]')).toBe(outer);
  expect(text.querySelector('tspan[font-weight="700"]')).toBe(nested);
  expect(text.textContent).toBe('New first textNew second');
});

it('preserves inline anchors and nested runs while editing supported multiline text', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">Read <a href="https://example.com"><tspan font-weight="700">the guide</tspan></a><tspan x="10" dy="30">Next line</tspan></text>',
  );
  const session = sessionFor(text);
  const anchor = text.querySelector('a')!;
  const linkedRun = anchor.querySelector('tspan')!;

  expect(session.inspect('multilineText').value).toBe('Read the guide\nNext line');
  session.apply([
    {
      key: 'multilineText',
      value: 'Read the updated guide\nNext line',
    },
  ]);
  expect(text.querySelector('a')).toBe(anchor);
  expect(anchor.getAttribute('href')).toBe('https://example.com');
  expect(anchor.querySelector('tspan')).toBe(linkedRun);
  expect(text.textContent).toBe('Read the updated guideNext line');
});

it('keeps inline formula runs read-only when editing surrounding text', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">Energy <tspan data-pptx-inline-formula="E=mc^2">E=mc²</tspan><tspan x="10" dy="30">Next line</tspan></text>',
  );
  const session = sessionFor(text);
  const before = text.outerHTML;

  expect(session.inspect('multilineText').disabledReason).toBeTruthy();
  expect(() => session.apply([{ key: 'multilineText', value: 'Changed\nNext line' }])).toThrow();
  expect(text.outerHTML).toBe(before);
});

it('keeps multiline text disabled for protected runs', () => {
  const text = fixture(
    '<text id="p" x="10" y="20">First<tspan x="10" dy="30" data-pptx-native-ref="protected">Second</tspan></text>',
  );
  const session = sessionFor(text);
  const before = text.outerHTML;

  expect(session.inspect('multilineText').disabledReason).toBeTruthy();
  expect(() => session.apply([{ key: 'multilineText', value: 'New\nContent' }])).toThrow();
  expect(text.outerHTML).toBe(before);
});

it('scales a text group through the ppt-master matrix path', () => {
  const group = fixture('<g id="g"><text>Text</text></g>');
  const session = sessionFor(group);

  expect(session.inspect('width').disabledReason).toBeUndefined();
  session.apply([{ key: 'width', value: 20 }]);
  expect(group.getAttribute('transform')).toMatch(/^matrix\(/);
});

it('round-trips tspan reparenting, created text wrappers and node identity through undo, redo and reset', () => {
  const prototype = window.SVGElement.prototype;
  const methods = {
    getCTM: function () {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    getBBox: function () {
      return { x: 10, y: 5, width: 100, height: 20 };
    },
    getStartPositionOfChar: function () {
      return { x: 10, y: 20 };
    },
    getComputedTextLength: function () {
      return 100;
    },
  };
  const previous = Object.fromEntries(
    Object.keys(methods).map(name => [name, Object.getOwnPropertyDescriptor(prototype, name)]),
  );

  Object.entries(methods).forEach(([name, value]) =>
    Object.defineProperty(prototype, name, { value, configurable: true, writable: true }),
  );
  try {
    fixture(
      '<text id="text" font-size="20"><tspan id="one" x="10" y="20">One</tspan><tspan id="two" dy="30">Two</tspan></text>',
    );
    const span = document.getElementById('one')!;
    const root = document.querySelector('svg')!;
    const before = root.outerHTML;
    const session = sessionFor(span);

    session.apply([{ key: 'x', value: 50 }]);
    expect(span.parentElement?.id).toBe('one-object');
    session.undo();
    expect(root.outerHTML).toBe(before);
    expect(session.isDirty).toBe(false);
    session.redo();
    expect(document.getElementById('one')).toBe(span);
    expect(span.parentElement?.id).toBe('one-object');
    session.reset();
    expect(root.outerHTML).toBe(before);
    expect(session.isDirty).toBe(false);
    session.undo();
    expect(span.parentElement?.id).toBe('one-object');
    session.redo();
    expect(root.outerHTML).toBe(before);
  } finally {
    Object.keys(methods).forEach(name => {
      if (previous[name]) {
        Object.defineProperty(prototype, name, previous[name]);
      } else {
        Reflect.deleteProperty(prototype, name);
      }
    });
  }
});

it('disables width and height fields on text elements to avoid glyph stretching', () => {
  fixture('<text id="title" x="10" y="30" font-size="24">Hello</text>');
  const title = document.getElementById('title')!;
  const session = sessionFor(title);

  expect(session.inspect('width').disabledReason).toBe('文字请通过字号调整大小');
  expect(session.inspect('height').disabledReason).toBe('文字请通过字号调整大小');
  expect(session.inspect('x').disabledReason).toBeUndefined();
});

it('normalizes keyword font-weight values and removes the attribute when reset to default', () => {
  fixture('<text id="b" x="10" y="30" font-weight="bold">Bold</text><text id="n" x="10" y="60" font-weight="normal">Normal</text>');
  const bold = document.getElementById('b')!;
  const boldSession = sessionFor(bold);

  expect(boldSession.inspect('fontWeight').value).toBe('700');
  expect(sessionFor(document.getElementById('n')!).inspect('fontWeight').value).toBe('400');

  boldSession.apply([{ key: 'fontWeight', value: '' }]);
  expect(bold.hasAttribute('font-weight')).toBe(false);
  boldSession.undo();
  expect(bold.getAttribute('font-weight')).toBe('bold');
});
