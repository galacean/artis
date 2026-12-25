// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  assertPositiveTextAdvances,
  drawingmlFontSize,
  drawingmlLetterSpacing,
  estimateTextRunAdvance,
  getPPTLetterSpacingLimits,
  normalizePPTTextSpacing,
  splitProjectTextClusters,
} from './text-advance';

function fixture(markup: string): Element {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`;

  return document.querySelector('text')!;
}

describe('DrawingML text advance', () => {
  it('quantizes font size and tracking like ppt-master', () => {
    expect(drawingmlFontSize(20)).toBe(1500);
    expect(drawingmlFontSize(20.04)).toBe(1500);
    expect(drawingmlFontSize(20.08)).toBe(1510);
    expect(drawingmlLetterSpacing(-1.234)).toBe(-93);
    expect(drawingmlLetterSpacing(1.25)).toBe(94);
  });

  it('keeps emoji, regional indicators, combining marks and virama joins atomic', () => {
    expect(splitProjectTextClusters('👨‍👩‍👧‍👦')).toHaveLength(1);
    expect(splitProjectTextClusters('🇨🇳')).toHaveLength(1);
    expect(splitProjectTextClusters('e\u0301')).toHaveLength(1);
    expect(splitProjectTextClusters('\u0915\u094d\u0937')).toHaveLength(1);
  });

  it('rejects negative tracking only when the exported run has no advance', () => {
    expect(
      estimateTextRunAdvance({
        text: 'ii',
        fontSize: 16,
        fontWeight: '400',
        letterSpacing: -20,
      }),
    ).toBeCloseTo(-10.4, 6);
    expect(
      estimateTextRunAdvance({
        text: 'ii',
        fontSize: 16,
        fontWeight: '400',
        letterSpacing: -8,
      }),
    ).toBeCloseTo(1.6, 6);
    expect(
      estimateTextRunAdvance({
        text: 'AB',
        fontSize: 20,
        fontWeight: '400',
        letterSpacing: -20,
      }),
    ).toBeCloseTo(2, 6);
    expect(
      estimateTextRunAdvance({
        text: '👨‍👩‍👧‍👦',
        fontSize: 16,
        fontWeight: '400',
        letterSpacing: -100,
      }),
    ).toBeCloseTo(16, 6);
  });

  it('does not depend on browser text measurement', () => {
    const text = fixture('<text font-size="16" letter-spacing="-20">ii</text>');

    expect(() => assertPositiveTextAdvances([text])).toThrow(/推进量/);
    text.setAttribute('letter-spacing', '-8');
    expect(() => assertPositiveTextAdvances([text])).not.toThrow();
  });

  it('normalizes inherited and inline tracking only where a run exceeds its limit', () => {
    const root = fixture('<text font-size="16" letter-spacing="-8px"><tspan>中文</tspan><tspan>iiii</tspan><tspan style="letter-spacing:-8px" letter-spacing="-8px">iiii</tspan></text>');

    normalizePPTTextSpacing(root);
    expect(root.children[0].hasAttribute('letter-spacing')).toBe(false);
    expect(root.children[1].getAttribute('letter-spacing')).toBe('-6.39px');
    expect(root.children[2].getAttribute('letter-spacing')).toBe('-6.39px');
    expect((root.children[2] as SVGElement).style.letterSpacing).toBe('-6.39px');
    expect(() => assertPositiveTextAdvances(Array.from(root.children))).not.toThrow();
  });

  it('computes a safe tracking range before editing, including the strict zero boundary and narrowest run', () => {
    const text = fixture('<text font-size="32"><tspan>中文</tspan><tspan font-size="16">iiii</tspan></text>');
    const targets = Array.from(text.children);
    const before = text.outerHTML;
    const { min, max } = getPPTLetterSpacingLimits(targets);

    expect(text.outerHTML).toBe(before);
    expect(min).toBe(-6.39);
    expect(max).toBe(5333.33);
    targets.forEach(target => target.setAttribute('letter-spacing', `${min}px`));
    expect(() => assertPositiveTextAdvances(targets)).not.toThrow();
    targets[1].setAttribute('letter-spacing', '-6.4px');
    expect(() => assertPositiveTextAdvances(targets)).toThrow(/推进量/);
  });

  it('caps even one cluster at half an em, and respects font size changes and anisotropic scaling', () => {
    const text = fixture('<text font-size="16">👨‍👩‍👧‍👦</text>');

    expect(getPPTLetterSpacingLimits([text]).min).toBe(-8);
    expect(getPPTLetterSpacingLimits([text], { fontSize: 12 }).min).toBe(-6);
    Object.assign(text.parentElement!, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1 }) });
    Object.assign(text, { getCTM: () => ({ a: 2, b: 0, c: 0, d: 1 }) });
    expect(getPPTLetterSpacingLimits([text], { text: 'ii' })).toEqual({ min: -4.79, max: 2666.66 });
  });
});
