// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { applyRangeStyle, lineHeightRuns, previewRangeText, replaceRangeText } from './editing';
import { applyLineHeight } from './line-height';
import { readPPTMultilineText } from './multiline-text';

function title(markup: string) {
  document.body.innerHTML = `<svg><text x="10" y="20" font-size="16">${markup}</text></svg>`;

  return document.querySelector('text')!;
}

it('keeps styles attached to text when splitting or joining paragraphs', () => {
  const root = title('<tspan x="10" y="20" fill="red">甲</tspan><tspan x="10" dy="24" id="blue" fill="blue">乙丙</tspan><tspan x="10" dy="30" fill="green">丁</tspan>');
  const before = '甲\n乙丙\n丁';
  const change = replaceRangeText(root, before, '甲乙丙\n丁', [{ start: 1, end: 2, text: '' }])!;

  expect(readPPTMultilineText(root)).toBe('甲乙丙\n丁');
  expect(root.querySelector('[fill="blue"]')?.textContent).toBe('乙丙');
  expect(root.querySelector('[fill="green"]')?.getAttribute('dy')).toBe('30');
  change.undo();
  expect(readPPTMultilineText(root)).toBe(before);
  replaceRangeText(root, before, '甲\n乙\n丙\n丁', [{ start: 3, end: 3, text: '\n' }]);
  expect(Array.from(root.querySelectorAll('[fill="blue"]'), span => span.textContent)).toEqual(['乙', '丙']);
  expect(root.querySelectorAll('#blue')).toHaveLength(1);
  expect(root.querySelector('[fill="green"]')?.textContent).toBe('丁');
});

it('creates one editable line per return and keeps the original anchor when empty', () => {
  const root = title('标题');

  replaceRangeText(root, '标题', '标题\n', [{ start: 2, end: 2, text: '\n' }]);
  expect(readPPTMultilineText(root)).toBe('标题\n');
  expect(root.lastElementChild?.getAttribute('x')).toBe('10');
  replaceRangeText(root, '标题\n', '标题\n下一行', [{ start: 3, end: 3, text: '下一行' }]);
  expect(readPPTMultilineText(root)).toBe('标题\n下一行');
  replaceRangeText(root, '标题\n下一行', '', [{ start: 0, end: 6, text: '' }]);
  expect(readPPTMultilineText(root)).toBe('');
  expect(root.textContent).toBe('\u00a0');
  replaceRangeText(root, '', '重输', [{ start: 0, end: 0, text: '重输' }]);
  expect(root.textContent).toBe('重输');
});

it('reuses the style of the deleted range when retyping at its boundary', () => {
  const root = title('<tspan fill="red">甲乙</tspan><tspan fill="blue">丙丁</tspan>');

  replaceRangeText(root, '甲乙丙丁', '甲乙蓝丁', [{ start: 2, end: 3, text: '' }, { start: 2, end: 2, text: '蓝' }]);
  expect(root.lastElementChild?.textContent).toBe('蓝丁');
});

it('previews the actual deleted character and commits the same runs', () => {
  const root = title('<tspan fill="red">甲乙</tspan><tspan fill="blue">乙丙</tspan>');
  const copy = root.cloneNode(true) as Element;
  const edits = [{ start: 1, end: 2, text: '' }];

  root.after(copy);
  expect(previewRangeText(copy, '甲乙乙丙', '甲乙丙', edits)).toBe(true);
  expect(copy.children[1].textContent).toBe('乙丙');
  const mutation = replaceRangeText(root, '甲乙乙丙', '甲乙丙', edits)!;

  expect(root.innerHTML).toBe(copy.innerHTML);
  mutation.undo();
  expect(root.children[0].textContent).toBe('甲乙');
  mutation.redo();
  expect(root.innerHTML).toBe(copy.innerHTML);
});

it('recomputes tracking after merging runs and rolls back a stale input range', () => {
  const root = title('iiii');

  applyRangeStyle(root, 'iiii', { start: 0, end: 2 }, 'letterSpacing', '-8px');
  const mutation = applyRangeStyle(root, 'iiii', { start: 2, end: 4 }, 'letterSpacing', '-8px')!;

  expect(root.firstElementChild?.getAttribute('letter-spacing')).toBe('-6.39px');
  mutation.undo();
  const before = root.innerHTML;

  expect(() => replaceRangeText(root, 'iiii', 'xx', [{ start: 0, end: 1, text: 'x' }])).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('keeps baselines during unit conversion; whole-frame edits replace local ratios until undone', () => {
  const root = title('甲<tspan x="10" dy="24">乙</tspan><tspan x="10" dy="30" font-size="20">丙</tspan>');
  const range = { start: 2, end: 5 };
  const text = '甲\n乙\n丙';
  const values = () => lineHeightRuns(root, text, range).map(run => run.value);

  applyRangeStyle(root, text, range, 'lineHeight', 'convert:ratio');
  expect(values()).toEqual(['1.5', '1.5']);
  const undo = applyLineHeight(root, '32px');

  expect(root.querySelector('[data-ppt-editor-line-ratio]')).toBeNull();
  undo();
  expect(values()).toEqual(['1.5', '1.5']);
  applyRangeStyle(root, text, range, 'lineHeight', 'convert:px');
  expect(values()).toEqual(['24px', '30px']);
});
