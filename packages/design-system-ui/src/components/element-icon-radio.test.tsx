// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementEditorFieldControl } from './element-editor-field';
import { HtmlElementQuickEditPanel } from './html-element-quick-edit';
import type { HtmlCompositeStyleValues, HtmlQuickEditValues } from './html-element-quick-edit-types';

describe('enumerated style choices', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('selects a labelled layout icon and respects the surrounding disabled state', () => {
    const onChange = vi.fn();
    const end = vi.fn();
    const render = (disabled: boolean) => act(() => root.render(
      <ConfigProvider componentDisabled={disabled}>
        <ElementEditorFieldControl field={{ control: 'select', key: 'display', property: 'display', label: '显示', options: [{ label: '块级', value: 'block' }, { label: '弹性布局', value: 'flex' }, { label: '网格布局', value: 'grid' }] }} value="flex" onChange={onChange} onInteractionEnd={end} />
      </ConfigProvider>,
    ));

    render(false);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="弹性布局"]')?.checked).toBe(true);
    expect(container.querySelector('label[title="让内部元素按行和列排列。"]')).not.toBeNull();
    expect(container.querySelectorAll('svg')).toHaveLength(3);
    act(() => container.querySelector<HTMLInputElement>('input[aria-label="网格布局"]')!.click());
    expect(onChange).toHaveBeenCalledWith('grid');
    expect(end).toHaveBeenCalledTimes(1);
    render(true);
    const block = container.querySelector<HTMLInputElement>('input[aria-label="块级"]')!;

    expect(block.disabled).toBe(true);
    act(() => block.click());
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps line style, width and color separate and preserves a relative width when the style changes', () => {
    const onChange = vi.fn();
    const values = { display: 'block', borderStyle: 'solid', borderWidth: '0.125rem', borderColor: '#112233' } as HtmlQuickEditValues;

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'border-test', textSections: [], commonSections: [{ title: '容器', fields: [], composites: ['border'] }], extraSections: [] }}
      kind="generic" values={values} imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false}
      onCompositeStyleChange={onChange} onCompositeStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      onStyleChange={vi.fn()} onStyleReset={vi.fn()} onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    expect(container.querySelector<HTMLInputElement>('input[aria-label="实线"]')?.checked).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="描边宽度"]')?.value).toBe('0.125');
    act(() => container.querySelector<HTMLInputElement>('input[aria-label="虚线"]')!.click());
    expect(onChange).toHaveBeenLastCalledWith('border', { style: 'dashed', width: '0.125rem', color: '#112233' } satisfies HtmlCompositeStyleValues);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="描边宽度"]')?.value).toBe('0.125');
    act(() => container.querySelector<HTMLInputElement>('input[aria-label="无"]')!.click());
    expect(onChange).toHaveBeenLastCalledWith('border', { style: 'none', width: '0px', color: '#112233' });
  });

  it('uses host icons for both schema options and composite line options', () => {
    const renderIcon = vi.fn((property: string, value: string) => <i data-host-option-icon={`${property}:${value}`} />);

    act(() => root.render(<HtmlElementQuickEditPanel
      renderStyleOptionIcon={renderIcon}
      schema={{ id: 'host-icons', textSections: [], commonSections: [{ title: '容器', fields: [{ control: 'select', key: 'display', property: 'display', label: '显示', options: [{ label: '块级', value: 'block' }, { label: '弹性布局', value: 'flex' }] }], composites: ['border'] }], extraSections: [] }}
      kind="generic" values={{ display: 'flex', borderStyle: 'solid', borderWidth: '1px', borderColor: '#112233' } as HtmlQuickEditValues}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false}
      onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      onStyleChange={vi.fn()} onStyleReset={vi.fn()} onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    expect(container.querySelector('[data-host-option-icon="display:flex"]')).not.toBeNull();
    expect(container.querySelector('[data-host-option-icon="border-style:dashed"]')).not.toBeNull();
    expect(container.querySelectorAll('.artis-html-option-content > svg')).toHaveLength(0);
    expect(container.querySelector('input[aria-label="实线"]')).not.toBeNull();
  });
});
