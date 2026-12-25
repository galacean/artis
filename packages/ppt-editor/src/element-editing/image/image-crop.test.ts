// @vitest-environment jsdom
import { createElementEditorSession } from '@galacean/design-system/element-editor';
import { afterEach, expect, it, vi } from 'vitest';
import { PPT_ELEMENT_SCHEMA } from '../element-schema';
import { PPT_FIELD_HANDLERS } from '../field-handlers';
import { replacePPTImageSource, requiresPPTImageCropFitRebase } from './image-crop-handlers';
import { clipShapeType } from '../resources/clipping/clips';
import { setImageCrop } from './image-crop';
import { capturePPTComputedStyle } from '../svg-attributes';
import { samePPTResourceOrigin } from '../resources/resource-definitions';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function setup(aspect: string | null, source: { width: number; height: number }, clip = '') {
  class LoadedImage {
    complete = true;
    naturalWidth = source.width;
    naturalHeight = source.height;
    crossOrigin: string | null = null;
    src = '';
  }
  vi.stubGlobal('Image', LoadedImage);
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${clip}<image id="photo" x="10" y="20" width="200" height="100" href="image.png"${aspect === null ? '' : ` preserveAspectRatio="${aspect}"`}${clip ? ' clip-path="url(#mask)"' : ''}/></svg>`;
  const root = document.querySelector('svg')!;
  const image = root.querySelector('image')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(root, { getCTM: identity });
  Object.assign(image, { getCTM: identity, getBBox: () => ({ x: 10, y: 20, width: 200, height: 100 }) });

  return { root, image, session: createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS }) };
}

it.each([
  ['xMidYMid meet', { width: 100, height: 100 }, [-0.498, 0, 2, 1]],
  ['xMaxYMax slice', { width: 100, height: 100 }, [0.001, 0.5, 1, 0.5]],
  ['none', { width: 100, height: 100 }, [0.001, 0, 1, 1]],
  ['defer none', { width: 0, height: 0 }, [0.001, 0, 1, 1]],
  [null, { width: 100, height: 100 }, [-0.498, 0, 2, 1]],
] as const)('preserves %s when applying a small image crop and reopening', (aspect, size, expected) => {
  const { root, image, session } = setup(aspect, size);
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.001 }]);
  const wrapper = image.parentElement!;
  const viewBox = wrapper.getAttribute('viewBox')!.split(/\s+/).map(Number);

  expected.forEach((value, index) => expect(viewBox[index]).toBeCloseTo(value, 7));
  expect(session.inspect('imageCropX').value).toBeCloseTo(0.001, 7);
  expect(session.inspect('imageCropWidth').value).toBeCloseTo(1, 7);
  const saved = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.outerHTML).toBe(saved);

  document.body.innerHTML = saved;
  const reopened = document.querySelector('image')!;
  const reopenedRoot = document.querySelector('svg')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  expect(reopenedSession.inspect('imageCropX').value).toBeCloseTo(0.001, 7);
  reopenedSession.apply([{ key: 'imageCropX', value: 0 }]);
  expect(reopened.parentElement).toBe(reopenedRoot);
  expect(reopened.getAttribute('preserveAspectRatio')).toBe(aspect);
  reopenedSession.undo();
  expect(reopenedRoot.outerHTML).toBe(saved);
});

it('keeps all four visible crop values stable across repeated edits and reopening', () => {
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 });

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  session.apply([{ key: 'imageCropY', value: 0.2 }]);
  session.apply([{ key: 'imageCropWidth', value: 0.8 }]);
  session.apply([{ key: 'imageCropHeight', value: 0.7 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.3 0.2 1.6 0.7');
  for (const [key, value] of [['imageCropX', 0.1], ['imageCropY', 0.2], ['imageCropWidth', 0.8], ['imageCropHeight', 0.7]] as const) {
    expect(session.inspect(key).value).toBeCloseTo(value, 7);
  }
  const saved = root.outerHTML;

  document.body.innerHTML = saved;
  const reopened = document.querySelector('image')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  for (const [key, value] of [['imageCropX', 0.1], ['imageCropY', 0.2], ['imageCropWidth', 0.8], ['imageCropHeight', 0.7]] as const) {
    expect(reopenedSession.inspect(key).value).toBeCloseTo(value, 7);
  }
  reopenedSession.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropY', value: 0 }, { key: 'imageCropWidth', value: 1 }, { key: 'imageCropHeight', value: 1 }]);
  expect(reopened.parentElement).toBe(document.querySelector('svg'));
  expect(reopened.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
});

it('keeps an existing imported crop in its original coordinate system', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg x="10" y="20" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image id="photo" x="0" y="0" width="1" height="1" href="image.png" preserveAspectRatio="none"/></svg></svg>';
  const image = document.querySelector('image')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS });

  expect(session.inspect('imageCropX').value).toBe(0.25);
  session.apply([{ key: 'imageCropX', value: 0.3 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('0.3 0 0.5 1');
});

it('preserves an imported picture’s identity when clearing its crop, including undo and redo', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><svg data-pptx-shape-id="17" data-pptx-shape-scope="slide" data-pptx-shape-name="Product photo" x="10" y="20" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image id="photo" x="0" y="0" width="1" height="1" href="image.png" preserveAspectRatio="none"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS });
  const original = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropWidth', value: 1 }]);

  expect(image.parentElement).toBe(root);
  expect(image.getAttribute('data-pptx-shape-id')).toBe('17');
  expect(image.getAttribute('data-pptx-shape-scope')).toBe('slide');
  expect(image.getAttribute('data-pptx-shape-name')).toBe('Product photo');
  expect(image.getAttribute('width')).toBe('200');
  expect(image.getAttribute('height')).toBe('100');
  const cleared = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(original);
  session.redo();
  expect(root.outerHTML).toBe(cleared);
});

it('preserves an imported picture’s custom contour when clearing its crop', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="mask" clipPathUnits="userSpaceOnUse"><polygon points="0.25,0 0.75,0 0.5,1"/></clipPath></defs><svg data-pptx-shape-id="17" data-pptx-shape-scope="slide" data-pptx-crop="1" x="10" y="20" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image id="photo" x="0" y="0" width="1" height="1" href="image.png" preserveAspectRatio="none" clip-path="url(#mask)"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS });
  const original = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropWidth', value: 1 }]);

  expect(image.parentElement).toBe(root);
  expect(image.getAttribute('data-pptx-shape-id')).toBe('17');
  expect(root.querySelector('#mask')?.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
  expect(root.querySelector('#mask polygon')?.getAttribute('points')).toBe('0,0 1,0 0.5,1');
  const cleared = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(original);
  session.redo();
  expect(root.outerHTML).toBe(cleared);
});

it('rejects clearing a crop when both the wrapper and image have independent identities', () => {
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 });

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  session.endInteraction();
  const wrapper = image.parentElement!;

  wrapper.id = 'picture-frame';
  wrapper.setAttribute('data-pptx-shape-id', '17');
  wrapper.setAttribute('data-pptx-shape-scope', 'slide');
  const cropped = root.outerHTML;

  expect(() => session.apply([{ key: 'imageCropX', value: 0 }])).toThrow(/标识/);
  expect(root.outerHTML).toBe(cropped);
  expect(image.parentElement).toBe(wrapper);
  expect(wrapper.id).toBe('picture-frame');
  expect(wrapper.getAttribute('data-pptx-shape-id')).toBe('17');
});

it.each([
  ['conflicting picture metadata', 'data-pptx-shape-id="17"', 'data-pptx-shape-id="18"'],
  ['unknown wrapper metadata', 'data-pptx-custom="keep"', ''],
] as const)('keeps the full page unchanged when clearing a crop with %s', (_label, wrapperMetadata, imageMetadata) => {
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="mask" clipPathUnits="userSpaceOnUse"><polygon points="0.25,0 0.75,0 0.5,1"/></clipPath></defs><svg ${wrapperMetadata} data-pptx-crop="1" x="10" y="20" width="200" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden"><image id="photo" ${imageMetadata} x="0" y="0" width="1" height="1" href="image.png" preserveAspectRatio="none" clip-path="url(#mask)"/></svg></svg>`;
  const root = document.querySelector('svg')!;
  const image = root.querySelector('#photo')!;
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, image, { handlers: PPT_FIELD_HANDLERS });
  const before = root.outerHTML;

  expect(() => session.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropWidth', value: 1 }])).toThrow();
  expect(root.outerHTML).toBe(before);
  expect(session.canUndo).toBe(false);
});

it('keeps a custom contour and its fitted crop basis when a recorded wrapper has picture metadata', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><polygon points="0,0 1,0 0.5,1"/></clipPath></defs>';
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  session.endInteraction();
  const wrapper = image.parentElement!;

  wrapper.setAttribute('data-pptx-shape-id', '17');
  wrapper.setAttribute('data-pptx-shape-scope', 'slide');
  const cropped = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0 }]);

  expect(image.parentElement).toBe(root);
  expect(image.getAttribute('data-pptx-shape-id')).toBe('17');
  expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  expect(root.querySelector('#mask')?.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
  const coordinates = root.querySelector('#mask polygon')!.getAttribute('points')!.split(/[\s,]+/).map(Number);

  [0, 0, 1, 0, 0.5, 1].forEach((expected, index) => expect(coordinates[index]).toBeCloseTo(expected));
  const cleared = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(cropped);
  session.redo();
  expect(root.outerHTML).toBe(cleared);

  document.body.innerHTML = cleared;
  const reopened = document.querySelector('#photo')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  expect(reopened.getAttribute('data-pptx-shape-id')).toBe('17');
  expect(reopenedSession.inspect('imageCropX').value).toBe(0);
  reopenedSession.apply([{ key: 'imageCropX', value: 0.1 }]);
  reopenedSession.undo();
  expect(document.querySelector('svg')?.outerHTML).toBe(cleared);
});

it.each([
  ['rect', '<rect x="0" y="0" width="1" height="1"/>'],
  ['ellipse', '<ellipse cx="0.5" cy="0.5" rx="0.5" ry="0.5"/>'],
  ['circle', '<circle cx="0.5" cy="0.5" r="0.5"/>'],
] as const)('preserves an existing %s clip while cropping a fitted image', (kind, shape) => {
  const clip = `<defs><clipPath id="mask" clipPathUnits="objectBoundingBox">${shape}</clipPath></defs>`;
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.001 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.498 0 2 1');
  expect(session.inspect('clipShapeType').value).toBe(kind);
  expect(session.inspect('imageCropX').value).toBeCloseTo(0.001, 7);
  if (kind === 'circle') {
    expect(session.inspect('clipR').value).toBeCloseTo(0.5);
    const current = root.outerHTML;

    expect(() => session.apply([{ key: 'clipR', value: 0.4 }])).toThrow();
    expect(root.outerHTML).toBe(current);
  }
  const saved = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.outerHTML).toBe(saved);

  document.body.innerHTML = saved;
  const reopened = document.querySelector('image')!;
  const reopenedRoot = document.querySelector('svg')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  expect(reopenedSession.inspect('clipShapeType').value).toBe(kind);
  reopenedSession.apply([{ key: 'imageCropX', value: 0 }]);
  expect(reopened.parentElement).toBe(reopenedRoot);
  expect(reopenedRoot.querySelector('#mask')?.firstElementChild?.localName).toBe(kind);
  expect(reopened.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
});

it('isolates a shared circle clip and recognizes an externally changed converted contour', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath></defs>';
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const sibling = image.cloneNode(true) as SVGElement;

  sibling.id = 'other'; sibling.setAttribute('x', '250'); root.append(sibling);
  const originalClip = root.querySelector('#mask')!;
  const original = originalClip.outerHTML;
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.001 }]);
  expect(sibling.getAttribute('clip-path')).toBe('url(#mask)');
  expect(originalClip.outerHTML).toBe(original);
  const editedId = /^url\(#([^)]*)\)$/.exec(image.getAttribute('clip-path')!)![1];
  const editedClip = root.querySelector(`#${editedId}`)!;

  expect(editedClip).not.toBe(originalClip);
  expect(clipShapeType(editedClip)).toBe('circle');
  const saved = root.outerHTML;

  session.undo();
  expect(root.outerHTML).toBe(before);
  session.redo();
  expect(root.outerHTML).toBe(saved);
  const changed = root.querySelector(`#${editedId} ellipse`)!;

  changed.setAttribute('rx', '0.25');
  expect(clipShapeType(root.querySelector(`#${editedId}`)!)).toBe('ellipse');
});

it.each([
  ['', false],
  ['<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath></defs>', true],
] as const)('rebases a cropped image when replacing the source, including clip=%s', (clip, hasCircle) => {
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(requiresPPTImageCropFitRebase(image)).toBe(true);
  const before = root.outerHTML;
  const transaction = replacePPTImageSource(image, 'new.png', { width: 200, height: 100 });

  expect(image.getAttribute('href')).toBe('new.png');
  expect(image.parentElement?.getAttribute('viewBox')).toBe('0.1 0 1 1');
  expect(session.inspect('imageCropX').value).toBeCloseTo(0.1);
  if (hasCircle) {
    expect(session.inspect('clipShapeType').value).toBe('circle');
    expect(root.querySelector('#mask circle')).not.toBeNull();
  }
  const after = root.outerHTML;

  transaction.undo();
  expect(root.outerHTML).toBe(before);
  transaction.redo();
  expect(root.outerHTML).toBe(after);

  document.body.innerHTML = after;
  const reopened = document.querySelector('image')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  expect(reopenedSession.inspect('imageCropX').value).toBeCloseTo(0.1);
  reopenedSession.apply([{ key: 'imageCropX', value: 0 }]);
  expect(reopened.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  expect(reopened.getAttribute('href')).toBe('new.png');
});

it('does not change a cropped image if replacement dimensions are invalid', () => {
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 });

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  const before = root.outerHTML;

  expect(() => replacePPTImageSource(image, 'new.png', { width: 0, height: 100 })).toThrow(/图片尺寸/);
  expect(root.outerHTML).toBe(before);
});

it.each(['path', 'polygon'] as const)('keeps a custom %s clip attached to the visible frame after replacement', kind => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><rect x="0" y="0" width="1" height="1"/></clipPath></defs>';
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  const definition = root.querySelector('#mask')!;
  const shape = document.createElementNS('http://www.w3.org/2000/svg', kind);

  if (kind === 'path') {shape.setAttribute('d', 'M-0.3 0 L1.7 0 A1 0.5 30 0 1 1.7 1 L-0.3 1 Z');} else {shape.setAttribute('points', '-0.3,0 1.7,0 1.7,1 -0.3,1');}
  definition.firstElementChild!.replaceWith(shape);
  const before = root.outerHTML;

  const transaction = replacePPTImageSource(image, 'new.png', { width: 200, height: 100 });

  expect(image.parentElement?.getAttribute('viewBox')).toBe('0.1 0 1 1');
  expect(session.inspect('clipShapeType').value).toBe(kind);
  if (kind === 'path') {
    expect(shape.getAttribute('d')).toMatch(/^M\s*0\.1\s+0/);
    expect(shape.getAttribute('d')).toContain('A');
  } else {
    const values = shape.getAttribute('points')!.split(/[\s,]+/).map(Number);

    [0.1, 0, 1.1, 0, 1.1, 1, 0.1, 1].forEach((value, index) => expect(values[index]).toBeCloseTo(value, 10));
  }
  const after = root.outerHTML;

  transaction.undo();
  expect(root.outerHTML).toBe(before);
  transaction.redo();
  expect(root.outerHTML).toBe(after);
});

it.each([
  ['path', 'd', 'M0 0 L1 0 A0.5 0.5 30 0 1 1 1 L0 1 Z'],
  ['polygon', 'points', '0,0 1,0 0.5,1'],
] as const)('uses the image frame for a userSpaceOnUse %s clip', (tag, attribute, value) => {
  const clip = `<defs><clipPath id="mask" clipPathUnits="userSpaceOnUse"><${tag} ${attribute}="${value}"/></clipPath></defs>`;
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const shape = root.querySelector(`#mask ${tag}`)!;

  shape.setAttribute(attribute, tag === 'path'
    ? 'M10 20 L210 20 A100 50 30 0 1 210 120 L10 120 Z'
    : '10,20 210,20 110,120');
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.3 0 2 1');
  if (tag === 'polygon') {
    const points = shape.getAttribute('points')!.split(/[\s,]+/).map(Number);

    [-0.3, 0, 1.7, 0, 0.7, 1].forEach((point, index) => expect(points[index]).toBeCloseTo(point, 10));
  } else {
    expect(shape.getAttribute('d')).toContain('A');
  }
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('leaves custom clip data byte-for-byte unchanged when the replacement has the same aspect ratio', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><rect x="0" y="0" width="1" height="1"/></clipPath></defs>';
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  const definition = root.querySelector('#mask')!;
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');

  shape.setAttribute('d', 'M -0.3 0 L 1.7 0 L 0.7 1 Z');
  definition.firstElementChild!.replaceWith(shape);
  const beforeClip = definition.outerHTML;

  replacePPTImageSource(image, 'same-ratio.png', { width: 200, height: 200 });

  expect(definition.outerHTML).toBe(beforeClip);
  expect(image.getAttribute('href')).toBe('same-ratio.png');
});

it.each([
  ['path', 'd', 'M0 0 L1 0 A0.5 0.5 30 0 1 1 1 L0 1 Z'],
  ['polygon', 'points', '0,0 1,0 0.5,1'],
] as const)('keeps a custom %s clip attached while crop values change and reset', (tag, attribute, value) => {
  const clip = `<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><${tag} ${attribute}="${value}"/></clipPath></defs>`;
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.3 0 2 1');
  expect(root.querySelector('#mask')?.getAttribute('clipPathUnits')).toBe('userSpaceOnUse');
  expect(session.inspect('clipShapeType').value).toBe(tag);
  session.apply([{ key: 'imageCropWidth', value: 0.8 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.3 0 1.6 1');
  const saved = root.outerHTML;

  session.undo();
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.3 0 2 1');
  session.redo();
  expect(root.outerHTML).toBe(saved);
  document.body.innerHTML = saved;
  const reopened = document.querySelector('image')!;
  const reopenedSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, reopened, { handlers: PPT_FIELD_HANDLERS });

  reopenedSession.apply([{ key: 'imageCropX', value: 0 }, { key: 'imageCropWidth', value: 1 }]);
  expect(reopened.parentElement).toBe(document.querySelector('svg'));
  expect(document.querySelector('#mask')?.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
  expect(reopenedSession.inspect('clipShapeType').value).toBe(tag);
  reopenedSession.undo();
  expect(document.querySelector('svg')?.outerHTML).toBe(saved);
  expect(before).not.toBe(saved);
});

it('preserves a circular contour when width and height crop values differ', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath></defs>';
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropWidth', value: 0.8 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.5 0 1.6 1');
  expect(session.inspect('clipShapeType').value).toBe('circle');
  expect(root.querySelector('#mask ellipse')).not.toBeNull();
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it.each([
  ['path', '<path d="M0 0L1 0L0.5 1Z"/>'],
  ['polygon', '<polygon points="0,0 1,0 0.5,1"/>'],
] as const)('does not alter another image using the same custom %s clip', (_kind, shape) => {
  const clip = `<defs><clipPath id="mask" clipPathUnits="objectBoundingBox">${shape}</clipPath></defs>`;
  const { root, image, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const sibling = image.cloneNode(true) as SVGElement;

  sibling.id = 'other'; sibling.setAttribute('x', '250'); root.append(sibling);
  const original = root.querySelector('#mask')!.outerHTML;
  const before = root.outerHTML;

  session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(sibling.getAttribute('clip-path')).toBe('url(#mask)');
  expect(root.querySelector('#mask')?.outerHTML).toBe(original);
  expect(image.getAttribute('clip-path')).not.toBe('url(#mask)');
  session.undo();
  expect(root.outerHTML).toBe(before);
});

it('leaves a styled custom contour unchanged when its transform cannot be converted', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><path d="M0 0L1 0L1 1Z" style="transform: scale(0.5)"/></clipPath></defs>';
  const { root, session } = setup('xMidYMid meet', { width: 100, height: 100 }, clip);
  const before = root.outerHTML;

  expect(() => session.apply([{ key: 'imageCropX', value: 0.1 }])).toThrow(/样式/);
  expect(root.outerHTML).toBe(before);
  expect(session.canUndo).toBe(false);
});

it('does not mutate an image if its intrinsic dimensions are not yet available', () => {
  const source = { width: 0, height: 0 };
  const { root, image, session } = setup('xMidYMid meet', source);
  const before = root.outerHTML;

  expect(() => session.apply([{ key: 'imageCropX', value: 0.001 }])).toThrow(/图片/);
  expect(root.outerHTML).toBe(before);
  expect(image.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
  source.width = 100; source.height = 100;
  session.apply([{ key: 'imageCropX', value: 0.001 }]);
  expect(image.parentElement?.getAttribute('viewBox')).toBe('-0.498 0 2 1');
});

it('rejects a crop that would round to a zero-width PowerPoint source rectangle', () => {
  const { root, image } = setup('none', { width: 100, height: 100 });
  const before = root.outerHTML;

  expect(() => setImageCrop(image, { x: 0, y: 0, width: 0.000001, height: 1 })).toThrow(/裁剪/);
  expect(root.outerHTML).toBe(before);
});

it.each([
  ['path', 'd', 'M0 0L1 0L1 1Z', 'clipPathData', 'M0 0L'],
  ['polygon', 'points', '0,0 1,0 1,1', 'clipPoints', '0,0 1'],
] as const)('does not write invalid %s clip data', (tag, attribute, original, key, invalid) => {
  const clip = `<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><${tag} ${attribute}="${original}"/></clipPath></defs>`;
  const { root, session } = setup('none', { width: 100, height: 100 }, clip);
  const before = root.outerHTML;

  expect(() => session.apply([{ key, value: invalid }])).toThrow();
  expect(root.outerHTML).toBe(before);
  expect(session.canUndo).toBe(false);
});

it('accepts sign-separated polygon coordinates supported by the ppt-master parser', () => {
  const clip = '<defs><clipPath id="mask" clipPathUnits="objectBoundingBox"><polygon points="0,0 1,0 1,1"/></clipPath></defs>';
  const { root, session } = setup('none', { width: 100, height: 100 }, clip);

  session.apply([{ key: 'clipPoints', value: '0 0 1-1 2 3' }]);
  expect(root.querySelector('#mask polygon')?.getAttribute('points')).toBe('0 0 1-1 2 3');
  session.undo();
  expect(root.querySelector('#mask polygon')?.getAttribute('points')).toBe('0,0 1,0 1,1');
});

it('undoes one image crop without losing a later crop on another image sharing its clip', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="shared" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1"/></clipPath></defs><svg x="0" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="first" x="0" y="0" width="1" height="1" href="first.png" preserveAspectRatio="none" clip-path="url(#shared)"/></svg><svg x="150" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="second" x="0" y="0" width="1" height="1" href="second.png" preserveAspectRatio="none" clip-path="url(#shared)"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const first = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;
  const original = root.outerHTML;
  const firstSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, first, { handlers: PPT_FIELD_HANDLERS });
  const secondSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, second, { handlers: PPT_FIELD_HANDLERS });

  firstSession.apply([{ key: 'imageCropX', value: 0.3 }]);
  secondSession.apply([{ key: 'imageCropX', value: 0.35 }]);
  expect(root.querySelector('#shared rect')?.getAttribute('x')).toBe('0.25');
  expect(second.getAttribute('clip-path')).not.toBe('url(#shared)');
  const secondBefore = second.parentElement!.outerHTML;
  const secondClipId = /^url\(#([^)]*)\)$/.exec(second.getAttribute('clip-path')!)![1];
  const secondClipBefore = root.querySelector(`#${secondClipId}`)!.outerHTML;

  firstSession.undo();

  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(root.querySelector(`#${secondClipId}`)!.outerHTML).toBe(secondClipBefore);
  expect(first.parentElement?.getAttribute('viewBox')).toBe('0.25 0 0.5 1');
  expect(firstSession.inspect('clipShapeType').value).toBe('rect');
  const firstClipId = /^url\(#([^)]*)\)$/.exec(first.getAttribute('clip-path')!)![1];

  expect(firstClipId).toBe('shared');
  expect(root.querySelector(`#${firstClipId} rect`)?.getAttribute('x')).toBe('0.25');

  firstSession.redo();
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(root.querySelector(`#${secondClipId}`)!.outerHTML).toBe(secondClipBefore);
  expect(first.parentElement?.getAttribute('viewBox')).toBe('0.3 0 0.5 1');
  firstSession.undo();
  secondSession.undo();
  expect(root.outerHTML).toBe(original);
});

it('undoes one clip-radius edit without removing another image’s later clip edit', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="shared" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1"/></clipPath></defs><svg x="0" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="first" x="0" y="0" width="1" height="1" href="first.png" preserveAspectRatio="none" clip-path="url(#shared)"/></svg><svg x="150" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="second" x="0" y="0" width="1" height="1" href="second.png" preserveAspectRatio="none" clip-path="url(#shared)"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const first = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;
  const original = root.outerHTML;
  const firstSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, first, { handlers: PPT_FIELD_HANDLERS });
  const secondSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, second, { handlers: PPT_FIELD_HANDLERS });

  firstSession.apply([{ key: 'clipRx', value: 0.05 }]);
  secondSession.apply([{ key: 'clipRx', value: 0.1 }]);
  const secondBefore = second.parentElement!.outerHTML;
  const secondClipId = /^url\(#([^)]*)\)$/.exec(second.getAttribute('clip-path')!)![1];
  const secondClipBefore = root.querySelector(`#${secondClipId}`)!.outerHTML;

  firstSession.undo();

  expect(first.getAttribute('clip-path')).toBe('url(#shared)');
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(root.querySelector(`#${secondClipId}`)!.outerHTML).toBe(secondClipBefore);
  expect(secondSession.inspect('clipRx').value).toBeCloseTo(0.1);
  firstSession.redo();
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(root.querySelector(`#${secondClipId}`)!.outerHTML).toBe(secondClipBefore);
  firstSession.undo();
  secondSession.undo();
  expect(root.outerHTML).toBe(original);
});

it('undoes one first-time crop without deleting later image metadata or sibling edits', () => {
  const { root, image: first, session: firstSession } = setup('xMidYMid meet', { width: 100, height: 100 });
  const second = first.cloneNode(true) as SVGElement;

  second.id = 'second'; second.setAttribute('x', '250'); root.append(second);
  const secondSession = createElementEditorSession(PPT_ELEMENT_SCHEMA, second, { handlers: PPT_FIELD_HANDLERS });

  firstSession.apply([{ key: 'imageCropX', value: 0.1 }]);
  secondSession.apply([{ key: 'imageCropX', value: 0.2 }]);
  const secondBefore = second.parentElement!.outerHTML;

  firstSession.undo();

  expect(first.parentElement).toBe(root);
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(secondSession.inspect('imageCropX').value).toBeCloseTo(0.2);
  const metadata = JSON.parse(root.getAttribute('data-ppt-editor-image-crop-aspects')!);

  expect(metadata.photo).toBeUndefined();
  expect(metadata.second).toBeDefined();
  firstSession.redo();
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(secondSession.inspect('imageCropX').value).toBeCloseTo(0.2);
  expect(JSON.parse(root.getAttribute('data-ppt-editor-image-crop-aspects')!).photo).toBeDefined();
});

it('isolates the original clip when another image starts using the edited resource later', () => {
  document.body.innerHTML = '<div id="mask-2"></div><svg xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="mask" clipPathUnits="userSpaceOnUse"><rect x="0.25" y="0" width="0.5" height="1"/></clipPath></defs><svg x="0" y="0" width="100" height="100" viewBox="0.25 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="first" x="0" y="0" width="1" height="1" href="first.png" preserveAspectRatio="none" clip-path="url(#mask)"/></svg><svg x="150" y="0" width="100" height="100" viewBox="0.3 0 0.5 1" preserveAspectRatio="none" overflow="hidden" data-pptx-crop="1"><image id="second" x="0" y="0" width="1" height="1" href="second.png" preserveAspectRatio="none" clip-path="url(#mask)"/></svg></svg>';
  const root = document.querySelector('svg')!;
  const first = root.querySelector('#first')!;
  const second = root.querySelector('#second')!;

  second.removeAttribute('clip-path');
  const clip = root.querySelector('#mask')!;
  const baseline = clip.cloneNode(true) as Element;

  capturePPTComputedStyle(clip, baseline);
  const session = createElementEditorSession(PPT_ELEMENT_SCHEMA, first, { handlers: PPT_FIELD_HANDLERS });

  session.apply([{ key: 'imageCropX', value: 0.3 }]);
  second.setAttribute('clip-path', 'url(#mask)');
  const secondBefore = second.parentElement!.outerHTML;
  const sharedBefore = clip.outerHTML;

  session.undo();

  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(clip.outerHTML).toBe(sharedBefore);
  expect(first.parentElement?.getAttribute('viewBox')).toBe('0.25 0 0.5 1');
  const isolatedId = /^url\(#([^)]*)\)$/.exec(first.getAttribute('clip-path')!)![1];

  expect(isolatedId).not.toBe('mask');
  expect(isolatedId).not.toBe('mask-2');
  const isolated = root.querySelector(`#${isolatedId}`)!;

  expect(isolated.querySelector('rect')?.getAttribute('x')).toBe('0.25');
  expect(samePPTResourceOrigin(isolated, baseline)).toBe(true);
  session.redo();
  expect(first.getAttribute('clip-path')).toBe('url(#mask)');
  expect(second.parentElement!.outerHTML).toBe(secondBefore);
  expect(clip.outerHTML).toBe(sharedBefore);
});

it('declares data-pptx-crop="1" when cropping an image with an existing clip-path or attaching/creating a clip-path on a cropped image', () => {
  // Crop an image with an existing clip path.
  const firstCase = setup('none', { width: 100, height: 100 }, '<defs><clipPath id="mask"><rect x="10" y="20" width="200" height="100"/></clipPath></defs>');

  firstCase.session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(firstCase.image.parentElement?.localName).toBe('svg');
  expect(firstCase.image.parentElement?.getAttribute('data-pptx-crop')).toBe('1');
  firstCase.session.undo();
  expect(firstCase.image.parentElement).toBe(firstCase.root);

  // Attach an existing clip path to a cropped image.
  const secondCase = setup('none', { width: 100, height: 100 });
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const existing = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');

  existing.setAttribute('id', 'existing-mask');
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');

  rect.setAttribute('x', '0');
  rect.setAttribute('y', '0');
  rect.setAttribute('width', '1');
  rect.setAttribute('height', '1');
  existing.append(rect);
  defs.append(existing);
  secondCase.root.prepend(defs);
  secondCase.session.apply([{ key: 'imageCropX', value: 0.1 }]);
  expect(secondCase.image.parentElement?.getAttribute('data-pptx-crop')).toBeNull();
  secondCase.session.apply([{ key: 'clipPath', value: 'existing-mask' }]);
  expect(secondCase.image.parentElement?.getAttribute('data-pptx-crop')).toBe('1');
  secondCase.session.apply([{ key: 'clipPath', value: 'none' }]);
  expect(secondCase.image.parentElement?.getAttribute('data-pptx-crop')).toBeNull();

  // Create a clip path for the same cropped image.
  secondCase.session.apply([{ key: 'clipPath', value: '__create-ellipse' }]);
  expect(secondCase.image.getAttribute('clip-path')).toMatch(/^url\(#ppt-ellipse-clip/);
  expect(secondCase.image.parentElement?.getAttribute('data-pptx-crop')).toBe('1');
});
