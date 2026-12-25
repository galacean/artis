// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { filterContractReason, readFilterEffect } from './filters';
import { markerContractReason } from './markers';
import { nativeGeometryEdits } from '../geometry/native-geometry';
import { readGeometry } from '../geometry/geometry';

// ---------------------------------------------------------------------------
// 1. <feDropShadow> default attributes
// ---------------------------------------------------------------------------
describe('feDropShadow defaults', () => {
  it('accepts feDropShadow with only stdDeviation (dx/dy/flood-opacity default)', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow stdDeviation="4" flood-color="#000"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBeUndefined();
    const effect = readFilterEffect(filter);

    expect(effect).toBeDefined();
    expect(effect!.dx).toBe(0);
    expect(effect!.dy).toBe(0);
    expect(effect!.stdDeviation).toBe(4);
    expect(effect!.color).toBe('#000');
    expect(effect!.opacity).toBeCloseTo(1);
  });

  it('accepts feDropShadow with dy but no dx, no flood-opacity', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow dy="4" stdDeviation="8" flood-color="#00000022"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBeUndefined();
    const effect = readFilterEffect(filter);

    expect(effect).toBeDefined();
    expect(effect!.dx).toBe(0);
    expect(effect!.dy).toBe(4);
    expect(effect!.stdDeviation).toBe(8);
    expect(effect!.opacity).toBeCloseTo(1);
  });

  it('accepts feDropShadow with dx=0, dy=4, no explicit flood-opacity', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="rgba(0,0,0,0.2)"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBeUndefined();
    const effect = readFilterEffect(filter);

    expect(effect).toBeDefined();
    expect(effect!.dx).toBe(0);
    expect(effect!.dy).toBe(4);
    expect(effect!.stdDeviation).toBe(6);
    expect(effect!.opacity).toBeCloseTo(1);
  });

  it('still rejects feDropShadow with missing stdDeviation', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow dx="2" dy="4" flood-color="#000"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBe('阴影必须显式声明 stdDeviation');
  });

  it('still rejects feDropShadow with stdDeviation <= 0', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow stdDeviation="0" flood-color="#000"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBe('阴影模糊半径必须大于零');
  });

  it('still rejects feGaussianBlur + feFlood without flood-opacity (existing test)', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feGaussianBlur stdDeviation="2"/><feFlood/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBe('效果发光图必须显式声明 flood-opacity');
  });

  it('rejects invalid explicit flood-opacity on feDropShadow', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');

    filter.innerHTML = '<feDropShadow stdDeviation="4" flood-color="#000" flood-opacity="2"/>';
    svg.appendChild(filter);
    expect(filterContractReason(filter)).toBe('效果 flood-opacity 必须在 0 到 1 之间');
  });
});

// ---------------------------------------------------------------------------
// 2. <marker> omitted orient
// ---------------------------------------------------------------------------
describe('marker optional orient', () => {
  it('accepts a marker with orient="auto"', () => {
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');

    marker.setAttribute('id', 'arrow');
    marker.setAttribute('orient', 'auto');
    marker.setAttribute('markerWidth', '3');
    marker.setAttribute('markerHeight', '3');
    marker.innerHTML = '<polygon points="0,0 10,5 0,10" fill="#000"/>';
    expect(markerContractReason(marker)).toBeUndefined();
  });

  it('accepts a marker with no orient attribute', () => {
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');

    marker.setAttribute('id', 'arrow');
    marker.setAttribute('markerWidth', '3');
    marker.setAttribute('markerHeight', '3');
    marker.innerHTML = '<polygon points="0,0 10,5 0,10" fill="#000"/>';
    expect(markerContractReason(marker)).toBeUndefined();
  });

  it('accepts a marker with empty orient', () => {
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');

    marker.setAttribute('id', 'arrow');
    marker.setAttribute('orient', '');
    marker.setAttribute('markerWidth', '3');
    marker.setAttribute('markerHeight', '3');
    marker.innerHTML = '<polygon points="0,0 10,5 0,10" fill="#000"/>';
    expect(markerContractReason(marker)).toBeUndefined();
  });

  it('rejects a marker with invalid orient value', () => {
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');

    marker.setAttribute('id', 'arrow');
    marker.setAttribute('orient', '45');
    marker.setAttribute('markerWidth', '3');
    marker.setAttribute('markerHeight', '3');
    marker.innerHTML = '<polygon points="0,0 10,5 0,10" fill="#000"/>';
    expect(markerContractReason(marker)).not.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 3. geometryBox() try/catch around getBBox()
// ---------------------------------------------------------------------------
describe('geometryBox getBBox exception guard', () => {
  it('throws PPTElementEditError for non-rendered element (getBBox throws)', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const clip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');

    clip.setAttribute('id', 'c');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');

    rect.setAttribute('width', '10');
    rect.setAttribute('height', '10');
    clip.appendChild(rect);
    defs.appendChild(clip);
    svg.appendChild(defs);

    // Mock getBBox to throw
    Object.defineProperty(rect, 'getBBox', {
      value: () => { throw new DOMException('Not supported', 'InvalidStateError'); },
      configurable: true,
    });
    Object.assign(rect, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
    Object.assign(svg, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });

    expect(() => readGeometry(rect)).toThrow('无法读取 SVG 几何');
  });
});

// ---------------------------------------------------------------------------
// 4. <line> missing default-0 coordinates in rawMoveEdits
// ---------------------------------------------------------------------------
describe('line missing default-0 coordinates', () => {
  it('moves a line with only x1 and x2 present (missing y1, y2 default to 0)', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    svg.innerHTML = '<line id="shape" x1="5" x2="25" stroke="#000"/>';
    const line = svg.querySelector('line')!;

    Object.assign(line, {
      getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      getBBox: () => ({ x: 5, y: 0, width: 20, height: 0 }),
    });
    Object.assign(svg, {
      getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    });

    const edits = nativeGeometryEdits(line, { kind: 'move', x: 10, y: 5 });
    const editMap = Object.fromEntries(edits.map(e => [e.name, e.value]));

    expect(editMap['x1']).toBe('10');
    expect(editMap['y1']).toBe('5');
    expect(editMap['y2']).toBe('5');
  });
});
