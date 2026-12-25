// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyPPTElementChange } from '../apply-change';
import { capturePPTBaselineGeometry, readPPTBaselineGeometry, readGeometry, readPPTSelectionBounds, readRenderGeometry, renderGeometryTransform } from './geometry';

afterEach(() => {
  Reflect.deleteProperty(document.defaultView!, 'frameElement');
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
function matrix(values: number[]) {
  const [a, b, c, d, e, f] = values;

  return { a, b, c, d, e, f };
}
function fixture(child = [2, 0, 0, 2, 30, 40], parent = [2, 0, 0, 2, 10, 0]) {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g><path d="M0 0L10 20"/></g></svg>';
  const svg = document.querySelector('svg')!;
  const group = document.querySelector('g')!;
  const element = document.querySelector('path')!;

  Object.assign(svg, { getCTM: () => matrix([2, 0, 0, 2, 10, 0]) });
  Object.assign(group, { getCTM: () => matrix(parent) });
  Object.assign(element, { getCTM: () => matrix(child), getBBox: () => ({ x: 0, y: 0, width: 10, height: 20 }) });

  return { element, group };
}

describe('PPT geometry in rendered SVG coordinates', () => {
  it('retains original geometry across edits and rescales it when the SVG viewport changes', () => {
    const { element } = fixture();
    const root = document.querySelector('svg')!;
    const baseline = element.cloneNode(true) as Element;

    capturePPTBaselineGeometry(element, baseline);
    expect(readPPTBaselineGeometry(baseline)).toEqual({ x: 30, y: 40, width: 20, height: 40 });
    Object.assign(element, { getCTM: () => matrix([4, 0, 0, 4, 80, 100]) });
    expect(readPPTBaselineGeometry(baseline)).toEqual({ x: 30, y: 40, width: 20, height: 40 });
    Object.assign(root, { getCTM: () => matrix([3, 0, 0, 3, 15, 0]) });
    expect(readPPTBaselineGeometry(baseline)).toEqual({ x: 45, y: 60, width: 30, height: 60 });
  });
  it('captures browser bounding boxes whose coordinates are prototype properties', () => {
    const { element } = fixture();
    const box = Object.create({ x: 0, y: 0, width: 10, height: 20 });

    Object.assign(element, { getBBox: () => box });
    const baseline = element.cloneNode(true) as Element;

    capturePPTBaselineGeometry(element, baseline);
    expect(readPPTBaselineGeometry(baseline)).toEqual({ x: 30, y: 40, width: 20, height: 40 });
  });
  it('matches ppt-master computeRenderBox', () => {
    expect(readRenderGeometry(fixture().element)).toEqual({
      x: 30,
      y: 40,
      width: 20,
      height: 40,
    });
  });
  it('does not change SVG coordinates when the host iframe is zoomed', () => {
    Object.defineProperty(document.defaultView!, 'frameElement', {
      configurable: true,
      value: {
        clientWidth: 1000,
        clientHeight: 500,
        getBoundingClientRect: () => ({
          width: 500,
          height: 250,
        }),
      },
    });

    expect(readRenderGeometry(fixture().element)).toEqual({
      x: 30,
      y: 40,
      width: 20,
      height: 40,
    });
  });
  it('moves an object through a scaled parent and restores the exact prior transform', () => {
    const { element } = fixture([4, 0, 0, 4, 30, 40], [4, 0, 0, 4, 10, 0]);
    const undo = applyPPTElementChange(element, { kind: 'move', x: 50, y: 60 });

    expect(element.getAttribute('transform')).toBe('matrix(1,0,0,1,10,15)');
    undo();
    expect(element.hasAttribute('transform')).toBe(false);
  });
  it('resizes around the rendered top left', () => {
    const { element } = fixture();

    applyPPTElementChange(element, { kind: 'resize', width: 20, height: 60 });
    expect(element.getAttribute('transform')).toBe('matrix(1,0,0,1.5,10,20)');
  });
  it('refuses a singular parent or invalid size without touching the DOM', () => {
    const { element } = fixture([2, 0, 0, 2, 30, 40], [0, 0, 0, 0, 10, 0]);
    const before = element.outerHTML;

    expect(() => applyPPTElementChange(element, { kind: 'move', x: 2, y: 4 })).toThrow();
    expect(element.outerHTML).toBe(before);
    const other = fixture().element;

    expect(() => applyPPTElementChange(other, { kind: 'resize', width: -1, height: 20 })).toThrow();
  });
});

it.each([
  [
    'without an authored transform',
    [600, 0, 0, 300, -50, 120],
    { x: 100, y: 120, width: 300, height: 300 },
    'matrix(1,0,0,1,50,0)',
  ],
  [
    'with a rotated authored transform',
    [0, 600, -300, 0, 380, -20],
    { x: 80, y: 130, width: 300, height: 300 },
    'matrix(0,1,-1,0,550,30)',
  ],
] as const)('reads and moves the visible image crop frame %s', (_name, ctm, expected, moved) => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;
  const image = wrapper.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(wrapper, { getCTM: () => matrix([...ctm]), getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) });

  expect(readGeometry(image)).toEqual(expected);
  expect(readRenderGeometry(image)).toEqual(expected);
  expect(renderGeometryTransform(wrapper, { kind: 'move', x: expected.x + 50, y: expected.y })).toBe(moved);
});

it('reads crop viewport coordinates separated by commas', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg x="100" y="120" width="300" height="300" viewBox="0.25,0,0.5,1" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;
  const image = wrapper.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(wrapper, { getCTM: () => matrix([600, 0, 0, 300, -50, 120]), getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) });

  expect(readRenderGeometry(image)).toEqual({ x: 100, y: 120, width: 300, height: 300 });
});

it('uses browser-resolved lengths for a percentage crop viewport', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><svg x="10%" y="20%" width="50%" height="25%" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;
  const image = wrapper.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(wrapper, {
    x: { baseVal: { value: 80 } },
    y: { baseVal: { value: 120 } },
    width: { baseVal: { value: 400 } },
    height: { baseVal: { value: 150 } },
    getCTM: () => matrix([800, 0, 0, 150, -120, 120]),
    getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }),
  });

  expect(readRenderGeometry(image)).toEqual({ x: 80, y: 120, width: 400, height: 150 });
  expect(renderGeometryTransform(wrapper, { kind: 'move', x: 130, y: 120 })).toBe('matrix(1,0,0,1,50,0)');
});

it('resizes a crop frame without multiplying its viewport transform twice', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(wrapper, { getCTM: () => matrix([600, 0, 0, 300, -50, 120]), getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) });

  expect(renderGeometryTransform(wrapper, { kind: 'resize', width: 450, height: 300 })).toBe('matrix(1.5,0,0,1,-50,0)');
});

it('uses the visible crop viewport for the existing selection overlay', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;
  const image = wrapper.querySelector('image')!;

  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -40, 140]) });
  vi.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(-40, 140, 600, 300));

  const bounds = readPPTSelectionBounds(image);

  expect({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }).toEqual({ x: 110, y: 140, width: 300, height: 300 });
});

it('uses visible crop frames for an image-only group and its resize transform', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png" x="0" y="0" width="1" height="1"/></svg></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: 120, width: 600, height: 300 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  expect(readRenderGeometry(group)).toEqual({ x: 100, y: 120, width: 300, height: 300 });
  const selection = readPPTSelectionBounds(group);

  expect({ x: selection.x, y: selection.y, width: selection.width, height: selection.height }).toEqual({ x: 100, y: 120, width: 300, height: 300 });
  expect(renderGeometryTransform(group, { kind: 'resize', width: 450, height: 300 })).toBe('matrix(1.5,0,0,1,-50,0)');
});

it('combines visible crop frames with ordinary group objects', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg><rect x="20" y="40" width="50" height="50"/></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const rect = group.querySelector('rect')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: 0, width: 600, height: 420 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  Object.assign(rect, { getScreenCTM: identity, getBBox: () => ({ x: 20, y: 40, width: 50, height: 50 }) });
  expect(readRenderGeometry(group)).toEqual({ x: 20, y: 40, width: 380, height: 380 });
});

it('combines a crop frame with a rotated path using the browser bounding-box rule', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg><path d="M0 0L1 1"/></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const path = group.querySelector('path')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: 0, width: 600, height: 420 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  Object.assign(path, { getScreenCTM: () => matrix([0.707, 0.707, -0.707, 0.707, 0, 0]), getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) });
  const bounds = readRenderGeometry(group);

  expect(bounds.x).toBeCloseTo(-0.707);
  expect(bounds.y).toBeCloseTo(0);
  expect(bounds.width).toBeCloseTo(400.707);
  expect(bounds.height).toBeCloseTo(420);
});

it('keeps browser ellipse bounds when combining a rotated ellipse and a crop frame', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg><ellipse rx="10" ry="5" transform="rotate(45)"/></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const ellipse = group.querySelector('ellipse')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: 0, width: 600, height: 420 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  Object.assign(ellipse, { getScreenCTM: () => matrix([Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, 0, 0]), getBBox: () => ({ x: -10, y: -5, width: 20, height: 10 }) });
  const bounds = readRenderGeometry(group);

  expect(bounds.x).toBeCloseTo(-10.6066);
  expect(bounds.y).toBeCloseTo(-10.6066);
  expect(bounds.width).toBeCloseTo(410.6066);
  expect(bounds.height).toBeCloseTo(430.6066);
});

it('preserves nested browser group bounds for non-crop content', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg><g id="outer"><path d="M0 0L100 100"/></g></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const outer = group.querySelector('#outer')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: -50, width: 600, height: 470 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  Object.assign(outer, { getScreenCTM: () => matrix([Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, 0, 0]), getBBox: () => ({ x: 0, y: -Math.SQRT1_2 * 100, width: Math.SQRT2 * 100, height: Math.SQRT2 * 100 }) });
  const bounds = readRenderGeometry(group);

  expect(bounds.x).toBeCloseTo(-50);
  expect(bounds.y).toBeCloseTo(-50);
  expect(bounds.width).toBeCloseTo(450);
  expect(bounds.height).toBeCloseTo(470);
});

it('ignores empty nested groups when measuring a crop group', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="group"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg><g id="empty"/></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const wrapper = group.querySelector('svg')!;
  const empty = group.querySelector('#empty')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -50, y: 120, width: 600, height: 300 }) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -50, 120]) });
  Object.assign(empty, { getScreenCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 0, height: 0 }) });
  expect(readRenderGeometry(group)).toEqual({ x: 100, y: 120, width: 300, height: 300 });
});

it('uses visible crop bounds through a local use reference to a group', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="source" transform="translate(4 6)"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg></g></defs><g id="group"><use id="instance" href="#source" x="10" y="20" transform="translate(7 9)"/></g></svg>';
  const root = document.querySelector('svg')!;
  const defs = root.querySelector('defs')!;
  const source = root.querySelector('#source')!;
  const wrapper = source.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const use = root.querySelector('#instance')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(defs, { getScreenCTM: identity });
  Object.assign(source, { getScreenCTM: () => matrix([1, 0, 0, 1, 4, 6]) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -46, 126]) });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -29, y: 155, width: 600, height: 300 }) });
  Object.assign(use, { getCTM: () => matrix([1, 0, 0, 1, 7, 9]), getScreenCTM: () => matrix([1, 0, 0, 1, 7, 9]), getBBox: () => ({ x: -36, y: 146, width: 600, height: 300 }) });
  expect(readRenderGeometry(group)).toEqual({ x: 121, y: 155, width: 300, height: 300 });
  expect(readRenderGeometry(use)).toEqual({ x: 121, y: 155, width: 300, height: 300 });
  const selection = readPPTSelectionBounds(use);

  expect({ x: selection.x, y: selection.y, width: selection.width, height: selection.height }).toEqual({ x: 121, y: 155, width: 300, height: 300 });
});

it.each([
  ['default', '', { x: 70, y: 30, width: 80, height: 80 }],
  ['none', 'preserveAspectRatio="none"', { x: 30, y: 30, width: 160, height: 80 }],
  ['right aligned', 'preserveAspectRatio="xMaxYMin meet"', { x: 120, y: 30, width: 80, height: 80 }],
] as const)('maps a referenced symbol viewport (%s) before measuring a crop group', (_name, aspect, expected) => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs><symbol id="source" viewBox="0 0 100 100" ${aspect}><svg x="10" y="10" width="80" height="80" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg></symbol></defs><g id="group"><use id="instance" href="#source" x="10" y="20" width="200" height="100"/></g></svg>`;
  const root = document.querySelector('svg')!;
  const defs = root.querySelector('defs')!;
  const source = root.querySelector('#source')!;
  const wrapper = source.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const use = root.querySelector('#instance')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(defs, { getScreenCTM: identity });
  Object.assign(source, { getScreenCTM: identity });
  Object.assign(wrapper, { getScreenCTM: () => matrix([160, 0, 0, 80, -30, 10]) });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: 30, y: 30, width: 160, height: 80 }) });
  Object.assign(use, { getScreenCTM: identity, getBBox: () => ({ x: 30, y: 30, width: 160, height: 80 }) });
  expect(readRenderGeometry(group)).toEqual(expected);
});

it('combines offsets and transforms through nested use references', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><g id="source" transform="translate(4 6)"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image href="image.png"/></svg></g><use id="middle" href="#source" x="20" y="30" transform="translate(2 3)"/></defs><g id="group"><use id="instance" href="#middle" x="10" y="20" transform="translate(7 9)"/></g></svg>';
  const root = document.querySelector('svg')!;
  const defs = root.querySelector('defs')!;
  const source = root.querySelector('#source')!;
  const wrapper = source.querySelector('svg')!;
  const middle = root.querySelector('#middle')!;
  const group = root.querySelector('#group')!;
  const use = root.querySelector('#instance')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(defs, { getScreenCTM: identity });
  Object.assign(source, { getScreenCTM: () => matrix([1, 0, 0, 1, 4, 6]) });
  Object.assign(wrapper, { getScreenCTM: () => matrix([600, 0, 0, 300, -46, 126]) });
  Object.assign(middle, { getScreenCTM: () => matrix([1, 0, 0, 1, 2, 3]) });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: -7, y: 188, width: 600, height: 300 }) });
  Object.assign(use, { getScreenCTM: () => matrix([1, 0, 0, 1, 7, 9]), getBBox: () => ({ x: -14, y: 179, width: 600, height: 300 }) });
  expect(readRenderGeometry(group)).toEqual({ x: 143, y: 188, width: 300, height: 300 });
});

it('falls back to the native box for cyclic use references', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><use id="cycle" href="#cycle"/></defs><g id="group"><use href="#cycle"/></g></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('#group')!;
  const identity = () => matrix([1, 0, 0, 1, 0, 0]);

  Object.assign(root, { getCTM: identity, getScreenCTM: identity });
  Object.assign(group, { getCTM: identity, getScreenCTM: identity, getBBox: () => ({ x: 1, y: 2, width: 3, height: 4 }) });
  expect(readRenderGeometry(group)).toEqual({ x: 1, y: 2, width: 3, height: 4 });
});

it.each([
  ['xMidYMid meet', [300, 0, 0, 300, 100, 120]],
  ['xMidYMid slice', [600, 0, 0, 600, -50, -30]],
  ['xMinYMax meet', [300, 0, 0, 300, 25, 120]],
] as const)('uses the viewport frame for a crop with %s', (aspect, ctm) => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><svg x="100" y="120" width="300" height="300" viewBox="0.25 0 0.5 1" preserveAspectRatio="${aspect}" overflow="hidden"><image x="0" y="0" width="1" height="1" href="image.png"/></svg></svg>`;
  const root = document.querySelector('svg')!;
  const wrapper = root.querySelector('svg')!;
  const image = wrapper.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(wrapper, { getCTM: () => matrix([...ctm]), getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) });

  expect(readRenderGeometry(image)).toEqual({ x: 100, y: 120, width: 300, height: 300 });
  expect(renderGeometryTransform(wrapper, { kind: 'move', x: 150, y: 120 })).toBe('matrix(1,0,0,1,50,0)');
});

it.each([
  [
    'rect',
    '<rect x="10px" y="20px" width="40px" height="30px" transform="translate(8 9) scale(2 3)"/>',
    [2, 0, 0, 3, 8, 9],
    { x: 40, y: 77, width: 80, height: 90 },
    { x: '40px', y: '77px', width: '80px', height: '90px' },
  ],
  [
    'line',
    '<line x1="10" y1="20" x2="18" y2="25" transform="translate(8 9)"/>',
    [1, 0, 0, 1, 8, 9],
    { x: 30, y: 37, width: 8, height: 5 },
    { x1: '30', y1: '37', x2: '38', y2: '42' },
  ],
])(
  'writes ppt-master move attributes for %s and restores the original transform',
  (_tag, markup, transform, change, expected) => {
    document.body.innerHTML = `<svg>${markup}</svg>`;
    const svg = document.querySelector('svg')!;
    const element = svg.firstElementChild!;

    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      getPropertyValue: () => 'none',
    } as unknown as CSSStyleDeclaration);
    Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
    Object.assign(element, {
      getCTM: () => matrix(transform),
      getBBox: () => ({ x: 10, y: 20, width: 40, height: 30 }),
    });
    const before = element.outerHTML;
    const undo = applyPPTElementChange(element, { kind: 'move', x: change.x, y: change.y });

    expect(element.hasAttribute('transform')).toBe(false);
    for (const [key, value] of Object.entries(expected)) {
      expect(element.getAttribute(key)).toBe(value);
    }
    undo();
    expect(element.outerHTML).toBe(before);
  },
);

it('preserves the ppt-master matrix path for a rounded rectangle with a stroke', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2" stroke="#000"/></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.querySelector('rect')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(element, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = element.outerHTML;
  const undo = applyPPTElementChange(element, { kind: 'resize', width: 20, height: 40 });

  expect(element.getAttribute('width')).toBe('10');
  expect(element.getAttribute('height')).toBe('20');
  expect(element.getAttribute('transform')).toBe('matrix(2,0,0,2,-5,-10)');
  undo();
  expect(element.outerHTML).toBe(before);
});

it('preserves a rounded rectangle matrix when a stroke is added after resizing', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="60" y="60" width="180" height="100" rx="16" fill="#336699" stroke="none"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 60, y: 60, width: 180, height: 100 }) });
  const before = rect.outerHTML;
  const undoResize = applyPPTElementChange(rect, { kind: 'resize', width: 240, height: 100 });
  const resized = rect.outerHTML;
  const undoStroke = applyPPTElementChange(rect, { kind: 'attribute', name: 'stroke', value: '#112233' });

  expect(rect.getAttribute('transform')).toBe('matrix(1.333333,0,0,1,-20,0)');
  expect(rect.getAttribute('width')).toBe('180');
  expect(rect.getAttribute('rx')).toBe('16');
  expect(rect.getAttribute('stroke')).toBe('#112233');
  undoStroke();
  expect(rect.outerHTML).toBe(resized);
  undoResize();
  expect(rect.outerHTML).toBe(before);
});

it('preserves the matrix when the exporter would collapse slightly unequal corner radii', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="60" y="60" width="180" height="100" rx="16"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 60, y: 60, width: 180, height: 100 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 181, height: 100 });

  expect(rect.getAttribute('transform')).toMatch(/^matrix\(/);
  expect(rect.getAttribute('width')).toBe('180');
  expect(rect.getAttribute('rx')).toBe('16');
  expect(rect.getAttribute('ry')).toBeNull();
  undo();
  expect(rect.outerHTML).toBe(before);
});

it.each(['linearGradient', 'radialGradient'])('preserves a shared %s when resizing a rounded rectangle', tag => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs><${tag} id="paint"><stop offset="0" stop-color="#336699"/><stop offset="1" stop-color="#CC5533"/></${tag}></defs><rect id="first" x="5" y="10" width="10" height="20" rx="2" fill="url(#paint)"/><rect id="second" x="30" y="10" width="10" height="20" fill="url(#paint)"/></svg>`;
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('#first')!;
  const sibling = root.querySelector('#second')!;
  const gradient = root.querySelector('#paint')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;
  const siblingBefore = sibling.outerHTML;
  const gradientBefore = gradient.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  expect(rect.getAttribute('rx')).toBe('2');
  expect(rect.getAttribute('ry')).toBeNull();
  expect(rect.getAttribute('fill')).toBe('url(#paint)');
  expect(sibling.outerHTML).toBe(siblingBefore);
  expect(gradient.outerHTML).toBe(gradientBefore);
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('retains a matrix for a page-coordinate gradient on a rounded rectangle', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="paint" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#336699"/><stop offset="1" stop-color="#CC5533"/></linearGradient></defs><rect x="5" y="10" width="10" height="20" rx="2" fill="url(#paint)"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });

  const before = rect.outerHTML;
  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('retains and composes an existing rounded-rectangle matrix as one undoable geometry edit', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2" transform="matrix(2,0,0,2,-5,-10)"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([2, 0, 0, 2, -5, -10]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 30, height: 60 });

  expect(rect.getAttribute('transform')).toBe('matrix(3,0,0,3,-10,-20)');
  expect(['x', 'y', 'width', 'height', 'rx', 'ry'].map(name => rect.getAttribute(name))).toEqual(['5', '10', '10', '20', '2', null]);
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('continues to reject direct rounded-corner changes on a matrix-transformed rectangle', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2" transform="matrix(2,0,0,2,-5,-10)"/></svg>';
  const rect = document.querySelector('rect')!;
  const before = rect.outerHTML;

  expect(() => applyPPTElementChange(rect, { kind: 'attribute', name: 'rx', value: '4' })).toThrow();
  expect(rect.outerHTML).toBe(before);
});

it.each([
  ['unparseable rx', 'rx="invalid" ry="2"'],
  ['unparseable ry', 'rx="2" ry="invalid"'],
  ['percentage radius', 'rx="20%" ry="2"'],
])('does not normalize a rounded rectangle with %s', (_label, radii) => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" ${radii}/></svg>`;
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('does not discard sub-picometer geometry when normalizing a rounded rectangle', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="0.0000000000001" height="100" rx="0.00000000000002" ry="16"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 0, y: 0, width: 1e-13, height: 100 }) });

  const before = rect.outerHTML;
  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 2e-13, height: 100 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,0,0)');
  expect(rect.getAttribute('width')).toBe('0.0000000000001');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it.each(['#source', ' #source ', '#%73ource'])('does not bake geometry that a use reference %s can render with an inherited stroke', href => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><g id="source"><rect x="5" y="10" width="10" height="20" rx="2"/></g><use href="${href}" stroke="#000"/></svg>`;
  const root = document.querySelector('svg')!;
  const group = root.querySelector('g')!;
  const rect = group.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(group, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('does not bake a rounded rectangle with SVG geometry animation', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2"><animate attributeName="rx" values="2;4" dur="1s"/></rect></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('rx')).toBe('2');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it.each([
  ['transparent stroke', 'stroke="transparent"'],
  ['transform origin', 'style="transform-origin: 50% 50%"'],
  ['CSS animation', 'style="animation-name: pulse"'],
])('keeps the original transform behavior with %s', (_label, attributes) => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2" ${attributes}/></svg>`;
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it.each(['.shape { rx: 3px; }', '.shape:hover { stroke: black; }'])('does not bake geometry affected by stylesheet %s', rule => {
  document.head.innerHTML = `<style>${rule}</style>`;
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect class="shape" x="5" y="10" width="10" height="20" rx="2"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  try {
    const undo = applyPPTElementChange(rect, { kind: 'resize', width: 20, height: 20 });

    expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,-5,0)');
    expect(rect.getAttribute('rx')).toBe('2');
    undo();
    expect(rect.outerHTML).toBe(before);
  } finally {
    document.head.replaceChildren();
  }
});

it('allows unrelated page viewport styles when moving a scaled plain rectangle', () => {
  document.head.innerHTML = '<style>html, body, svg { width: 100%; height: 100%; }</style>';
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" transform="matrix(2,0,0,1,-5,0)"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, { getCTM: () => matrix([2, 0, 0, 1, -5, 0]), getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }) });
  const before = rect.outerHTML;

  try {
    const undo = applyPPTElementChange(rect, { kind: 'move', x: 15, y: 10 });

    expect(rect.hasAttribute('transform')).toBe(false);
    expect(rect.getAttribute('width')).toBe('20');
    expect(rect.getAttribute('x')).toBe('15');
    undo();
    expect(rect.outerHTML).toBe(before);
  } finally {
    document.head.replaceChildren();
  }
});

it('moves an already scaled rounded rectangle without changing its corner or stroke geometry', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" rx="2" stroke="#000000" stroke-width="2" transform="matrix(2,0,0,1,-5,0)"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix(rect.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = rect.outerHTML;
  const undo = applyPPTElementChange(rect, { kind: 'move', x: 15, y: 10 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  expect(rect.getAttribute('rx')).toBe('2');
  expect(rect.getAttribute('stroke-width')).toBe('2');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it.each([
  ['stylesheet geometry', '<style>.shape { rx: 2px; }</style>', 'class="shape"'],
  ['transparent stroke', '', 'stroke="transparent"'],
])('preserves an already scaled rectangle when moving with %s', (_label, style, attributes) => {
  document.head.innerHTML = style;
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><rect x="5" y="10" width="10" height="20" ${attributes} transform="matrix(2,0,0,1,-5,0)"/></svg>`;
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix(rect.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = rect.outerHTML;

  try {
    const undo = applyPPTElementChange(rect, { kind: 'move', x: 15, y: 10 });

    expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,5,0)');
    expect(rect.getAttribute('width')).toBe('10');
    undo();
    expect(rect.outerHTML).toBe(before);
  } finally {
    document.head.replaceChildren();
  }
});

it('does not bake a moved scaled rectangle used by a differently styled reference', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><g id="source"><rect x="5" y="10" width="10" height="20" transform="matrix(2,0,0,1,-5,0)"/></g><use href="#source" stroke="#000" stroke-width="2"/></svg>';
  const root = document.querySelector('svg')!;
  const group = root.querySelector('g')!;
  const rect = group.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(group, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix(rect.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = rect.outerHTML;

  const undo = applyPPTElementChange(rect, { kind: 'move', x: 15, y: 10 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,5,0)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('moves a nonuniformly scaled image without changing its aspect-ratio crop', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image x="5" y="10" width="10" height="20" href="image.png" preserveAspectRatio="xMinYMin slice" transform="matrix(2,0,0,1,-5,0)"/></svg>';
  const root = document.querySelector('svg')!;
  const image = root.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(image, {
    getCTM: () => matrix(image.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = image.outerHTML;
  const undo = applyPPTElementChange(image, { kind: 'move', x: 15, y: 10 });

  expect(image.getAttribute('transform')).toBe('matrix(2,0,0,1,5,0)');
  expect(image.getAttribute('width')).toBe('10');
  expect(image.getAttribute('preserveAspectRatio')).toBe('xMinYMin slice');
  undo();
  expect(image.outerHTML).toBe(before);
});

it('moves a scaled rectangle with a page-space gradient without changing its transform basis', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="paint" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect x="5" y="10" width="10" height="20" fill="url(#paint)" transform="matrix(2,0,0,1,-5,0)"/></svg>';
  const root = document.querySelector('svg')!;
  const rect = root.querySelector('rect')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix(rect.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = root.outerHTML;
  const undo = applyPPTElementChange(rect, { kind: 'move', x: 15, y: 10 });

  expect(rect.getAttribute('transform')).toBe('matrix(2,0,0,1,5,0)');
  expect(rect.getAttribute('fill')).toBe('url(#paint)');
  expect(rect.getAttribute('width')).toBe('10');
  undo();
  expect(root.outerHTML).toBe(before);
});

it('keeps an image reflection when moving it', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image x="5" y="10" width="10" height="20" href="image.png" preserveAspectRatio="none" transform="matrix(-1,0,0,1,30,0)"/></svg>';
  const root = document.querySelector('svg')!;
  const image = root.querySelector('image')!;

  Object.assign(root, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(image, {
    getCTM: () => matrix(image.getAttribute('transform')!.slice(7, -1).split(',').map(Number)),
    getBBox: () => ({ x: 5, y: 10, width: 10, height: 20 }),
  });
  const before = image.outerHTML;
  const undo = applyPPTElementChange(image, { kind: 'move', x: 25, y: 10 });

  expect(image.getAttribute('transform')).toBe('matrix(-1,0,0,1,40,0)');
  expect(image.getAttribute('width')).toBe('10');
  undo();
  expect(image.outerHTML).toBe(before);
});

it('resizes text through the ppt-master matrix path', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="title">Run</text></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.getElementById('title')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(element, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 0, y: 0, width: 100, height: 40 }),
  });

  applyPPTElementChange(element, { kind: 'resize', width: 200, height: 80 });
  expect(element.getAttribute('transform')).toBe('matrix(2,0,0,2,0,0)');
});

it.each(['circle', 'ellipse'])('keeps the top-left when resizing a rotated %s', tag => {
  document.body.innerHTML = `<svg><${tag} cx="50" cy="40" ${tag === 'circle' ? 'r="10"' : 'rx="10" ry="20"'}/></svg>`;
  const svg = document.querySelector('svg')!;
  const element = svg.firstElementChild!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  const rx = Number(element.getAttribute(tag === 'circle' ? 'r' : 'rx'));
  const ry = Number(element.getAttribute(tag === 'circle' ? 'r' : 'ry'));

  Object.assign(element, {
    getCTM: () => matrix([0.8, 0.6, -0.6, 0.8, 0, 0]),
    getBBox: () => ({
      x: Number(element.getAttribute('cx')) - rx,
      y: Number(element.getAttribute('cy')) - ry,
      width: rx * 2,
      height: ry * 2,
    }),
  });
  const original = readRenderGeometry(element);

  expect(original.width).toBeCloseTo(tag === 'circle' ? 28 : 40);
  const height = original.height * (tag === 'circle' ? 1.1 : 1);
  const transform = renderGeometryTransform(element, {
    kind: 'resize',
    width: original.width * 1.1,
    height,
  });

  expect(transform).toMatch(/^matrix\(/);
  expect(transform).not.toContain('NaN');
});

it('moves multiline text together with positioned tspan coordinates and restores on undo', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="para" x="100" y="200">Line 1<tspan id="l2" x="100" dy="28">Line 2</tspan><tspan id="l3" x="100" dy="28">Line 3</tspan></text></svg>';
  const svg = document.querySelector('svg')!;
  const text = document.getElementById('para')!;
  const l2 = document.getElementById('l2')!;
  const l3 = document.getElementById('l3')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(text, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 100, y: 180, width: 160, height: 84 }),
  });

  const undo = applyPPTElementChange(text, { kind: 'move', x: 60, y: 210 });

  expect(text.getAttribute('x')).toBe('60');
  expect(text.getAttribute('y')).toBe('230');
  expect(l2.getAttribute('x')).toBe('60');
  expect(l2.getAttribute('dy')).toBe('28');
  expect(l3.getAttribute('x')).toBe('60');
  expect(l3.getAttribute('dy')).toBe('28');
  expect(text.hasAttribute('transform')).toBe(false);

  undo();
  expect(text.getAttribute('x')).toBe('100');
  expect(text.getAttribute('y')).toBe('200');
  expect(l2.getAttribute('x')).toBe('100');
  expect(l3.getAttribute('x')).toBe('100');
});

it('falls back to transform when moving text with multi-value tspan x attributes', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="para" x="100" y="200"><tspan id="l1" x="100 120">AB</tspan></text></svg>';
  const svg = document.querySelector('svg')!;
  const text = document.getElementById('para')!;
  const l1 = document.getElementById('l1')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(text, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 100, y: 180, width: 40, height: 24 }),
  });

  applyPPTElementChange(text, { kind: 'move', x: 130, y: 200 });
  expect(text.getAttribute('x')).toBe('100');
  expect(l1.getAttribute('x')).toBe('100 120');
  expect(text.getAttribute('transform')).toMatch(/^matrix\(/);
});

it('resizes a plain unrotated rect natively without adding a matrix transform', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect x="20" y="30" width="100" height="50" fill="#fff"/></svg>';
  const svg = document.querySelector('svg')!;
  const rect = document.querySelector('rect')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 20, y: 30, width: 100, height: 50 }),
  });
  const before = rect.outerHTML;
  const undo = applyPPTElementChange(rect, { kind: 'resize', width: 200, height: 75 });

  expect(rect.getAttribute('width')).toBe('200');
  expect(rect.getAttribute('height')).toBe('75');
  expect(rect.hasAttribute('transform')).toBe(false);
  undo();
  expect(rect.outerHTML).toBe(before);
});

it('moves a rect with omitted x and y attributes using native x and y', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="50" fill="#fff"/></svg>';
  const svg = document.querySelector('svg')!;
  const rect = document.querySelector('rect')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(rect, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 0, y: 0, width: 100, height: 50 }),
  });
  const undo = applyPPTElementChange(rect, { kind: 'move', x: 40, y: 25 });

  expect(rect.getAttribute('x')).toBe('40');
  expect(rect.getAttribute('y')).toBe('25');
  expect(rect.hasAttribute('transform')).toBe(false);
  undo();
  expect(rect.hasAttribute('x')).toBe(false);
  expect(rect.hasAttribute('y')).toBe(false);
});

it('resizes horizontal and vertical lines natively without throwing on zero orthogonal size', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><line id="h" x1="100" y1="200" x2="300" y2="200" stroke="#000"/><line id="v" x1="50" y1="40" x2="50" y2="140" stroke="#000"/></svg>';
  const svg = document.querySelector('svg')!;
  const hLine = document.getElementById('h')!;
  const vLine = document.getElementById('v')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(hLine, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 100, y: 200, width: 200, height: 0 }),
  });
  Object.assign(vLine, {
    getCTM: () => matrix([1, 0, 0, 1, 0, 0]),
    getBBox: () => ({ x: 50, y: 40, width: 0, height: 100 }),
  });

  const undoH = applyPPTElementChange(hLine, { kind: 'resize', width: 350, height: 0 });

  expect(hLine.getAttribute('x1')).toBe('100');
  expect(hLine.getAttribute('x2')).toBe('450');
  expect(hLine.getAttribute('y1')).toBe('200');
  expect(hLine.getAttribute('y2')).toBe('200');
  expect(hLine.hasAttribute('transform')).toBe(false);
  undoH();
  expect(hLine.getAttribute('x2')).toBe('300');

  const undoV = applyPPTElementChange(vLine, { kind: 'resize', width: 0, height: 250 });

  expect(vLine.getAttribute('y1')).toBe('40');
  expect(vLine.getAttribute('y2')).toBe('290');
  expect(vLine.getAttribute('x1')).toBe('50');
  expect(vLine.getAttribute('x2')).toBe('50');
  expect(vLine.hasAttribute('transform')).toBe(false);
  undoV();
  expect(vLine.getAttribute('y2')).toBe('140');
});

it('resizes a child inside a 90-degree rotated group along rendered visual axes', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><g><path d="M0 0L10 20"/></g></svg>';
  const svg = document.querySelector('svg')!;
  const group = document.querySelector('g')!;
  const path = document.querySelector('path')!;

  Object.assign(svg, { getCTM: () => matrix([1, 0, 0, 1, 0, 0]) });
  Object.assign(group, { getCTM: () => matrix([0, 1, -1, 0, 100, 0]) });
  Object.assign(path, {
    getCTM: () => matrix([0, 1, -1, 0, 100, 0]),
    getBBox: () => ({ x: 0, y: 0, width: 10, height: 20 }),
  });

  // In rendered space: (0,0)->(100,0), (10,20)->(80,10), so rendered box is x=80, y=0, width=20, height=10.
  // Scaling rendered width by 2x (20 -> 40) around (80, 0) must scale parent-local Y (since parent rotates 90 deg),
  // NOT parent-local X.
  const transform = renderGeometryTransform(path, { kind: 'resize', width: 40, height: 10 });
  const values = transform.slice(7, -1).split(',').map(Number);

  // Conjugated matrix in local space: sx_local = 1, sy_local = 2, ty_local = -20
  expect(values[0]).toBeCloseTo(1, 5);
  expect(values[1]).toBeCloseTo(0, 5);
  expect(values[2]).toBeCloseTo(0, 5);
  expect(values[3]).toBeCloseTo(2, 5);
  expect(values[4]).toBeCloseTo(0, 5);
  expect(values[5]).toBeCloseTo(-20, 5);
});
