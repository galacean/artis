// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ScrubInput } from './scrub-input';
import { CommitNumberInput } from './commit-number-input';

function pointer (target: EventTarget, type: string, x: number, extra: MouseEventInit = {}): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, ...extra });

  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } });
  act(() => { target.dispatchEvent(event); });
}

it('previews horizontal dragging and commits once with units and bounds', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onScrub = vi.fn();

  act(() => root.render(<ScrubInput value='5%' onChange={() => {}} onScrub={onScrub} scrubStep={0.5} scrubMin={0} scrubMax={8} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 108);
  expect(input.value).toBe('7%');
  expect(onScrub).not.toHaveBeenCalled();
  pointer(window, 'pointermove', 120);
  expect(input.value).toBe('8%');
  pointer(window, 'pointerup', 120);
  expect(onScrub).toHaveBeenCalledOnce();
  expect(onScrub).toHaveBeenCalledWith('8%');
  act(() => root.unmount());
  host.remove();
});

it('preserves clicks, ignores invalid values, and cancels without committing', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onScrub = vi.fn();
  const onClick = vi.fn();

  act(() => root.render(<ScrubInput value='10px' onChange={() => {}} onScrub={onScrub} onClick={onClick} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 10);
  pointer(window, 'pointerup', 10);
  act(() => input.click());
  expect(onClick).toHaveBeenCalledOnce();
  pointer(input, 'pointerdown', 10);
  pointer(window, 'pointermove', 20);
  expect(input.value).toBe('15px');
  pointer(window, 'pointercancel', 20);
  expect(input.value).toBe('10px');
  expect(onScrub).not.toHaveBeenCalled();
  pointer(input, 'pointerdown', 10);
  pointer(window, 'pointermove', 20);
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  pointer(window, 'pointermove', 30);
  expect(input.value).toBe('10px');
  pointer(window, 'pointerup', 20);
  act(() => input.click());
  expect(onClick).toHaveBeenCalledOnce();
  expect(input.value).toBe('10px');
  expect(onScrub).not.toHaveBeenCalled();
  act(() => root.render(<ScrubInput value='' onChange={() => {}} onScrub={onScrub} />));
  pointer(input, 'pointerdown', 10);
  pointer(window, 'pointermove', 20);
  pointer(window, 'pointerup', 20);
  expect(onScrub).not.toHaveBeenCalled();
  act(() => root.unmount());
  host.remove();
});

it('supports fine and accelerated steps without dragging disabled fields', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onScrub = vi.fn();

  act(() => root.render(<ScrubInput value='0.5' onChange={() => {}} onScrub={onScrub} scrubStep={0.01} scrubMin={0} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 120, { altKey: true });
  expect(input.value).toBe('0.51');
  pointer(window, 'pointerup', 120);
  expect(onScrub).toHaveBeenLastCalledWith('0.51');
  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 120, { shiftKey: true });
  expect(input.value).toBe('1.5');
  pointer(window, 'pointerup', 120);
  expect(onScrub).toHaveBeenLastCalledWith('1.5');
  onScrub.mockClear();
  act(() => root.render(<fieldset disabled><ScrubInput value='10' onChange={() => {}} onScrub={onScrub} /></fieldset>));
  const disabled = host.querySelector('input')!;

  pointer(disabled, 'pointerdown', 100);
  pointer(window, 'pointermove', 120);
  pointer(window, 'pointerup', 120);
  expect(onScrub).not.toHaveBeenCalled();
  act(() => root.unmount());
  host.remove();
});

it('uses configurable rates and units without jumps when modifiers change', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onScrub = vi.fn();

  act(() => root.render(<ScrubInput value='5%' onChange={() => {}} onScrub={onScrub} scrubStep={0.1} scrubPercentStep={1} scrubPixelsPerStep={4} scrubMax={10} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 108);
  expect(input.value).toBe('7%');
  pointer(window, 'pointermove', 112, { altKey: true });
  expect(input.value).toBe('7.1%');
  pointer(window, 'pointermove', 116);
  expect(input.value).toBe('8.1%');
  pointer(window, 'pointermove', 136, { shiftKey: true });
  expect(input.value).toBe('10%');
  pointer(window, 'pointermove', 132);
  expect(input.value).toBe('9%');
  pointer(window, 'pointerup', 132);
  expect(onScrub).toHaveBeenCalledWith('9%');
  act(() => root.unmount());
  host.remove();
});

it('uses slower whole-number fine scrubbing for integer inputs', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onScrub = vi.fn();

  act(() => root.render(<ScrubInput type='number' value={24} onChange={() => {}} onScrub={onScrub} scrubFineStep={1} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 120, { altKey: true });
  expect(input.value).toBe('25');
  pointer(window, 'pointerup', 120);
  expect(onScrub).toHaveBeenCalledWith('25');
  act(() => root.unmount());
  host.remove();
});

it('honors string min, max and step attributes in committed number inputs', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onCommit = vi.fn();

  act(() => root.render(<CommitNumberInput value='1' min='0' max='2' step='0.5' onChange={() => {}} onCommit={onCommit} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 108);
  expect(input.value).toBe('2');
  pointer(window, 'pointerup', 108);
  expect(onCommit).toHaveBeenCalledWith('2');
  act(() => root.unmount());
  host.remove();
});

it('cleans up post-drag click suppression listeners on unmount', () => {
  const host = document.createElement('div');
  const outsideButton = document.createElement('button');

  document.body.append(host, outsideButton);
  const root = createRoot(host);
  const onScrub = vi.fn();
  const onOutsideClick = vi.fn();

  outsideButton.addEventListener('click', onOutsideClick);
  act(() => root.render(<ScrubInput value='10' onChange={() => {}} onScrub={onScrub} />));
  const input = host.querySelector('input')!;

  pointer(input, 'pointerdown', 100);
  pointer(window, 'pointermove', 110);
  pointer(window, 'pointerup', 110);
  expect(onScrub).toHaveBeenCalledWith('15');
  act(() => root.unmount());
  act(() => outsideButton.click());
  expect(onOutsideClick).toHaveBeenCalledOnce();
  host.remove();
  outsideButton.remove();
});
