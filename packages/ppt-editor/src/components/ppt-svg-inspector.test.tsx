// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createPPTElementMasterSchema,
  createPPTPageMasterSchema,
  PPT_ELEMENT_SCHEMA,
  PPT_PAGE_SCHEMA,
  PPTQuickEditShell,
  PPTSvgInspector,
} from '../index';

vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('renders an independently reusable SVG inspector and preserves edit undo and redo', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect id="box" x="10" y="20" width="100" height="50" /></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.querySelector('rect')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(element, {
    getCTM: identity,
    getBBox: () => ({
      x: Number(element.getAttribute('x')),
      y: Number(element.getAttribute('y')),
      width: Number(element.getAttribute('width')),
      height: Number(element.getAttribute('height')),
    }),
  });
  const x = PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).find(field => field.key === 'x')!;
  const schema = { ...PPT_ELEMENT_SCHEMA, sections: [{ title: '位置', fields: [x] }] };
  const onMutation = vi.fn();

  render(<PPTSvgInspector element={element} createElementSchema={() => schema} onMutation={onMutation} />);
  const input = screen.getByLabelText('X');

  fireEvent.change(input, { target: { value: '40' } });
  fireEvent.blur(input);
  expect(element.getAttribute('x')).toBe('40');
  expect(onMutation).toHaveBeenCalledOnce();
  onMutation.mock.calls[0][0].undo();
  expect(element.getAttribute('x')).toBe('10');
  onMutation.mock.calls[0][0].redo();
  expect(element.getAttribute('x')).toBe('40');
});

it('edits font family without a product font adapter and allows a host to override it', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="20">Title</text></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.querySelector('text')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 10, y: 20, width: 100, height: 20 }) });
  const fontField = PPT_ELEMENT_SCHEMA.sections
    .flatMap(section => section.fields)
    .find(field => field.key === 'fontFamily')!;
  const schema = { ...PPT_ELEMENT_SCHEMA, sections: [{ title: '文字', fields: [fontField] }] };
  const onMutation = vi.fn();
  const hostFontChange = vi.fn();
  const FakePanel: NonNullable<import('./ppt-svg-inspector-types').PPTSvgInspectorProps['QuickEditPanel']> = ({
    schema: panelSchema,
    onStyleChange,
  }) => {
    const field = panelSchema?.commonSections
      .flatMap(section => section.fields)
      .find(item => item.key === 'fontFamily');

    return <button onClick={() => field && onStyleChange(field, 'Arial')}>choose font</button>;
  };
  const view = render(
    <PPTSvgInspector
      element={element}
      createElementSchema={() => schema}
      QuickEditPanel={FakePanel}
      onMutation={onMutation}
    />,
  );

  fireEvent.click(screen.getByText('choose font'));
  expect(element.getAttribute('font-family')).toBe('Arial');
  expect(onMutation).toHaveBeenCalledOnce();
  onMutation.mock.calls[0][0].undo();
  expect(element.getAttribute('font-family')).toBeNull();
  view.rerender(
    <PPTSvgInspector
      element={element}
      createElementSchema={() => schema}
      QuickEditPanel={FakePanel}
      onMutation={onMutation}
      onFontFamilyChange={hostFontChange}
    />,
  );
  fireEvent.click(screen.getByText('choose font'));
  expect(hostFontChange).toHaveBeenCalledWith('Arial', expect.objectContaining({ apply: expect.any(Function) }));
  expect(element.getAttribute('font-family')).toBeNull();
});

it('lets a host add image replacement and disable the inspector while it runs', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><image x="0" y="0" width="100" height="50" href="old.png"/></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.querySelector('image')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 0, y: 0, width: 100, height: 50 }) });
  const x = PPT_ELEMENT_SCHEMA.sections.flatMap(section => section.fields).find(field => field.key === 'x')!;
  const schema = { ...PPT_ELEMENT_SCHEMA, sections: [{ title: '位置', fields: [x] }] };
  const onBusyChange = vi.fn();

  render(
    <PPTSvgInspector
      element={element}
      createElementSchema={() => schema}
      onBusyChange={onBusyChange}
      renderImageReplacement={({ onBusyChange: busy }) => <button onClick={() => busy(true)}>replace image</button>}
    />,
  );
  fireEvent.click(screen.getByText('replace image'));
  expect(onBusyChange).toHaveBeenCalledWith(true);
  expect(screen.getByLabelText('X').matches(':disabled')).toBe(true);
});

it('uses a host page schema for the page edit and its history label', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"></svg>';
  const element = document.querySelector('svg')!;
  const background = PPT_PAGE_SCHEMA.sections.flatMap(section => section.fields).find(field => field.key === 'pageBackgroundKind')!;
  const pageSchema = { ...PPT_PAGE_SCHEMA, sections: [{ title: '尺寸', fields: [{ ...background, label: '自定义背景' }] }] };
  const onMutation = vi.fn();
  const FakePanel: NonNullable<import('./ppt-svg-inspector-types').PPTSvgInspectorProps['QuickEditPanel']> = ({ schema, onStyleChange }) => {
    const field = schema?.commonSections[0].fields[0];

    return <button onClick={() => field && onStyleChange(field, 'solid')}>{field?.label}</button>;
  };

  render(<PPTSvgInspector element={element} pageSchema={pageSchema} QuickEditPanel={FakePanel} onMutation={onMutation} />);
  fireEvent.click(screen.getByText('自定义背景'));
  expect(onMutation).toHaveBeenCalledOnce();
  expect(onMutation.mock.calls[0][0].label).toBe('自定义背景');
  onMutation.mock.calls[0][0].undo();
  expect(element.querySelector('[data-pptx-role="background"]')).toBeNull();
});

it('resizes a page with a custom schema that only displays one dimension', async () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"></svg>';
  const element = document.querySelector('svg')!;
  const width = PPT_PAGE_SCHEMA.sections.flatMap(section => section.fields).find(field => field.key === 'pageWidth')!;
  const pageSchema = { ...PPT_PAGE_SCHEMA, sections: [{ title: '尺寸', fields: [width] }] };
  const onPageResize = vi.fn();
  const FakePanel: NonNullable<import('./ppt-svg-inspector-types').PPTSvgInspectorProps['QuickEditPanel']> = ({ schema, onStyleChange }) => {
    const field = schema?.commonSections[0].fields[0];

    return <button onClick={() => field && onStyleChange(field, 1440)}>resize</button>;
  };

  render(<PPTSvgInspector element={element} pageSchema={pageSchema} QuickEditPanel={FakePanel} onPageResize={onPageResize} />);
  fireEvent.click(screen.getByText('resize'));
  await waitFor(() => expect(onPageResize).toHaveBeenCalledWith({ width: 1440, height: 810 }));
});

it('edits text fonts with the SDK default controls and no Designer adapter', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="20">Title</text></svg>';
  const svg = document.querySelector('svg')!;
  const element = document.querySelector('text')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(element, { getCTM: identity, getBBox: () => ({ x: 10, y: 20, width: 100, height: 20 }) });
  const onMutation = vi.fn();

  render(<PPTSvgInspector element={element} onMutation={onMutation} />);
  fireEvent.click(screen.getByLabelText('选择字体'));
  fireEvent.click(screen.getByRole('option', { name: /Arial/ }));
  expect(element.getAttribute('font-family')).toContain('Arial');
  expect(onMutation).toHaveBeenCalledOnce();
  onMutation.mock.calls[0][0].undo();
  expect(element.getAttribute('font-family')).toBeNull();
});

it('orders master schema fields and sections by content, typography, appearance, then geometry', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><text id="title" x="10" y="20">Title</text><rect id="card" x="0" y="0" width="80" height="40" rx="6"/><image id="photo" x="0" y="0" width="80" height="40" href="pic.png"/></svg>';
  const textSchema = createPPTElementMasterSchema(document.querySelector('#title')!);
  const rectSchema = createPPTElementMasterSchema(document.querySelector('#card')!);
  const imageSchema = createPPTElementMasterSchema(document.querySelector('#photo')!);
  const pageSchema = createPPTPageMasterSchema(document.querySelector('svg')!);

  expect(textSchema.sections.map(section => section.title)).toEqual(['文本', '几何', '外观', '交互']);
  expect(textSchema.sections[0].fields.map(field => field.key)).toEqual([
    'text',
    'multilineText',
    'fontFamily',
    'fontWeight',
    'fontSize',
    'textFill',
    'textAnchor',
    'lineHeight',
    'letterSpacing',
    'fontStyle',
    'textDecoration',
    'baselineShift',
  ]);
  expect(rectSchema.sections.map(section => section.title)).toEqual(['外观', '几何', '交互']);
  expect(rectSchema.sections[0].fields.map(field => field.key)).toContain('rx');
  expect(rectSchema.sections[1].fields.map(field => field.key)).not.toContain('rx');
  expect(imageSchema.sections.map(section => section.title)).toEqual(['外观', '几何', '交互']);
  expect(pageSchema.sections.map(section => section.title)).toEqual(['页面背景', '页面尺寸']);
});

it('keeps mirror and layer order dropdown selections in sync and restores on keep', async () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect id="back" x="0" y="0" width="40" height="40"/><rect id="front" x="10" y="10" width="40" height="40"/></svg>';
  const svg = document.querySelector('svg')!;
  const back = document.querySelector('#back')!;
  const front = document.querySelector('#front')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  const parseTransform = (el: Element) => () => {
    const match = /^matrix\(([^)]+)\)$/.exec(el.getAttribute('transform') ?? '');

    if (!match) {
      return identity();
    }
    const [a, b, c, d, e, f] = match[1].split(',').map(Number);

    return { a, b, c, d, e, f };
  };

  Object.assign(svg, { getCTM: identity });
  Object.assign(back, { getCTM: parseTransform(back), getBBox: () => ({ x: 0, y: 0, width: 40, height: 40 }) });
  Object.assign(front, { getCTM: identity, getBBox: () => ({ x: 10, y: 10, width: 40, height: 40 }) });

  const onMutation = vi.fn();

  render(<PPTSvgInspector element={back} createElementSchema={createPPTElementMasterSchema} onMutation={onMutation} />);

  const mirrorSelect = screen.getByRole('combobox', { name: '镜像操作' });

  fireEvent.mouseDown(mirrorSelect);
  fireEvent.click(await screen.findByTitle('水平翻转'));
  expect(back.getAttribute('transform')).toContain('matrix(-1,0,0,1');
  expect(document.querySelector('[data-ppt-field-key="groupMirror"] .ant-select-selection-item')?.textContent).toBe(
    '水平翻转',
  );

  fireEvent.mouseDown(mirrorSelect);
  await waitFor(() => {
    const option = document.querySelector<HTMLElement>(
      '[data-ppt-field-key="groupMirror"] .ant-select-item-option[title="保持当前"], .ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="保持当前"]',
    );

    expect(option).not.toBeNull();
    fireEvent.click(option!);
  });
  expect(back.hasAttribute('transform')).toBe(false);
  expect(document.querySelector('[data-ppt-field-key="groupMirror"] .ant-select-selection-item')?.textContent).toBe(
    '保持当前',
  );

  const layerSelect = screen.getByRole('combobox', { name: '层级操作' });

  fireEvent.mouseDown(layerSelect);
  await waitFor(() => {
    const option = document.querySelector<HTMLElement>(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="移到顶层"]',
    );

    expect(option).not.toBeNull();
    fireEvent.click(option!);
  });
  expect(svg.lastElementChild).toBe(back);
  expect(document.querySelector('[data-ppt-field-key="groupLayerOrder"] .ant-select-selection-item')?.textContent).toBe(
    '移到顶层',
  );
});

it('surfaces rx validation errors through PPTQuickEditShell and allows rx on identity-matrix rects', () => {
  document.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg"><rect id="rotated" x="0" y="0" width="80" height="40" transform="matrix(2,0,0,2,0,0)"/><rect id="identity" x="0" y="0" width="80" height="40" transform="matrix(1,0,0,1,10,20)"/></svg>';
  const svg = document.querySelector('svg')!;
  const rotated = document.querySelector('#rotated')!;
  const identityRect = document.querySelector('#identity')!;
  const identity = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

  Object.assign(svg, { getCTM: identity });
  Object.assign(rotated, { getCTM: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }), getBBox: () => ({ x: 0, y: 0, width: 80, height: 40 }) });
  Object.assign(identityRect, { getCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 10, f: 20 }), getBBox: () => ({ x: 0, y: 0, width: 80, height: 40 }) });

  const { unmount } = render(
    <PPTSvgInspector
      element={rotated}
      createElementSchema={createPPTElementMasterSchema}
      QuickEditPanel={PPTQuickEditShell}
    />,
  );
  const rotatedRadius = screen.getByLabelText('圆角');

  fireEvent.change(rotatedRadius, { target: { value: '8' } });
  fireEvent.keyDown(rotatedRadius, { key: 'Enter' });
  expect(screen.getByRole('alert').textContent).toContain('已有矩阵变换的矩形暂不支持编辑圆角');
  unmount();

  render(
    <PPTSvgInspector
      element={identityRect}
      createElementSchema={createPPTElementMasterSchema}
      QuickEditPanel={PPTQuickEditShell}
    />,
  );
  const identityRadius = screen.getByLabelText('圆角');

  fireEvent.change(identityRadius, { target: { value: '8' } });
  fireEvent.keyDown(identityRadius, { key: 'Enter' });
  expect(identityRect.getAttribute('rx')).toBe('8');
  expect(identityRect.getAttribute('ry')).toBe('8');
});

it('renders SVG line previews for stroke dasharray options and applies selection', async () => {
  const iframe = document.createElement('iframe');

  document.body.appendChild(iframe);
  iframe.contentDocument!.body.innerHTML =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect id="bordered" x="10" y="10" width="80" height="40" fill="#ffffff" stroke="#111111" stroke-width="2"/></svg>';
  const rect = iframe.contentDocument!.querySelector('#bordered')!;

  render(
    <PPTSvgInspector
      element={rect}
      createElementSchema={createPPTElementMasterSchema}
      QuickEditPanel={PPTQuickEditShell}
    />,
  );
  const select = screen.getByRole('combobox', { name: '线型' });

  fireEvent.mouseDown(select);
  const dashedOption = await waitFor(() => {
    const option = document.querySelector<HTMLElement>(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="虚线"]',
    );

    expect(option).not.toBeNull();
    expect(option?.querySelector('svg line')?.getAttribute('stroke-dasharray')).toBe('7 3.5');

    return option!;
  });

  fireEvent.click(dashedOption);
  await waitFor(() => expect(rect.getAttribute('stroke-dasharray')).toBe('8 4'));
});
