// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FieldSelect } from '../../components/ui';
import { SubToolMenu } from './canvas-sub-tool-menu';

it('keeps the parent open when selecting from its portaled select and dismisses on outside clicks', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onChange = vi.fn();

  act(() => root.render(
    <SubToolMenu label='Settings' trigger='Settings' openMode='click'>
      <FieldSelect ariaLabel='Style' value='a' options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} onChange={onChange} />
    </SubToolMenu>,
  ));
  act(() => host.querySelector<HTMLButtonElement>('.ui-toolbar-button')!.click());
  act(() => host.querySelector<HTMLButtonElement>('.ui-select')!.click());
  const option = document.querySelectorAll<HTMLButtonElement>('.ui-select-option')[1];

  act(() => {
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    option.click();
  });
  expect(onChange).toHaveBeenCalledWith('b');
  expect(host.querySelector('.canvas-sub-tool-panel')).not.toBeNull();
  act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  expect(host.querySelector('.canvas-sub-tool-panel')).toBeNull();
  act(() => root.unmount());
  host.remove();
});

it.each([
  { anchorTop: 400, expectedTop: '194px' },
  { anchorTop: 60, expectedTop: '96px' },
])('places a fitted menu vertically at anchor top $anchorTop', ({ anchorTop, expectedTop }) => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('canvas-sub-tool') ? new DOMRect(300, anchorTop, 30, 30) : new DOMRect(0, 0, 200, 200);
  });
  const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(200);
  const viewportWidth = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
  const viewportHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600);

  act(() => root.render(<SubToolMenu label='Settings' trigger='Settings' openMode='click' placement='top' fitViewport>Content</SubToolMenu>));
  act(() => host.querySelector<HTMLButtonElement>('.ui-toolbar-button')!.click());
  const panel = host.querySelector<HTMLElement>('.canvas-sub-tool-panel')!;

  expect(panel.style.left).toBe('-85px');
  expect(panel.style.top).toBe(`${Number.parseInt(expectedTop, 10) - anchorTop}px`);
  expect(panel.style.maxHeight).toBe('');
  act(() => root.unmount());
  host.remove();
  rect.mockRestore();
  height.mockRestore();
  viewportWidth.mockRestore();
  viewportHeight.mockRestore();
});

it('keeps a tall fitted menu unsquashed when neither side has enough room', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('canvas-sub-tool') ? new DOMRect(300, 250, 30, 30) : new DOMRect(0, 0, 200, 400);
  });
  const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400);
  const viewportWidth = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
  const viewportHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600);

  act(() => root.render(<SubToolMenu label='Settings' trigger='Settings' openMode='click' placement='top' fitViewport>Content</SubToolMenu>));
  act(() => host.querySelector<HTMLButtonElement>('.ui-toolbar-button')!.click());
  const panel = host.querySelector<HTMLElement>('.canvas-sub-tool-panel')!;

  expect(panel.style.top).toBe('-58px');
  expect(panel.style.maxHeight).toBe('');
  act(() => root.unmount());
  host.remove();
  rect.mockRestore();
  height.mockRestore();
  viewportWidth.mockRestore();
  viewportHeight.mockRestore();
});

it('keeps a floating parent menu open when selecting from a nested portaled select', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onChange = vi.fn();

  act(() => root.render(
    <SubToolMenu label='Floating Settings' trigger='Floating' openMode='click' floating>
      <FieldSelect ariaLabel='Nested Style' value='a' options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} onChange={onChange} />
    </SubToolMenu>,
  ));
  act(() => host.querySelector<HTMLButtonElement>('.ui-toolbar-button')!.click());
  const floatingPanel = document.body.querySelector<HTMLElement>('.canvas-sub-tool-panel-floating')!;

  expect(floatingPanel).not.toBeNull();
  act(() => floatingPanel.querySelector<HTMLButtonElement>('.ui-select')!.click());
  const option = document.querySelectorAll<HTMLButtonElement>('.ui-select-option')[1];

  act(() => {
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    option.click();
  });
  expect(onChange).toHaveBeenCalledWith('b');
  expect(document.body.querySelector('.canvas-sub-tool-panel-floating')).not.toBeNull();
  act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  expect(document.body.querySelector('.canvas-sub-tool-panel-floating')).toBeNull();
  act(() => root.unmount());
  host.remove();
});
