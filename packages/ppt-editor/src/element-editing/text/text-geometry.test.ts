// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { prepareTextGeometry, textGeometryReason } from './text-geometry';

const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

afterEach(() => {
  document.body.replaceChildren();
});

it('keeps the selected tspan, stabilizes other baselines and restores the original structure', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="parent"><text id="title" font-size="18"><tspan id="one" x="10" y="20">One</tspan><tspan id="two" dy="30">Two</tspan></text></g></svg>';
  const svg = document.querySelector('svg')!;
  const group = document.querySelector('g')!;
  const text = document.querySelector('text')!;
  const first = document.getElementById('one') as unknown as SVGElement;
  const second = document.getElementById('two')!;
  const before = group.cloneNode(true);

  for (const element of [svg, group, text]) {
    Object.assign(element, { getCTM: identity });
  }
  Object.assign(text, { getBBox: () => ({ x: 10, y: 5, width: 100, height: 60 }) });
  Object.assign(first, { getStartPositionOfChar: () => ({ x: 10, y: 20 }) });
  Object.assign(second, { getStartPositionOfChar: () => ({ x: 10, y: 50 }) });
  const result = prepareTextGeometry(first);

  expect(result.target.localName).toBe('text');
  expect(first.parentElement).toBe(result.target);
  expect(document.getElementById('one')).toBe(first);
  expect(second.getAttribute('y')).toBe('50');
  expect(second.hasAttribute('dy')).toBe(false);
  expect(result.target.id).toBe('one-object');
  result.undo();
  expect(group.isEqualNode(before)).toBe(true);
  expect(document.getElementById('one')).toBe(first);
});

it('refuses complex text positioning before changing any node', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><text>prefix<tspan id="run" x="1 2">Run</tspan></text></svg>';
  const element = document.getElementById('run') as unknown as SVGElement;
  const before = document.querySelector('svg')!.outerHTML;

  expect(textGeometryReason(element)).toContain('混合');
  expect(() => prepareTextGeometry(element)).toThrow();
  expect(document.querySelector('svg')!.outerHTML).toBe(before);
});
