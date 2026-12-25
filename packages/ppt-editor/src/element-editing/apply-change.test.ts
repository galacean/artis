// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { applyPPTElementChange } from './apply-change';
import { readPPTElement } from './read-element';

afterEach(() => {
  document.body.replaceChildren();
});
function target (content: string) {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${content}</svg>`;

  return document.querySelector('svg')!.firstElementChild!;
}

describe('PPT SVG object editing', () => {
  it('edits an existing path attribute and restores it exactly', () => {
    const element = target('<path id="p" d="M0 0L10 20"/>');
    const undo = applyPPTElementChange(element, { kind: 'attribute', name: 'd', value: 'M0 0L20 30' });

    expect(element.getAttribute('d')).toBe('M0 0L20 30');
    undo();
    expect(element.getAttribute('d')).toBe('M0 0L10 20');
  });

  it.each(['id', 'class', 'href', 'xlink:href', 'onclick', 'data-pptx-ref', 'data-artis-test'])('protects %s', name => {
    const element = target('<rect id="box" width="10"/>');
    const before = element.outerHTML;

    expect(() => applyPPTElementChange(element, { kind: 'attribute', name, value: 'changed' })).toThrow();
    expect(element.outerHTML).toBe(before);
  });

  it('does not allow adding arbitrary attributes or unsafe values', () => {
    const element = target('<rect fill="red" width="10"/>');

    for (const change of [
      { name: 'unknown', value: 'value' },
      { name: 'fill', value: 'url(https://outside/image)' },
      { name: 'width', value: 'Infinity' },
      { name: 'width', value: '-3' },
    ]) {
      expect(() => applyPPTElementChange(element, { kind: 'attribute', ...change })).toThrow();
    }
    expect(element.getAttribute('width')).toBe('10');
  });

  it('preserves multi-line structure while editing one leaf', () => {
    const element = target('<text><tspan>One</tspan><tspan>Two</tspan></text>');

    expect(readPPTElement(element).text).toBeUndefined();
    expect(() => applyPPTElementChange(element, { kind: 'text', value: 'lost' })).toThrow();
    const span = element.firstElementChild!;
    const oldNode = span.firstChild;
    const undo = applyPPTElementChange(span, { kind: 'text', value: 'Changed' });

    expect(element.lastElementChild?.textContent).toBe('Two');
    undo();
    expect(span.firstChild).toBe(oldNode);
  });

  it('reads inherited and mixed group text styles and changes every text run as one undo', () => {
    const group = target('<g style="font-size:18px"><text>A</text><text><tspan style="font-size:24px">B</tspan></text></g>');
    const before = group.outerHTML;

    expect(readPPTElement(group).textStyles?.['font-size'].mixed).toBe(true);
    const undo = applyPPTElementChange(group, { kind: 'text-style', name: 'font-size', value: '32' });

    expect(readPPTElement(group).textStyles?.['font-size']).toEqual({ value: '32', mixed: false });
    undo();
    expect(group.outerHTML).toBe(before);
  });

  it('rejects non-exportable important inline styles before changing the DOM', () => {
    const element = target('<rect fill="red" style="opacity:0.5"/>');
    const before = element.outerHTML;

    expect(() => applyPPTElementChange(element, { kind: 'attribute', name: 'style', value: 'fill:blue !important' })).toThrow();
    expect(element.outerHTML).toBe(before);
  });

  it('protects native content even when the selected object is its ancestor', () => {
    const group = target('<g><rect data-pptx-source-ref="native" width="10"/></g>');

    expect(readPPTElement(group).readOnlyReason).toContain('原生 PPT');
    expect(() => applyPPTElementChange(group, { kind: 'attribute', name: 'transform', value: 'translate(10)' })).toThrow();
  });

  it('clears an inline geometry override and restores it on undo', () => {
    const element = target('<rect width="10" style="width: 20px; opacity: 0.5"/>');
    const before = element.outerHTML;
    const undo = applyPPTElementChange(element, { kind: 'attribute', name: 'width', value: '30' });

    expect(element.getAttribute('width')).toBe('30');
    expect((element as SVGElement).style.width).not.toBe('20px');
    undo();
    expect(element.outerHTML).toBe(before);
  });

  it('rejects a detached target' , () => {
    const element = target('<text>Old</text>');

    element.remove();
    expect(() => applyPPTElementChange(element, { kind: 'text', value: 'New' })).toThrow();
  });
});

it('styles textPath content without flattening its structure', () => {
  const element = target('<text><textPath href="#curve">On a path</textPath></text>');
  const before = element.outerHTML;

  expect(readPPTElement(element).textStyles).toBeDefined();
  const undo = applyPPTElementChange(element, { kind: 'text-style', name: 'font-size', value: '30' });

  expect(element.querySelector('textPath')?.textContent).toBe('On a path');
  undo();
  expect(element.outerHTML).toBe(before);
});

it('keeps tspan alignment on its containing text object for native PPT export', () => {
  const text = target('<text><tspan id="run">Run</tspan></text>');
  const span = text.firstElementChild!;
  const undo = applyPPTElementChange(span, { kind: 'text-style', name: 'text-anchor', value: 'middle' });

  expect(span.hasAttribute('text-anchor')).toBe(false);
  expect(text.getAttribute('text-anchor')).toBe('middle');
  undo();
  expect(text.hasAttribute('text-anchor')).toBe(false);
});

it('adjusts text and line-starting tspan x so changing text-anchor keeps the bounding box in place', () => {
  const text = target(
    '<text x="724" y="225">Line 1<tspan x="724" dy="30" text-anchor="start">Line 2</tspan><tspan font-weight="700">Inline</tspan></text>',
  );
  const line2 = text.children[0];
  const inlineSpan = text.children[1];

  Object.defineProperty(text, 'getBBox', {
    configurable: true,
    value: () => ({ x: 724, y: 205, width: 400, height: 60 }),
  });

  const undoCenter = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'middle' });

  expect(text.getAttribute('text-anchor')).toBe('middle');
  expect(text.getAttribute('x')).toBe('924');
  expect(line2.getAttribute('x')).toBe('924');
  expect(line2.hasAttribute('text-anchor')).toBe(false);
  expect(inlineSpan.hasAttribute('x')).toBe(false);

  const undoRight = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'end' });

  expect(text.getAttribute('text-anchor')).toBe('end');
  expect(text.getAttribute('x')).toBe('1124');
  expect(line2.getAttribute('x')).toBe('1124');

  const undoLeft = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'start' });

  expect(text.getAttribute('text-anchor')).toBe('start');
  expect(text.getAttribute('x')).toBe('724');
  expect(line2.getAttribute('x')).toBe('724');

  undoLeft();
  expect(text.getAttribute('x')).toBe('1124');
  undoRight();
  expect(text.getAttribute('x')).toBe('924');
  undoCenter();
  expect(text.getAttribute('x')).toBe('724');
  expect(line2.getAttribute('x')).toBe('724');
  expect(line2.getAttribute('text-anchor')).toBe('start');
  expect(text.hasAttribute('text-anchor')).toBe(false);
});

it('keeps distinct x columns aligned within their own bounds instead of collapsing onto one x', () => {
  const text = target(
    '<text x="80" y="540"><tspan font-size="40">50 岁</tspan><tspan x="244" font-size="18">—— 关系最满意的人</tspan></text>',
  );
  const first = text.children[0];
  const second = text.children[1];

  Object.defineProperty(first, 'getNumberOfChars', { configurable: true, value: () => 4 });
  Object.defineProperty(first, 'getExtentOfChar', {
    configurable: true,
    value: (i: number) => ({ x: 80 + i * 25, y: 500, width: 25, height: 40 }),
  });
  Object.defineProperty(second, 'getNumberOfChars', { configurable: true, value: () => 10 });
  Object.defineProperty(second, 'getExtentOfChar', {
    configurable: true,
    value: (i: number) => ({ x: 244 + i * 20, y: 520, width: 20, height: 20 }),
  });

  const undoCenter = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'middle' });

  expect(text.getAttribute('text-anchor')).toBe('middle');
  expect(text.getAttribute('x')).toBe('130');
  expect(second.getAttribute('x')).toBe('344');

  const undoEnd = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'end' });

  expect(text.getAttribute('x')).toBe('180');
  expect(second.getAttribute('x')).toBe('444');

  const undoStart = applyPPTElementChange(text, { kind: 'text-style', name: 'text-anchor', value: 'start' });

  expect(text.getAttribute('x')).toBe('80');
  expect(second.getAttribute('x')).toBe('244');

  undoStart();
  undoEnd();
  undoCenter();
  expect(text.getAttribute('x')).toBe('80');
  expect(second.getAttribute('x')).toBe('244');
  expect(text.hasAttribute('text-anchor')).toBe(false);
});

it('sets, clears, and restores text-decoration across text and tspans', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="p" x="10" y="30" text-decoration="underline">A<tspan x="10" dy="24" text-decoration="underline">B</tspan></text></svg>';
  const text = document.getElementById('p')!;
  const span = text.querySelector('tspan')!;

  const undoNone = applyPPTElementChange(text, { kind: 'text-style', name: 'text-decoration', value: 'none' });

  expect(text.getAttribute('text-decoration')).toBe('none');
  expect(span.getAttribute('text-decoration')).toBe('none');

  undoNone();
  expect(text.getAttribute('text-decoration')).toBe('underline');
  expect(span.getAttribute('text-decoration')).toBe('underline');
});
