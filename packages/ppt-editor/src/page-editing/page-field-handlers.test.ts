// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { PPT_PAGE_FIELD_HANDLERS, PPT_PAGE_SCHEMA } from './page-schema';
import { capturePPTComputedStyle } from '../element-editing/svg-attributes';
import { restorePPTPageBackground } from './page-background-reset';

afterEach(() => {
  document.body.innerHTML = '';
});

function pageSession(contents: string) {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${contents}</svg>`;
  const root = document.querySelector('svg')!;
  const session = createElementEditorSession(PPT_PAGE_SCHEMA, root, {
    handlers: PPT_PAGE_FIELD_HANDLERS,
  });

  return { root, session };
}

function backgroundBaseline(root: Element): Element {
  const original = root.cloneNode(true) as Element;
  const sources = [root, ...Array.from(root.querySelectorAll('*'))];
  const copies = [original, ...Array.from(original.querySelectorAll('*'))];

  sources.forEach((source, index) => capturePPTComputedStyle(source, copies[index]));

  return original;
}

it('does not treat a later full-page shape as the slide background', () => {
  const { root, session } = pageSession(
    '<circle id="content" cx="10" cy="10" r="5"/><rect id="overlay" width="100" height="100" fill="#336699"/>',
  );
  const before = root.innerHTML;
  const overlay = root.querySelector('#overlay')!;

  expect(session.inspect('pageBackgroundKind').value).toBe('none');
  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  expect(root.firstElementChild?.getAttribute('data-pptx-role')).toBe('background');
  expect(root.firstElementChild?.id).toBe('ppt-page-background');
  expect(root.querySelector('#overlay')).toBe(overlay);
  expect(overlay.getAttribute('fill')).toBe('#336699');
  session.undo();
  expect(root.innerHTML).toBe(before);
});

it('assigns a unique stable id to a newly created page background', () => {
  const { root, session } = pageSession('<circle id="ppt-page-background-2" cx="10" cy="10" r="5"/>');

  root.id = 'ppt-page-background';

  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  const background = root.querySelector('[data-pptx-role="background"]')!;

  expect(background.id).toBe('ppt-page-background-3');
  expect(root.querySelector('#ppt-page-background-2')?.localName).toBe('circle');
});

it.each([
  ['an unfilled outline', '<rect id="content" width="100" height="100" fill="none"/>'],
  ['a protected native shape', '<rect id="content" data-pptx-native-ref="shape" width="100" height="100" fill="#123456"/>'],
  ['a protected native group', '<g data-pptx-object="shape"><rect id="content" width="100" height="100" fill="#123456"/></g>'],
  ['a shape with a visible inline stroke', '<rect id="content" width="100" height="100" fill="#123456" stroke="none" style="stroke:#ff0000"/>'],
])('does not clear %s when clearing the page background', (_description, content) => {
  const { root, session } = pageSession(content);
  const before = root.innerHTML;

  expect(session.inspect('pageBackgroundKind').value).toBe('none');
  session.apply([{ key: 'pageBackgroundKind', value: 'none' }]);
  expect(root.innerHTML).toBe(before);
});

it('updates a background with inline fill without leaving the old color visible', () => {
  const { root, session } = pageSession(
    '<rect id="background" width="100" height="100" style="fill:#123456;fill-opacity:0.5"/><circle cx="10" cy="10" r="5"/>',
  );
  const before = root.innerHTML;

  expect(session.inspect('pageBackgroundColor').value).toBe('rgba(18, 52, 86, 0.5)');
  session.apply([{ key: 'pageBackgroundColor', value: 'rgba(171, 205, 239, 0.5)' }]);
  const background = root.querySelector<SVGElement>('#background')!;

  expect(background.getAttribute('fill')).toBe('#ABCDEF');
  expect(background.style.getPropertyValue('fill')).toMatch(/^(|rgb\(171, 205, 239\)|#abcdef)$/i);
  expect(background.style.fillOpacity).toBe('0.5');
  session.undo();
  expect(root.innerHTML).toBe(before);
  session.redo();
  expect(root.querySelector<SVGElement>('#background')!.style.getPropertyValue('fill')).toMatch(
    /^(|rgb\(171, 205, 239\)|#abcdef)$/i,
  );
});

it('reads and edits the effective background opacity without multiplying it twice', () => {
  const { root, session } = pageSession(
    '<rect id="background" width="100" height="100" fill="rgba(18, 52, 86, 0.4)" fill-opacity="0.5"/>',
  );
  const before = root.innerHTML;

  expect(session.inspect('pageBackgroundColor').value).toBe('rgba(18, 52, 86, 0.2)');
  session.apply([{ key: 'pageBackgroundColor', value: 'rgba(18, 52, 86, 0.75)' }]);
  expect(root.querySelector('#background')?.getAttribute('fill')).toBe('#123456');
  expect(root.querySelector('#background')?.getAttribute('fill-opacity')).toBe('0.75');
  expect(session.inspect('pageBackgroundColor').value).toBe('rgba(18, 52, 86, 0.75)');
  session.undo();
  expect(root.innerHTML).toBe(before);
  session.redo();
  expect(session.inspect('pageBackgroundColor').value).toBe('rgba(18, 52, 86, 0.75)');
});

it('rejects an invalid background color without changing the page', () => {
  const { root, session } = pageSession(
    '<rect id="background" width="100" height="100" fill="#123456"/>',
  );
  const before = root.innerHTML;

  expect(() => session.apply([{ key: 'pageBackgroundColor', value: 'not-a-color' }])).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('clears a background color without turning it black', () => {
  const { root, session } = pageSession(
    '<rect id="background" width="100" height="100" fill="#123456"/>',
  );
  const before = root.innerHTML;

  session.apply([{ key: 'pageBackgroundColor', value: '' }]);
  expect(root.querySelector('#background')).toBeNull();
  expect(session.inspect('pageBackgroundKind').value).toBe('none');
  session.undo();
  expect(root.innerHTML).toBe(before);
});

it('reports a background gradient shadowed outside the selected SVG as unavailable', () => {
  document.body.innerHTML = '<div id="background-fill"></div><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="background-fill"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="100" height="100" fill="url(#background-fill)"/></svg>';
  const session = createElementEditorSession(PPT_PAGE_SCHEMA, document.querySelector('svg')!, {
    handlers: PPT_PAGE_FIELD_HANDLERS,
  });

  expect(session.inspect('pageBackgroundKind').value).toBe('unavailable');
});

it('recognizes a single background rect in the first untransformed group', () => {
  const { root, session } = pageSession(
    '<g fill="#123456"><rect id="background" width="100" height="100"/></g><circle cx="10" cy="10" r="5"/>',
  );
  const before = root.innerHTML;

  expect(session.inspect('pageBackgroundKind').value).toBe('solid');
  expect(session.inspect('pageBackgroundColor').value).toBe('#123456');
  session.apply([{ key: 'pageBackgroundColor', value: '#ABCDEF' }]);
  expect(root.querySelector('#background')?.getAttribute('fill')).toBe('#ABCDEF');
  session.undo();
  expect(root.innerHTML).toBe(before);
});

it('restores a removed background without replacing it or reverting other content', () => {
  const { root, session } = pageSession(
    '<rect id="background" width="100" height="100" style="fill:#123456;fill-opacity:0.5"/><circle id="content" cx="10" cy="10" r="5" fill="#000"/>',
  );
  const background = root.querySelector('#background')!;
  const original = backgroundBaseline(root);

  session.apply([{ key: 'pageBackgroundKind', value: 'none' }]);
  root.querySelector('#content')!.setAttribute('fill', '#FF0000');

  restorePPTPageBackground(root, original);
  expect(root.firstElementChild).toBe(background);
  expect((background as SVGElement).style.fill).toBe('rgb(18, 52, 86)');
  expect((background as SVGElement).style.fillOpacity).toBe('0.5');
  expect(root.querySelector('#content')!.getAttribute('fill')).toBe('#FF0000');
});

it('removes only the background added since the original page', () => {
  const { root, session } = pageSession('<circle id="content" r="5"/><rect id="overlay" width="100" height="100" fill="#123456"/>');
  const original = backgroundBaseline(root);
  const before = root.innerHTML;

  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);

  restorePPTPageBackground(root, original);
  expect(root.innerHTML).toBe(before);
});

it('restores the original gradient reference and keeps unrelated opacity changes', () => {
  const { root, session } = pageSession('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#123456"/></linearGradient></defs><rect id="background" width="100" height="100" fill="url(#gradient)" fill-opacity="0.5"/>');
  const original = backgroundBaseline(root);

  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  root.querySelector('#background')!.setAttribute('fill-opacity', '0.25');

  restorePPTPageBackground(root, original);
  expect(root.querySelector('#background')!.getAttribute('fill')).toBe('url(#gradient)');
  expect(root.querySelector('#background')!.getAttribute('fill-opacity')).toBe('0.25');
  expect(root.querySelector('#gradient')).not.toBeNull();
});

it('restores a grouped background while preserving a later group color edit', () => {
  const { root, session } = pageSession('<g id="group" fill="#123456"><rect id="background" width="100" height="100"/></g><circle id="content" r="5"/>');
  const original = backgroundBaseline(root);
  const background = root.querySelector('#background')!;

  session.apply([{ key: 'pageBackgroundKind', value: 'none' }]);
  root.querySelector('#group')!.setAttribute('fill', '#ABCDEF');

  restorePPTPageBackground(root, original);
  expect(root.querySelector('#background')).toBe(background);
  expect(root.querySelector('#group')!.getAttribute('fill')).toBe('#ABCDEF');
  expect((background as SVGElement).getAttribute('fill')).toBe('#123456');
});

it('does not restore a gradient reference to a duplicate or replaced resource', () => {
  const { root, session } = pageSession('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#123456"/></linearGradient></defs><rect id="background" width="100" height="100" fill="url(#gradient)"/>');
  const original = backgroundBaseline(root);

  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  root.querySelector('defs')!.append(root.querySelector('#gradient')!.cloneNode(true));
  const before = root.innerHTML;

  expect(() => restorePPTPageBackground(root, original)).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('does not restore a resource whose id collides with the page root', () => {
  const { root, session } = pageSession('<defs><linearGradient id="gradient"><stop offset="0" stop-color="#123456"/></linearGradient></defs><rect id="background" width="100" height="100" fill="url(#gradient)"/>');

  root.id = 'gradient';
  const original = backgroundBaseline(root);

  session.apply([{ key: 'pageBackgroundKind', value: 'solid' }]);
  const before = root.innerHTML;

  expect(() => restorePPTPageBackground(root, original)).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('does not remove an original foreground object that later fills the page', () => {
  const { root } = pageSession('<circle id="content" r="5"/><rect id="overlay" width="100" height="100" fill="#123456"/>');
  const original = backgroundBaseline(root);

  root.querySelector('#content')!.remove();
  const before = root.innerHTML;

  expect(() => restorePPTPageBackground(root, original)).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('does not restore a removed background over an element with the same id', () => {
  const { root, session } = pageSession('<rect id="background" width="100" height="100" fill="#123456"/><circle id="content" r="5"/>');
  const original = backgroundBaseline(root);

  session.apply([{ key: 'pageBackgroundKind', value: 'none' }]);
  root.querySelector('#content')!.id = 'background';
  const before = root.innerHTML;

  expect(() => restorePPTPageBackground(root, original)).toThrow();
  expect(root.innerHTML).toBe(before);
});

it('does not replace a different background object with the original even when ids match', () => {
  const { root, session } = pageSession('<rect id="background" width="100" height="100" fill="#123456"/><circle id="content" r="5"/>');
  const original = backgroundBaseline(root);
  const oldBackground = root.querySelector('#background')!;
  const replacement = oldBackground.cloneNode(true) as Element;

  replacement.setAttribute('fill', '#ABCDEF');
  session.apply([{ key: 'pageBackgroundKind', value: 'none' }]);
  root.insertBefore(replacement, root.firstChild);
  const before = root.innerHTML;

  expect(() => restorePPTPageBackground(root, original)).toThrow();
  expect(root.innerHTML).toBe(before);
  expect(root.querySelector('#background')).toBe(replacement);
});
