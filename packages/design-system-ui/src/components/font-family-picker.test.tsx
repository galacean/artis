// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FontFamilyPicker } from './font-family-picker';
import { HtmlElementQuickEditPanel } from './html-element-quick-edit';
import type { HtmlQuickEditValues } from './html-element-quick-edit-types';

const { loadPreview } = vi.hoisted(() => ({ loadPreview: vi.fn() }));

vi.mock('../hooks/use-font-stylesheets', () => ({ useFontStylesheets: loadPreview }));

describe('shared font picker', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    loadPreview.mockClear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  it('loads candidate previews only when opened; searching and viewing do not apply a font', () => {
    const change = vi.fn();

    act(() => root.render(<FontFamilyPicker value="var(--body-font)" previewValue="Roboto, Noto Sans SC, sans-serif" includeSystem onChange={change} resolveFontStylesheetUrls={plan => plan.families.map(font => `https://example.com/${font.family}.css`)} />));
    expect(container.textContent).toContain('页面字体 · Roboto');
    const currentUrls = loadPreview.mock.lastCall?.[0];

    expect(currentUrls).toEqual(['https://example.com/Noto Sans SC.css', 'https://example.com/Roboto.css']);
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="选择字体"]')!.click());
    expect(loadPreview.mock.lastCall?.[0].length).toBeGreaterThan(0);
    const search = container.querySelector<HTMLInputElement>('input[aria-label="搜索字体"]')!;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'Lobster');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const options = container.querySelectorAll<HTMLButtonElement>('[role="option"]');

    expect(options.length).toBeGreaterThan(0);
    expect(Array.from(options).every(option => option.style.fontFamily.includes('Lobster'))).toBe(true);
    expect(options[0].textContent).toContain('Aa');
    expect(change).not.toHaveBeenCalled();
    act(() => options[0].click());
    expect(change).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Lobster'));
    expect(loadPreview).toHaveBeenLastCalledWith(currentUrls);
  });
  it('respects a disabled inspector', () => {
    act(() => root.render(<ConfigProvider componentDisabled><FontFamilyPicker value="Roboto" onChange={vi.fn()} /></ConfigProvider>));
    expect(container.querySelector('button')?.disabled).toBe(true);
  });
  it('shows the chosen literal font while the computed preview still belongs to the previous font', () => {
    act(() => root.render(<FontFamilyPicker value="Arial, sans-serif" previewValue="Noto Sans SC, sans-serif" includeSystem onChange={vi.fn()} />));
    expect(container.querySelector('button[aria-label="选择字体"]')?.textContent).toContain('Arial');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="选择字体"]')!.click());
    const selected = container.querySelector('[role="option"][aria-selected="true"]');

    expect(selected?.textContent).toContain('Arial');
  });
  it('limits weights to the primary font while preserving an unsupported current weight', () => {
    const change = vi.fn();

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'font-weight', textSections: [], commonSections: [{ title: '文字', fields: [{ control: 'select', key: 'fontWeight', property: 'font-weight', label: '字重' }] }], extraSections: [] }}
      kind="generic" values={{ fontFamily: 'var(--brand-font)', fontWeight: '700', display: 'block' } as HtmlQuickEditValues}
      getStyleInspection={property => ({ resolved: true, computedValue: property === 'font-family' ? 'Lobster, serif' : '700', matchingTokens: [] })}
      onStyleChange={change} onStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    expect(container.querySelector('input[aria-label="常规 400"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="当前 700"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="半粗 600"]')).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });
});
