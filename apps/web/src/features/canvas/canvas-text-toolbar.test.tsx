// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtisItemType, spec } from '@galacean/artis';
import type { RichTextItemSchema, RichTextOptions } from '@galacean/artis';
import { expect, it, vi } from 'vitest';
import { translate as t } from '../../shared/i18n/react';
import { CanvasTextToolbar } from './canvas-text-toolbar';
import { CanvasRichTextSettings } from './canvas-rich-text-settings';
import { CanvasElementToolbar } from './canvas-element-toolbar';

it('uses matching icon groups for weight and alignment', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const schema = { type: ArtisItemType.RICH_TEXT, property: { fontWeight: spec.TextWeight.normal } } as RichTextItemSchema;

  act(() => root.render(<CanvasTextToolbar schema={schema} onSetFontFamily={() => {}} onUpdateProperty={onUpdate} />));
  const weightTrigger = host.querySelector<HTMLButtonElement>('.canvas-text-weight-select button')!;

  act(() => weightTrigger.click());
  const weightGroup = host.querySelector<HTMLElement>('.canvas-text-weight-select .canvas-text-option-group')!;
  const bold = weightGroup.querySelector<HTMLButtonElement>(`[aria-label="${t('canvas:canvasTextToolbar.bold')}"]`)!;

  expect(weightGroup.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toBe(t('canvas:canvasTextToolbar.conventional'));
  expect(bold.dataset.tooltip).toBe(t('canvas:canvasTextToolbar.bold'));
  act(() => bold.click());
  expect(onUpdate).toHaveBeenCalledWith('fontWeight', spec.TextWeight.bold);
  expect(host.querySelector('.canvas-text-weight-select .canvas-sub-tool-panel')).toBeNull();
  expect(document.activeElement).toBe(weightTrigger);
  const alignTrigger = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasSelectionToolbar.alignment')}"]`)!;

  act(() => alignTrigger.click());
  const alignGroup = host.querySelector<HTMLElement>('.canvas-text-option-group')!;
  const right = alignGroup.querySelector<HTMLButtonElement>(`[aria-label="${t('canvas:canvasSelectionToolbar.rightAligned')}"]`)!;

  expect(alignGroup.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toBe(t('canvas:canvasSelectionToolbar.leftAligned'));
  expect(right.dataset.tooltip).toBe(t('canvas:canvasSelectionToolbar.rightAligned'));
  act(() => right.click());
  expect(onUpdate).toHaveBeenCalledWith('textAlign', 2);
  act(() => root.render(<CanvasTextToolbar schema={{ ...schema, property: { ...schema.property, textAlign: spec.TextAlignment.right } }} onSetFontFamily={() => {}} onUpdateProperty={onUpdate} />));
  expect(alignTrigger.querySelector('svg')?.innerHTML).toBe(right.querySelector('svg')?.innerHTML);
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const settingsAlign = host.querySelector<HTMLElement>(`.canvas-rich-text-settings [role="group"][aria-label="${t('canvas:canvasSelectionToolbar.alignment')}"]`)!;
  const settingsRight = settingsAlign.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasSelectionToolbar.rightAligned')}"]`)!;
  const settingsLeft = settingsAlign.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasSelectionToolbar.leftAligned')}"]`)!;

  expect(settingsRight.getAttribute('aria-pressed')).toBe('true');
  act(() => settingsLeft.click());
  expect(onUpdate).toHaveBeenCalledWith('textAlign', spec.TextAlignment.left);
  act(() => root.render(<CanvasTextToolbar schema={{ ...schema, property: { ...schema.property, textAlign: spec.TextAlignment.left } }} onSetFontFamily={() => {}} onUpdateProperty={onUpdate} />));
  expect(settingsLeft.getAttribute('aria-pressed')).toBe('true');
  expect(alignTrigger.querySelector('svg')?.innerHTML).toBe(settingsLeft.querySelector('svg')?.innerHTML);
  act(() => root.unmount());
  host.remove();
});

it('places exactly one separator between text alignment and download', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const schema = { type: ArtisItemType.RICH_TEXT, property: {} } as RichTextItemSchema;
  const props = {
    selectedIds: ['text'], selectedItemSchemas: [schema], selectionViewBox: { min: { x: 0, y: 0 }, max: { x: 100, y: 100 } },
    canvasBounds: new DOMRect(0, 0, 800, 600), onSetFontFamily: vi.fn(), onUpdateTextProperty: vi.fn(),
  } as unknown as React.ComponentProps<typeof CanvasElementToolbar>;

  act(() => root.render(<CanvasElementToolbar {...props} />));
  const download = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasElementToolbar.download')}"]`)!;
  const separator = download.previousElementSibling!;

  expect(separator.classList.contains('canvas-toolbar-separator')).toBe(true);
  expect(separator.previousElementSibling?.classList.contains('canvas-sub-tool')).toBe(true);
  expect(separator.previousElementSibling?.querySelector('button')?.getAttribute('aria-label')).toBe(t('canvas:canvasSelectionToolbar.alignment'));
  act(() => root.unmount());
  host.remove();
});

it('previews current text and underline styles and identifies mixed selection styles', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const property = { fontFamily: 'serif', fontSize: 48, lineHeight: 60, letterSpacing: 2, color: [20, 30, 40, 1], underline: true, underlineStyle: { style: 'wavy', thickness: { value: 4, unit: 'px' } }, textVerticalAlign: spec.TextVerticalAlign.bottom, textAlign: spec.TextAlignment.middle } as RichTextItemSchema['property'];
  const render = (runs: RichTextOptions[]): void => root.render(<CanvasRichTextSettings property={property} runs={runs} hasSelection={runs.length > 0} onUpdate={() => {}} />);

  act(() => render([]));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const preview = host.querySelector<HTMLElement>('.canvas-rich-text-preview')!;
  const italic = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.italic')}"]`)!;

  expect(preview.textContent).toBe(t('canvas:canvasRichText.preview'));
  expect(preview.style.justifyContent).toBe('center');
  act(() => { italic.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
  const sample = preview.querySelector<HTMLElement>('.canvas-rich-text-preview-sample')!;

  expect(preview.style.justifyContent).toBe('flex-end');
  expect(sample.textContent).toBe('Make room for 24 bright ideas and a little magic.');
  expect(sample.style.textAlign).toBe('center');
  expect(sample.style.fontFamily).toBe('serif');
  expect(sample.style.lineHeight).toBe('30px');
  expect(sample.style.letterSpacing).toBe('1px');
  expect(sample.style.textDecorationLine).toBe('underline');
  expect(sample.style.textDecorationStyle).toBe('wavy');
  expect(sample.style.textDecorationThickness).toBe('2px');
  expect(sample.style.textUnderlineOffset).toBe('8%');
  const visible = host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.visible')}"]`)!;

  act(() => { visible.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
  expect(preview.style.justifyContent).toBe('flex-start');
  act(() => { visible.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); });
  expect(preview.textContent).toBe(t('canvas:canvasRichText.preview'));
  act(() => render([{ text: 'A', fontSize: 48, fontStyle: spec.FontStyle.italic, fontWeight: spec.TextWeight.bold }, { text: 'B', fontSize: 48, fontStyle: spec.FontStyle.normal, fontWeight: spec.TextWeight.normal }] as RichTextOptions[]));
  act(() => { italic.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
  expect(preview.querySelector('.canvas-rich-text-preview-mixed')?.textContent).toBe(t('canvas:canvasRichText.mixed'));
  expect(preview.querySelector<HTMLElement>('.canvas-rich-text-preview-sample')!.style.fontWeight).toBe('');
  act(() => root.unmount());
  host.remove();
});

it('previews hovered settings without updating the canvas and restores the current style', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const property = { fontStyle: spec.FontStyle.normal, underline: true, underlineStyle: { style: 'solid' } } as RichTextItemSchema['property'];

  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const button = (label: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`.canvas-rich-text-settings button[aria-label="${label}"]`)!;
  const sample = (): HTMLElement => host.querySelector<HTMLElement>('.canvas-rich-text-preview-sample')!;
  const hover = (target: HTMLElement): void => { act(() => { target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); }); };
  const leave = (target: HTMLElement): void => { act(() => { target.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); }); };
  const italic = button(t('canvas:canvasRichText.italic'));

  hover(italic);
  expect(sample().style.fontStyle).toBe('italic');
  expect(onUpdate).not.toHaveBeenCalled();
  leave(italic);
  expect(host.querySelector('.canvas-rich-text-preview-placeholder')?.textContent).toBe(t('canvas:canvasRichText.preview'));
  const oblique = button(t('canvas:canvasRichText.oblique'));

  hover(oblique);
  expect(sample().style.fontStyle).toBe('oblique');
  leave(oblique);
  expect(host.querySelector('.canvas-rich-text-preview-sample')).toBeNull();
  const right = button(t('canvas:canvasSelectionToolbar.rightAligned'));

  hover(right);
  expect(sample().style.textAlign).toBe('right');
  leave(right);
  expect(host.querySelector('.canvas-rich-text-preview-sample')).toBeNull();
  const bottom = button(t('canvas:canvasRichText.bottom'));

  hover(bottom);
  expect(host.querySelector<HTMLElement>('.canvas-rich-text-preview')!.style.justifyContent).toBe('flex-end');
  leave(bottom);
  const wavy = button(t('canvas:canvasRichText.wavy'));

  hover(wavy);
  expect(sample().style.textDecorationStyle).toBe('wavy');
  leave(wavy);
  expect(host.querySelector('.canvas-rich-text-preview-sample')).toBeNull();
  const ellipsis = button(t('canvas:canvasRichText.ellipsis'));

  hover(ellipsis);
  expect(host.querySelector('.canvas-rich-text-preview-layout.overflow-3')).not.toBeNull();
  expect(sample().textContent).toBe('Make room for 24 bright ideas and a little magic.');
  expect(sample().style.fontSize).toBe('20px');
  leave(ellipsis);
  const autoHeight = button(t('canvas:canvasRichText.autoHeight'));

  hover(autoHeight);
  expect(host.querySelector('.canvas-rich-text-preview-layout.size-1')).not.toBeNull();
  expect(sample().textContent).toBe('Make room for 24 bright ideas and a little magic.');
  leave(autoHeight);
  expect(host.querySelector('.canvas-rich-text-preview-sample')).toBeNull();
  const focusVisible = vi.spyOn(italic, 'matches').mockImplementation(selector => selector === ':focus-visible');

  act(() => italic.focus());
  expect(sample().style.fontStyle).toBe('italic');
  act(() => italic.blur());
  expect(host.querySelector('.canvas-rich-text-preview-sample')).toBeNull();
  focusVisible.mockRestore();
  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection onUpdate={onUpdate} />));
  expect(right.disabled).toBe(true);
  hover(bottom);
  expect(host.querySelector<HTMLElement>('.canvas-rich-text-preview')!.style.justifyContent).toBe('center');
  expect(onUpdate).not.toHaveBeenCalled();
  act(() => root.unmount());
  host.remove();
});

it('updates text settings through labeled icon groups while preserving numeric values', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const property = { underline: true } as RichTextItemSchema['property'];

  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection={false} onUpdate={onUpdate} />));
  act(() => host.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasRichText.settings')}"]`)!.click());
  const group = (key: 'fontStyle' | 'verticalAlign' | 'overflow' | 'sizeMode' | 'lineStyle'): HTMLElement => host.querySelector<HTMLElement>(`[role="group"][aria-label="${t(`canvas:canvasRichText.${key}`)}"]`)!;
  const choose = (key: 'fontStyle' | 'verticalAlign' | 'overflow' | 'sizeMode' | 'lineStyle', label: string): void => {
    act(() => group(key).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click());
  };

  expect(group('fontStyle').querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toBe(t('canvas:canvasTextToolbar.conventional'));
  for (const button of host.querySelectorAll<HTMLButtonElement>('.canvas-rich-text-icon-button')) {
    expect(button.dataset.tooltip).toBe(button.getAttribute('aria-label'));
    expect(button.dataset.tooltipPos).toBe('top');
    expect(button.hasAttribute('title')).toBe(false);
  }
  for (const key of ['overflow', 'sizeMode'] as const) {
    const icons = Array.from(group(key).querySelectorAll('svg'), icon => icon.innerHTML);

    expect(new Set(icons).size).toBe(icons.length);
  }
  choose('fontStyle', t('canvas:canvasRichText.italic'));
  expect(onUpdate).toHaveBeenCalledWith('fontStyle', spec.FontStyle.italic);
  const alignGroup = host.querySelector<HTMLElement>(`.canvas-rich-text-settings [role="group"][aria-label="${t('canvas:canvasSelectionToolbar.alignment')}"]`)!;

  expect(alignGroup.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toBe(t('canvas:canvasSelectionToolbar.leftAligned'));
  act(() => alignGroup.querySelector<HTMLButtonElement>(`button[aria-label="${t('canvas:canvasSelectionToolbar.rightAligned')}"]`)!.click());
  expect(onUpdate).toHaveBeenCalledWith('textAlign', spec.TextAlignment.right);
  choose('verticalAlign', t('canvas:canvasRichText.bottom'));
  expect(onUpdate).toHaveBeenCalledWith('textVerticalAlign', spec.TextVerticalAlign.bottom);
  choose('overflow', t('canvas:canvasRichText.ellipsis'));
  expect(onUpdate).toHaveBeenCalledWith('textOverflow', spec.TextOverflow.ellipsis);
  choose('sizeMode', t('canvas:canvasRichText.fixed'));
  expect(onUpdate).toHaveBeenCalledWith('autoResize', spec.TextSizeMode.fixed);
  choose('lineStyle', t('canvas:canvasRichText.wavy'));
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { style: 'wavy' });
  act(() => root.render(<CanvasRichTextSettings property={property} runs={[]} hasSelection onUpdate={onUpdate} />));
  expect(group('verticalAlign').closest('fieldset')?.disabled).toBe(true);
  expect(group('overflow').closest('fieldset')?.disabled).toBe(true);
  expect(group('sizeMode').closest('fieldset')?.disabled).toBe(true);
  act(() => root.unmount());
  host.remove();
});

it('collapses underline options and changes color inheritance with a checkbox', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const onUpdate = vi.fn();
  const schema = { type: ArtisItemType.RICH_TEXT, property: { underline: true, color: [20, 30, 40, 1] } } as RichTextItemSchema;

  act(() => root.render(<CanvasTextToolbar schema={schema} onSetFontFamily={() => {}} onUpdateProperty={onUpdate} />));
  const settings = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(button => button.getAttribute('aria-label') === t('canvas:canvasRichText.settings'))!;

  act(() => settings.click());
  const disclosure = host.querySelector<HTMLButtonElement>('.canvas-rich-text-underline-disclosure')!;
  const checkbox = Array.from(host.querySelectorAll('label')).find(label => label.textContent === t('canvas:canvasRichText.inheritColor'))!.querySelector<HTMLInputElement>('input')!;

  expect(disclosure.getAttribute('aria-expanded')).toBe('true');
  expect(checkbox.type).toBe('checkbox');
  expect(host.querySelectorAll('.canvas-rich-text-settings input[type=checkbox].ui-checkbox')).toHaveLength(3);
  expect(checkbox.checked).toBe(true);
  act(() => checkbox.click());
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { color: [20, 30, 40, 1] });
  act(() => disclosure.click());
  expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  expect(host.querySelector('.canvas-rich-text-underline-options')).toBeNull();
  const underlineSwitch = host.querySelector<HTMLButtonElement>('.canvas-rich-text-underline-heading [role=switch]')!;

  act(() => underlineSwitch.click());
  expect(onUpdate).toHaveBeenCalledWith('underline', false);
  const renderSchema = (underline: boolean): void => root.render(<CanvasTextToolbar schema={{ ...schema, property: { ...schema.property, underline } }} onSetFontFamily={() => {}} onUpdateProperty={onUpdate} />);

  act(() => renderSchema(false));
  act(() => underlineSwitch.click());
  expect(onUpdate).toHaveBeenCalledWith('underline', true);
  act(() => renderSchema(true));
  expect(disclosure.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector('.canvas-rich-text-underline-options')).not.toBeNull();
  const colorTrigger = host.querySelector<HTMLButtonElement>('.canvas-rich-text-underline-color .ui-toolbar-button')!;

  act(() => colorTrigger.click());
  const palette = document.body.querySelector<HTMLElement>('.canvas-sub-tool-panel-floating')!;

  expect(palette).not.toBeNull();
  expect(host.contains(palette)).toBe(false);
  const red = palette.querySelector<HTMLButtonElement>('[aria-label="#ef4444"]')!;

  act(() => {
    red.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    red.click();
  });
  expect(onUpdate).toHaveBeenCalledWith('underlineStyle', { color: [239, 68, 68, 1] });
  expect(host.querySelector('.canvas-rich-text-settings')).not.toBeNull();
  act(() => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
  expect(document.body.querySelector('.canvas-sub-tool-panel-floating')).toBeNull();
  expect(host.querySelector('.canvas-rich-text-settings')).toBeNull();
  act(() => root.unmount());
  host.remove();
});

it('displays localized mixed labels for mixed font weight and font size runs', () => {
  const host = document.createElement('div');

  document.body.append(host);
  const root = createRoot(host);
  const schema = { type: ArtisItemType.RICH_TEXT, property: { fontSize: 32, fontWeight: spec.TextWeight.normal } } as RichTextItemSchema;
  const runs = [
    { text: 'A', fontSize: 24, fontWeight: spec.TextWeight.normal },
    { text: 'B', fontSize: 48, fontWeight: spec.TextWeight.bold },
  ] as RichTextOptions[];

  act(() => root.render(<CanvasTextToolbar schema={schema} richTextRuns={runs} onSetFontFamily={() => {}} onUpdateProperty={() => {}} />));
  const mixedLabel = t('canvas:canvasRichText.mixed');
  const weightTrigger = host.querySelector<HTMLButtonElement>('.canvas-text-weight-select button')!;
  const sizeInput = host.querySelector<HTMLInputElement>('.canvas-text-size-input')!;

  expect(weightTrigger.textContent).toContain(mixedLabel);
  expect(sizeInput.placeholder).toBe(mixedLabel);
  act(() => root.unmount());
  host.remove();
});
