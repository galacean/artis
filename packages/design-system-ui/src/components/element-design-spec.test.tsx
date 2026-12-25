// @vitest-environment jsdom
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementValueSuggestions } from './element-value-suggestions';
import { HtmlElementQuickEditPanel } from './html-element-quick-edit';
import type { HtmlQuickEditValues } from './html-element-quick-edit-types';

vi.mock('antd', async importOriginal => ({
  ...(await importOriginal<typeof import('antd')>()),
  Dropdown: ({ menu, children }: { menu: { items: { key: string; label: ReactNode; disabled?: boolean }[]; onClick: (item: { key: string }) => void }; children: ReactNode }) => <div>
    {children}
    {menu.items.map(item => <button key={item.key} disabled={item.disabled} onClick={() => menu.onClick({ key: item.key })}>{item.label}</button>)}
  </div>,
  Tooltip: ({ children, title }: { children: ReactNode; title?: ReactNode }) => <span title={typeof title === 'string' ? title : undefined}>{children}</span>,
  Popover: ({children,content}: {children: ReactNode;content: ReactNode}) => <span>{children}<span data-settings-content>{content}</span></span>,
}));

describe('design specification interactions', () => {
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

  it('previews a matching specification before applying it, including when there is one choice', () => {
    const option = { token: 'md', classToken: 'pl-md', value: '1rem' };
    const choose = vi.fn();

    act(() => root.render(<ElementValueSuggestions property="padding-left" tokens={[option]} onChoose={choose} />));
    expect(container.querySelector('button[aria-label="选择设计规范"]')?.textContent).toBe('规范');
    expect(container.textContent).toContain('md');
    expect(container.textContent).toContain('1rem');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="选择设计规范"]')!.click());
    expect(choose).not.toHaveBeenCalled();
    act(() => container.querySelector('[aria-label="md · 1rem"]')!.closest('button')!.click());
    expect(choose).toHaveBeenCalledExactlyOnceWith(option);
  });

  it('uses one row-end picker for regular, spacing and border fields and applies to the selected property', () => {
    const choose = vi.fn();
    const spec = (property: string) => ({ token: 'md', classToken: `${property}-md`, value: property.endsWith('color') ? '#112233' : '1rem' });

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'unified-spec-picker', textSections: [], commonSections: [{ title: '容器', fields: [{ control: 'length', key: 'gap', property: 'gap', label: '间距' }], boxModels: ['padding'], composites: ['border'] }], extraSections: [] }}
      kind="generic" values={{ display: 'flex', gap: '1rem', paddingTop: '1rem', paddingRight: '2rem', paddingBottom: '1rem', paddingLeft: '2rem', borderWidth: '1rem', borderStyle: 'solid', borderColor: '#112233' } as HtmlQuickEditValues}
      getStyleInspection={(property, value) => ({ resolved: true, computedValue: value, matchingTokens: value === spec(property).value ? [spec(property)] : [] })}
      onStyleTokenChange={choose} onStyleChange={vi.fn()} onStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    const spacingRow = container.querySelector('[data-style-box-model="padding"]')!;

    act(() => {
      spacingRow.querySelector<HTMLInputElement>('input[aria-label="下"]')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    for (const [selector, property] of [
      ['[data-style-property="gap"]', 'gap'],
      ['[data-style-box-model="padding"]', 'padding-bottom'],
      ['[data-style-composite="border-width"]', 'border-width'],
      ['[data-style-composite="border-color"]', 'border-color'],
    ]) {
      const row = container.querySelector(selector)!;
      const pickers = row.querySelectorAll('button[aria-label="选择设计规范"]');

      expect(pickers).toHaveLength(1);
      expect(pickers[0].textContent).toBe('规范');
      expect(pickers[0].closest('.artis-html-field-actions')).not.toBeNull();
      expect(pickers[0].classList.contains('ant-btn-link')).toBe(false);
      act(() => row.querySelector(`[aria-label="md · ${spec(property).value}"]`)!.closest('button')!.click());
      expect(choose).toHaveBeenLastCalledWith(expect.objectContaining({ property }), spec(property));
    }
    expect(container.querySelector('.artis-token-suggestion')).toBeNull();
  });

  const renderLinkedColor = (resolved: boolean) => {
    const change = vi.fn();
    const choose = vi.fn();
    const current = { token: 'brand', classToken: 'bg-brand', value: 'var(--color-brand)' };
    const next = { token: 'accent', classToken: 'bg-accent', value: '#3366FF' };

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'color-spec', textSections: [], commonSections: [{ title: '容器', fields: [{ control: 'color', key: 'backgroundColor', property: 'background-color', label: '填充' }] }], extraSections: [] }}
      kind="generic" values={{ display: 'block', backgroundColor: current.value } as HtmlQuickEditValues}
      getStyleInspection={() => ({ token: current, resolved, computedValue: resolved ? 'rgb(228, 0, 43)' : undefined, matchingTokens: [current] })}
      getStyleTokenOptions={() => [current, next]} onStyleTokenChange={choose}
      onStyleChange={change} onStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));

    return { change, choose, next };
  };

  it('shows the linked color and only converts the current element when customized explicitly', () => {
    const { change } = renderLinkedColor(true);

    expect(container.querySelector<HTMLInputElement>('input[aria-label="填充色值"]')?.value).toBe('#E4002B');
    expect(container.textContent).toContain('已关联规范 · brand');
    expect(container.textContent).not.toContain('Token');
    expect(container.textContent).not.toContain('计算值');
    expect(change).not.toHaveBeenCalled();
    expect(container.querySelector('button[aria-label="选择设计规范"]')).toBeNull();
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用自定义值')!.click());
    expect(change).not.toHaveBeenCalled();
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '确认使用当前值')!.click());
    expect(change).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ property: 'background-color' }), 'rgb(228, 0, 43)', { detachToken: true });
  });

  it('allows changing to another specification and keeps its identity', () => {
    const { choose, change, next } = renderLinkedColor(true);

    act(() => container.querySelector('[aria-label="accent · #3366FF"]')!.closest('button')!.click());
    expect(choose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ property: 'background-color' }), next);
    expect(change).not.toHaveBeenCalled();
  });
  it('cancels a custom color draft without detaching its specification', () => {
    const { change } = renderLinkedColor(true);

    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用自定义值')!.click());
    const color = container.querySelector<HTMLInputElement>('input[aria-label="填充色值"]')!;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(color, '#FFFFFF');
      color.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '取消')!.click());
    expect(container.textContent).toContain('已关联规范 · brand');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="填充色值"]')?.value).toBe('#E4002B');
    expect(change).not.toHaveBeenCalled();
  });
  it('reads an unlinked variable color from its element and preserves it until an explicit alpha edit', () => {
    const change = vi.fn();

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'variable-color', textSections: [], commonSections: [{ title: '颜色', fields: [{ control: 'color', key: 'backgroundColor', property: 'background-color', label: '填充' }] }], extraSections: [] }}
      kind="generic" values={{ display: 'block', backgroundColor: 'var(--brand)' } as HtmlQuickEditValues}
      getStyleInspection={() => ({ resolved: true, computedValue: 'rgba(99, 51, 255, 0.18)', matchingTokens: [] })}
      onStyleChange={change} onStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    expect(container.querySelector<HTMLInputElement>('input[aria-label="填充色值"]')?.value).toBe('#6333FF');
    const alpha = container.querySelector<HTMLInputElement>('input[aria-label="填充不透明度"]')!;

    expect(alpha.value).toBe('18');
    act(() => {
      alpha.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(change).not.toHaveBeenCalled();
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(alpha, '50');
      alpha.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      alpha.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(change).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ property: 'background-color' }), 'rgba(99, 51, 255, 0.5)', { detachToken: true });
  });

  it('does not convert an unresolved linked color into an invented literal', () => {
    const { change } = renderLinkedColor(false);
    const custom = Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用自定义值')!;

    expect(custom.disabled).toBe(true);
    act(() => custom.click());
    expect(change).not.toHaveBeenCalled();
  });

  it('detaches only the customized border color while preserving the other border properties', () => {
    const batch = vi.fn();
    const composite = vi.fn();
    const token = { token: 'outline', classToken: 'border-outline', value: '#112233' };

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'border-spec', textSections: [], commonSections: [{ title: '容器', fields: [], composites: ['border'] }], extraSections: [] }}
      kind="generic" values={{ display: 'block', borderStyle: 'dashed', borderWidth: '2px', borderColor: '#112233' } as HtmlQuickEditValues}
      getStyleInspection={property => ({ resolved: true, computedValue: property === 'border-color' ? 'rgb(17, 34, 51)' : '2px', matchingTokens: [], ...(property === 'border-color' ? { token } : {}) })}
      onStyleChange={vi.fn()} onStyleReset={vi.fn()} onStyleBatchChange={batch} onStyleBatchReset={vi.fn()} onStyleTokenChange={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={composite} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    act(() => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('[data-style-composite="border-color"] button')).find(button => button.textContent === '使用自定义值')!.click();
    });
    expect(batch).not.toHaveBeenCalled();
    act(() => Array.from(container.querySelectorAll<HTMLButtonElement>('[data-style-composite="border-color"] button')).find(button => button.textContent === '确认使用当前值')!.click());
    expect(batch).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ field: expect.objectContaining({ property: 'border-color' }), value: 'rgb(17, 34, 51)', detachToken: true }),
    ]);
    expect(composite).not.toHaveBeenCalled();
  });
  it('creates advanced controls on first expansion and retains an unconfirmed draft when folded again', () => {
    const change = vi.fn();

    act(() => root.render(<HtmlElementQuickEditPanel
      schema={{ id: 'lazy-advanced', textSections: [], commonSections: [], extraSections: [{ title: '高级设置', defaultCollapsed: true, fields: [{ control: 'length', key: 'width', property: 'width', label: '宽度' }] }] }}
      kind="generic" values={{ display: 'block', width: 'calc(100% - 32px)' } as HtmlQuickEditValues}
      getStyleInspection={() => ({ resolved: true, computedValue: '368px', matchingTokens: [] })}
      onStyleChange={change} onStyleReset={vi.fn()} onStyleBatchChange={vi.fn()} onStyleBatchReset={vi.fn()}
      imageUploading={false} isStyleModified={() => false} isCompositeStyleModified={() => false} onCompositeStyleChange={vi.fn()} onCompositeStyleReset={vi.fn()}
      onAttributeChange={vi.fn()} onImageFileChange={vi.fn()} onInteractionEnd={vi.fn()} onTextChange={vi.fn()}
    />));
    const section = container.querySelector('details')!;
    const toggle = (open: boolean) => act(() => {
      section.open = open;
      section.dispatchEvent(new Event('toggle'));
    });

    expect(container.querySelector('input')).toBeNull();
    toggle(true);
    act(() => Array.from(container.querySelectorAll('button')).find(button => button.textContent === '使用固定值')!.click());
    const input = container.querySelector<HTMLInputElement>('input[aria-label="宽度"]')!;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '320');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    toggle(false);
    toggle(true);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="宽度"]')?.value).toBe('320');
    expect(change).not.toHaveBeenCalled();
  });
});
