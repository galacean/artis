// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { PPT_ELEMENT_SCHEMA } from '../element-schema';
import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { PPT_PAGE_FIELD_HANDLERS, PPT_PAGE_SCHEMA } from '../../page-editing/page-schema';
import { findPageBackground } from '../../page-editing/page-svg';
import { analyzeSvgTextLayout } from './svg-text-layout';

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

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

function pageSession(contents: string) {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${contents}</svg>`;
  const root = document.querySelector('svg')!;
  const session = createElementEditorSession(PPT_PAGE_SCHEMA, root, {
    handlers: PPT_PAGE_FIELD_HANDLERS,
  });

  return { root, session };
}

// ===== Fix 1: <text> missing x/y when coordinates live on the first positioned <tspan> =====

it('reads text layout when <text> has no x/y but the first <tspan> carries them', () => {
  // Example: <text font-size="20"><tspan x="488" y="428">First line</tspan><tspan x="488" y="460">Second line</tspan></text>
  const element = fixture('<text id="p" font-size="20"><tspan x="488" y="428">首行</tspan><tspan x="488" y="460">次行</tspan></text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
  expect(layout!.lines).toHaveLength(2);
  expect(layout!.lines[0].starter?.getAttribute('x')).toBe('488');
  expect(layout!.lines[0].y).toBe(428);
  expect(layout!.lines[1].y).toBe(460);
  expect(layout!.baseLineHeight).toBe(32);
});

it('reads text layout when <text> has x but no y, and first <tspan> has y', () => {
  // Example: <text x="488"><tspan y="428">First line</tspan><tspan x="488" dy="32">Second line</tspan></text>
  const element = fixture('<text id="p" x="488"><tspan y="428">首行</tspan><tspan x="488" dy="32">次行</tspan></text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
  expect(layout!.lines).toHaveLength(2);
  expect(layout!.lines[0].y).toBe(428);
  expect(layout!.lines[1].y).toBe(460);
});

it('rejects <text> without x/y when bare text exists before the first tspan', () => {
  const element = fixture('<text id="p" font-size="20">直接文字<tspan x="488" y="428">首行</tspan></text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).toBeNull();
});

it('rejects <text> when the first tspan lacks both x and y', () => {
  const element = fixture('<text id="p" font-size="20"><tspan>no coords</tspan></text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).toBeNull();
});

it('edits multiline text and line spacing for x/y inherited from first tspan', () => {
  const text = fixture(
    '<text id="p" font-size="20"><tspan x="488" y="428">首行</tspan><tspan x="488" y="460">次行</tspan><tspan x="488" y="492">第三行</tspan></text>',
  );
  const session = sessionFor(text);
  const before = text.outerHTML;

  expect(session.inspect('multilineText').value).toBe('首行\n次行\n第三行');
  expect(session.inspect('lineHeight').value).toBe('32px');

  session.apply([{ key: 'multilineText', value: '首行改\n二行改\n三行改\n四行新增' }]);
  const spans = Array.from(text.querySelectorAll('tspan'));

  expect(spans.map(span => span.getAttribute('y'))).toEqual(['428', '460', '492', '524']);
  expect(spans.map(span => span.textContent)).toEqual(['首行改', '二行改', '三行改', '四行新增']);

  session.apply([{ key: 'lineHeight', value: '40px' }]);
  expect(Array.from(text.querySelectorAll('tspan')).map(span => span.getAttribute('y'))).toEqual(['428', '468', '508', '548']);

  session.undo();
  expect(Array.from(text.querySelectorAll('tspan')).map(span => span.getAttribute('y'))).toEqual(['428', '460', '492', '524']);
  session.undo();
  expect(text.outerHTML).toBe(before);
});

// ===== Fix 2: <text> with zero-value dx="0" / dy="0" or no-op CSS line-height =====

it('allows <text> with dx="0"', () => {
  const element = fixture('<text id="p" dx="0" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
});

it('allows <text> with dy="0"', () => {
  const element = fixture('<text id="p" dy="0" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
});

it('rejects <text> with non-zero dx', () => {
  const element = fixture('<text id="p" dx="5" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).toBeNull();
});

it('rejects <text> with non-zero dy', () => {
  const element = fixture('<text id="p" dy="3" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).toBeNull();
});

it('allows <text> with CSS line-height style (no-op in SVG)', () => {
  const element = fixture('<text id="p" style="line-height:1.5" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
});

it('allows <text> with zero-value dx="0px"', () => {
  const element = fixture('<text id="p" dx="0px" x="10" y="20">Hello</text>');
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
});

// ===== Fix 3: Inline bare text node after a styled <tspan> on the same line =====

it('allows bare text after a positioned tspan on the first line', () => {
  // Example: <text x="100" y="200"><tspan x="100" dy="0" font-weight="700">Key:</tspan>Body text<tspan x="100" dy="30">Second line</tspan></text>
  const element = fixture(
    '<text id="p" x="100" y="200"><tspan x="100" dy="0" font-weight="700">核心：</tspan>正文内容<tspan x="100" dy="30">第二行</tspan></text>',
  );
  const layout = analyzeSvgTextLayout(element);

  expect(layout).not.toBeNull();
  expect(layout!.lines).toHaveLength(2);
  expect(layout!.lines[0].runs).toHaveLength(2); // tspan + bare text
  expect(layout!.lines[0].runs[0].nodeType).toBe(1); // first run is the tspan element
  expect((layout!.lines[0].runs[0] as Element).getAttribute('font-weight')).toBe('700');
  expect(layout!.lines[0].runs[1].nodeType).toBe(3); // second run is bare text
  expect(layout!.lines[0].runs[1].textContent).toBe('正文内容');
  expect(layout!.lines[1].starter?.getAttribute('dy')).toBe('30');
  expect(layout!.lines[1].runs).toHaveLength(1);
  expect(layout!.lines[1].runs[0].textContent).toBe('第二行');
});

it('edits multiline text with bare text after styled tspan on same line', () => {
  const text = fixture(
    '<text id="p" x="100" y="200" font-size="20"><tspan x="100" dy="0" font-weight="700">核心：</tspan>正文内容<tspan x="100" dy="32">第二行</tspan></text>',
  );
  const session = sessionFor(text);

  expect(session.inspect('multilineText').value).toBe('核心：正文内容\n第二行');
  session.apply([{ key: 'multilineText', value: 'New核心：正文内容\nNew第二行' }]);
  expect(text.textContent).toBe('New核心：正文内容New第二行');
  const tspan = text.querySelector('tspan[font-weight="700"]');

  expect(tspan).not.toBeNull();
  expect(tspan!.textContent).toBe('New');
  session.undo();
});

// ===== Fix 4: Multi-level <g> wrapper around page background =====

it('finds page background through double-nested <g>', () => {
  const { root } = pageSession(
    '<g><g><rect width="100" height="100" fill="#123456"/></g></g><circle cx="10" cy="10" r="5"/>',
  );
  const bg = findPageBackground(root);

  expect(bg).not.toBeUndefined();
  expect(bg!.localName).toBe('rect');
  expect(bg!.getAttribute('fill')).toBe('#123456');
});

it('finds page background through triple-nested <g>', () => {
  const { root } = pageSession(
    '<g><g><g><rect width="100" height="100" fill="#ABCDEF"/></g></g></g>',
  );
  const bg = findPageBackground(root);

  expect(bg).not.toBeUndefined();
  expect(bg!.getAttribute('fill')).toBe('#ABCDEF');
});

it('rejects a <g> chain with filter, clip-path, or mask', () => {
  const { root } = pageSession(
    '<g clip-path="url(#clip)"><g><rect width="100" height="100" fill="#123456"/></g></g>',
  );

  expect(findPageBackground(root)).toBeUndefined();
});

it('rejects a <g> chain with non-identity transform', () => {
  const { root } = pageSession(
    '<g transform="translate(1,0)"><g><rect width="100" height="100" fill="#123456"/></g></g>',
  );

  expect(findPageBackground(root)).toBeUndefined();
});

it('rejects a <g> chain with non-zero opacity', () => {
  const { root } = pageSession(
    '<g opacity="0.5"><g><rect width="100" height="100" fill="#123456"/></g></g>',
  );

  expect(findPageBackground(root)).toBeUndefined();
});

it('reads, edits, and clears page background through nested <g>', () => {
  const { root, session } = pageSession(
    '<g><g><rect width="100" height="100" fill="#123456"/></g></g><circle cx="10" cy="10" r="5"/>',
  );
  const before = root.innerHTML;

  expect(session.inspect('pageBackgroundKind').value).toBe('solid');
  expect(session.inspect('pageBackgroundColor').value).toBe('#123456');

  session.apply([{ key: 'pageBackgroundColor', value: '#ABCDEF' }]);
  expect(root.querySelector('rect')?.getAttribute('fill')).toBe('#ABCDEF');

  session.undo();
  expect(root.innerHTML).toBe(before);
});

it('limits <g> unwrap depth to 8 iterations', () => {
  // 9 nested <g> wrappers, max 8 — should not resolve
  let nested = '<rect width="100" height="100" fill="#123456"/>';

  for (let i = 0; i < 9; i++) {
    nested = `<g>${nested}</g>`;
  }
  const { root } = pageSession(nested);

  expect(findPageBackground(root)).toBeUndefined();
});

it('finds <g> unwrap up to depth 8', () => {
  // Exactly 8 nested <g> wrappers — should resolve
  let nested = '<rect width="100" height="100" fill="#ABCDEF"/>';

  for (let i = 0; i < 8; i++) {
    nested = `<g>${nested}</g>`;
  }
  const { root } = pageSession(nested);
  const bg = findPageBackground(root);

  expect(bg).not.toBeUndefined();
  expect(bg!.getAttribute('fill')).toBe('#ABCDEF');
});

it('still recognizes single-level <g> wrapper (regression check)', () => {
  const { session } = pageSession(
    '<g fill="#123456"><rect width="100" height="100"/></g><circle cx="10" cy="10" r="5"/>',
  );

  expect(session.inspect('pageBackgroundKind').value).toBe('solid');
  expect(session.inspect('pageBackgroundColor').value).toBe('#123456');
});

it('still discovers a bare rect as background (no <g>)', () => {
  const { root, session } = pageSession(
    '<rect id="bg" width="100" height="100" fill="#123456"/><circle cx="10" cy="10" r="5"/>',
  );

  expect(session.inspect('pageBackgroundKind').value).toBe('solid');
  expect(session.inspect('pageBackgroundColor').value).toBe('#123456');

  session.apply([{ key: 'pageBackgroundColor', value: '' }]);
  expect(root.querySelector('#bg')).toBeNull();
  expect(session.inspect('pageBackgroundKind').value).toBe('none');
});

it('rejects multi-value or invalid dx/dy on <text>', () => {
  const multiDx = fixture('<text id="t" x="100" y="200" dx="0 10">hello</text>');

  expect(analyzeSvgTextLayout(multiDx)).toBeNull();

  const invalidDx = fixture('<text id="t" x="100" y="200" dx="invalid">hello</text>');

  expect(analyzeSvgTextLayout(invalidDx)).toBeNull();

  const multiDy = fixture('<text id="t" x="100" y="200" dy="0 10">hello</text>');

  expect(analyzeSvgTextLayout(multiDy)).toBeNull();

  const invalidDy = fixture('<text id="t" x="100" y="200" dy="invalid">hello</text>');

  expect(analyzeSvgTextLayout(invalidDy)).toBeNull();
});

it('edits complex tspan text layouts universally while keeping strict line-height and safety gates', () => {
  const stat = fixture(
    '<text id="stat" x="96" y="424" font-size="40">724 人<tspan x="244" font-size="16">—— 哈佛毕业生与波士顿贫民区少年，两代样本</tspan></text>',
  );
  const statSession = sessionFor(stat);
  const statBefore = stat.outerHTML;

  expect(statSession.inspect('multilineText').value).toBe('724 人—— 哈佛毕业生与波士顿贫民区少年，两代样本');
  expect(statSession.inspect('multilineText').disabledReason).toBeUndefined();
  statSession.apply([{ key: 'multilineText', value: '800 人—— 更新后的样本说明' }]);
  expect(statSession.inspect('multilineText').value).toBe('800 人—— 更新后的样本说明');
  expect(stat.querySelector('tspan')?.getAttribute('x')).toBe('244');
  statSession.endInteraction();
  statSession.apply([{ key: 'multilineText', value: '' }]);
  expect(statSession.inspect('multilineText').value).toBe('');
  statSession.endInteraction();
  statSession.apply([{ key: 'multilineText', value: '900 人—— 重新输入' }]);
  expect(statSession.inspect('multilineText').value).toBe('900 人—— 重新输入');
  statSession.undo();
  statSession.undo();
  statSession.undo();
  expect(stat.outerHTML).toBe(statBefore);

  const indented = fixture(
    '<text id="indented" x="20" y="40">标题<tspan dx="12">角标</tspan><tspan x="48" dy="32">缩进正文</tspan><tspan x="48" dy="120">大间距附注</tspan></text>',
  );
  const indentedSession = sessionFor(indented);

  expect(analyzeSvgTextLayout(indented)).toBeNull();
  expect(indentedSession.inspect('lineHeight').disabledReason).toBeTruthy();
  expect(indentedSession.inspect('multilineText').value).toBe('标题角标\n缩进正文\n大间距附注');
  indentedSession.apply([{ key: 'multilineText', value: '新标题角标\n新缩进正文\n新附注' }]);
  expect(indentedSession.inspect('multilineText').value).toBe('新标题角标\n新缩进正文\n新附注');
  expect(Array.from(indented.querySelectorAll('tspan')).map(span => span.getAttribute('x'))).toEqual([null, '48', '48']);

  const textPath = fixture('<text id="curved" x="10" y="20"><textPath href="#p">Curved</textPath></text>');

  expect(sessionFor(textPath).inspect('multilineText').disabledReason).toBeTruthy();
});
