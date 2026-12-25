import { describe, expect, it } from 'vitest';
import { createSlidesWork, orderedNames } from '../src/slides/adapter.js';
import { validatePages } from '../src/slides/validate.js';

const svg = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">${content}</svg>`;
const first = { name: '01.svg', svg: svg('<rect width="80" height="90"/>') };

describe('Slides preflight', () => {
  it('preserves explicit sequence and quotes arbitrary titles without generating JSX expressions', () => {
    const names = orderedNames(['02.svg', '01.svg', 'notes.md'], ['02.svg', '01.svg']);
    const files = createSlidesWork('report', 'A "title" /> {x}', names.map(name => ({ ...first, name })));

    expect(JSON.parse(files['output/report/deck.json'])).toEqual({ slides: [{ src: 'svg_final/02.svg' }, { src: 'svg_final/01.svg' }] });
    expect(files['works/report.tsx']).toContain('title={"A \\"title\\" /> {x}"}');
    expect(() => orderedNames(names, ['01.svg'])).toThrow('every SVG');
    expect(() => orderedNames(names, ['02.svg', '02.svg'])).toThrow('every SVG');
  });
  it('permits embedded imagery, internal styles and equivalent dimensions', () => {
    const page = svg(`<defs><linearGradient id="a"/></defs><rect fill="url('#a')"/><image href="data:image/png;base64,iVBORw0KGgo="/>`);

    expect(validatePages([first, { name: '02.svg', svg: page.replace('1280 720', '1600 900') }])).toBeCloseTo(16 / 9);
  });
  it.each([
    '<svg/>', svg(''), svg('<defs><rect/></defs>'), svg('<text>Broken & text</text>'), svg('<script>alert(1)</script>'),
    svg('<foreignObject/>'), svg('<text onclick="f()">x</text>'), svg('<image href="../assets/cover.png"/>'),
    svg('<use href="#missing"/>'), svg('<rect fill="url(#missing)"/>'), svg('<style>@import url(https://example.org/a.css)</style><path/>'),
    svg('<rect/>').replace('1280 720', '300 300'), svg('<rect/>').replace('1280 720', '300 0'),
  ])('reports an invalid page before writing any files (%#)', bad => {
    expect(() => validatePages([first, { name: 'bad.svg', svg: bad }])).toThrow('Page 2 (bad.svg)');
  });
});
