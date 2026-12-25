// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtisItemType } from '@galacean/artis';
import type { FrameItemSchema, RichTextItemSchema } from '@galacean/artis';
import { expect, it, vi } from 'vitest';
import { translate as t } from '../../shared/i18n/react';
import { CanvasFrameToolbar } from './canvas-frame-toolbar';
import { CanvasImageCropToolbar } from './canvas-image-crop-toolbar';
import { CanvasImageExpandToolbar } from './canvas-image-expand-toolbar';
import { CanvasTextSizeSelect } from './canvas-text-size-select';
import { CanvasRichTextSettings } from './canvas-rich-text-settings';
import { ExportSizeFields } from './canvas-export-fields';
import { useExportSize } from './use-export-size';

function pointer (target: EventTarget, type: string, x: number, extra: MouseEventInit = {}): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, ...extra });

  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
  act(() => { target.dispatchEvent(event); });
}

function drag (input: HTMLInputElement, delta: number, extra: MouseEventInit = {}): void {
  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 100 + delta, extra);
  pointer(window, 'pointerup', 100 + delta, extra);
}

it('commits dragged font size once without opening its preset menu', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onChange = vi.fn();

  act(() => root.render(<CanvasTextSizeSelect value={24} onChange={onChange} />));
  const input = host.querySelector<HTMLInputElement>('.canvas-text-size-input')!;

  drag(input, 20);
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith(34);
  act(() => input.parentElement!.click());
  expect(host.querySelector('.canvas-text-size-menu')).toBeNull();
  act(() => root.unmount());
  host.remove();
});

it('fine-drags integer font size without losing the change to rounding', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onChange = vi.fn();

  act(() => root.render(<CanvasTextSizeSelect value={24} onChange={onChange} />));
  drag(host.querySelector<HTMLInputElement>('.canvas-text-size-input')!, 20, { altKey: true });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenCalledWith(25);
  act(() => root.unmount());
  host.remove();
});

it('uses fine pixel steps for letter spacing and underline measurements', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const property = { letterSpacing: 0, underline: true, underlineStyle: { thickness: { value: 1, unit: 'px' }, offset: { value: 2, unit: 'px' } } } as RichTextItemSchema['property'];

  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const field = (label: string): HTMLInputElement => Array.from(host.querySelectorAll('label')).find(element => element.textContent === label)!.querySelector('input')!;

  drag(field(t('canvas:canvasRichText.letterSpacing')), 20);
  expect(onUpdate).toHaveBeenCalledWith('letterSpacing', 1);
  drag(field(t('canvas:canvasRichText.thickness')), 20, { altKey: true });
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { thickness: { value: 1.1, unit: 'px' } });
  drag(field(t('canvas:canvasRichText.offset')), -20);
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { offset: { value: 1, unit: 'px' } });
  act(() => root.unmount());
  host.remove();
});

it('commits dragged line height and percentage underline thickness', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const property = { lineHeight: 24, underline: true, underlineStyle: { thickness: { value: 10, unit: 'percent' } } } as RichTextItemSchema['property'];

  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const field = (label: string): HTMLInputElement => Array.from(host.querySelectorAll('label')).find(element => element.textContent === label)!.querySelector('input')!;

  drag(field(t('canvas:canvasRichText.lineHeight')), 20);
  expect(onUpdate).toHaveBeenCalledWith('lineHeight', 34);
  drag(field(t('canvas:canvasRichText.thickness')), 20);
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { thickness: { value: 20, unit: 'percent' } });
  expect(onUpdate).toHaveBeenCalledTimes(2);
  act(() => root.unmount());
  host.remove();
});

it('distinguishes automatic underline measurements from zero and supports dragging from auto', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const property = { underline: true } as RichTextItemSchema['property'];

  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const field = (label: string): HTMLInputElement => Array.from(host.querySelectorAll('label')).find(element => element.textContent === label)!.querySelector('input')!;
  const thickness = field(t('canvas:canvasRichText.thickness'));
  const offset = field(t('canvas:canvasRichText.offset'));

  expect(thickness.value).toBe('Auto');
  expect(offset.value).toBe('Auto');
  drag(offset, 20);
  expect(offset.value).toBe('18%');
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { offset: { value: 18, unit: 'percent' } });
  act(() => offset.blur());
  expect(onUpdate).toHaveBeenCalledTimes(1);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(thickness, '0');
    thickness.dispatchEvent(new Event('input', { bubbles: true }));
    thickness.focus();
    thickness.blur();
  });
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { thickness: { value: 0, unit: 'px' } });
  act(() => root.render(<CanvasRichTextSettings property={{ underline: true, underlineStyle: { thickness: { value: 0, unit: 'px' }, offset: { value: 3, unit: 'px' } } } as RichTextItemSchema['property']} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => root.render(<CanvasRichTextSettings property={{ underline: true, underlineStyle: { thickness: { value: -1, unit: 'px' }, offset: { value: 3, unit: 'px' } } } as RichTextItemSchema['property']} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  expect(thickness.value).toBe('Auto');
  expect(offset.value).toBe('3');
  act(() => {
    offset.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(offset, '');
    offset.dispatchEvent(new Event('input', { bubbles: true }));
    offset.blur();
  });
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { offset: undefined });
  act(() => root.unmount());
  host.remove();
});

it('uses a numeric line height and rejects auto while preserving Escape cancellation', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const render = (lineHeight?: number): void => root.render(<CanvasRichTextSettings property={{ lineHeight } as RichTextItemSchema['property']} runs={[]} hasSelection={false} onUpdate={onUpdate} />);

  act(() => render());
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const input = Array.from(host.querySelectorAll('label')).find(element => element.textContent === t('canvas:canvasRichText.lineHeight'))!.querySelector('input')!;

  expect(input.value).toBe('0.571');
  drag(input, 20);
  expect(input.value).toBe('10.571');
  expect(onUpdate).toHaveBeenCalledWith('lineHeight', 10.571);
  act(() => render(32));
  onUpdate.mockClear();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'auto');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    input.blur();
  });
  expect(input.value).toBe('32');
  expect(onUpdate).not.toHaveBeenCalled();
  act(() => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '99');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  expect(input.value).toBe('32');
  expect(onUpdate).not.toHaveBeenCalled();
  expect(host.querySelector('.canvas-rich-text-settings')).not.toBeNull();
  act(() => root.unmount());
  host.remove();
});

it('commits frame dimensions once and does not recommit on blur', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const schema = { type: ArtisItemType.FRAME, property: { width: 100, height: 100 } } as FrameItemSchema;

  act(() => root.render(<CanvasFrameToolbar schema={schema} onSetLayoutMode={() => {}} onUpdateProperty={onUpdate} />));
  const input = host.querySelector<HTMLInputElement>('.canvas-frame-size-input')!;

  act(() => input.focus());
  drag(input, 20);
  expect(onUpdate).toHaveBeenCalledOnce();
  expect(onUpdate).toHaveBeenCalledWith('width', 120);
  act(() => input.blur());
  expect(onUpdate).toHaveBeenCalledOnce();
  act(() => root.unmount());
  host.remove();
});

it('preserves locked aspect ratios for crop and expansion', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onConfigure = vi.fn();
  const image = { width: 100, height: 100 };

  act(() => root.render(<CanvasImageCropToolbar box={{ x: 0, y: 0, width: 0.5, height: 0.5 }} image={image} onConfigure={onConfigure} onCancel={() => {}} onApply={() => {}} />));
  act(() => host.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click());
  onConfigure.mockClear();
  drag(host.querySelector<HTMLInputElement>('.canvas-image-size-input input')!, 20);
  expect(onConfigure).toHaveBeenCalledOnce();
  expect(onConfigure).toHaveBeenCalledWith(expect.objectContaining({ width: 0.7, height: 0.7 }), true);
  act(() => root.render(<CanvasImageExpandToolbar box={{ x: 0, y: 0, width: 1, height: 1 }} image={image} models={[]} modelsReady status='idle' retryAvailable={false} onConfigure={onConfigure} onCancel={() => {}} onRetryImport={() => {}} onApply={() => {}} />));
  act(() => host.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click());
  onConfigure.mockClear();
  drag(host.querySelector<HTMLInputElement>('.canvas-image-size-input input')!, 20);
  expect(onConfigure).toHaveBeenCalledOnce();
  expect(onConfigure).toHaveBeenCalledWith(expect.objectContaining({ width: 1.2, height: 1.2 }), true);
  act(() => root.unmount());
  host.remove();
});

it('preserves export dimension aspect ratio after dragging', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);

  function ExportFields (): React.JSX.Element {
    const size = useExportSize({ width: 640, height: 480 });

    return <ExportSizeFields size={size} label='Size' ariaPrefix='Image' disabled={false} />;
  }

  act(() => root.render(<ExportFields />));
  const inputs = host.querySelectorAll<HTMLInputElement>('input[type=number]');

  drag(inputs[0], 40);
  expect(inputs[0].value).toBe('680');
  expect(inputs[1].value).toBe('510');
  act(() => root.unmount());
  host.remove();
});
