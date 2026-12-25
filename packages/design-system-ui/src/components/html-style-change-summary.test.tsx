// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diffTailwindV3ClassName } from '@galacean/design-system/html-style-authoring';
import { HtmlStyleChangeSummary } from './html-style-change-summary';
import { summarizeStyleChanges } from './html-style-change-summary-utils';
import { DEFAULT_HTML_QUICK_EDIT_SCHEMA } from './html-dom-editor-schema';

const fields = [
  ...DEFAULT_HTML_QUICK_EDIT_SCHEMA.commonSections.flatMap(section => section.fields),
  ...DEFAULT_HTML_QUICK_EDIT_SCHEMA.extraSections.flatMap(section => section.fields),
];

describe('style modification summary', () => {
  it('reuses the summary rows for explicit inline and text changes without a Tailwind diff', () => {
    const html = renderToStaticMarkup(<HtmlStyleChangeSummary fields={[...fields,{key:'text',property:'text',label:'文字内容',control:'text'}]} changes={[{property:'height',before:'100px',after:'120px'},{property:'text',before:'旧文案',after:'新文案'}]} />);

    expect(html).toContain('100 px');
    expect(html).toContain('120 px');
    expect(html).toContain('旧文案');
    expect(html).toContain('新文案');
  });
  it('shows the original and final height with units and omits implementation details', () => {
    const html = renderToStaticMarkup(<HtmlStyleChangeSummary fields={fields} diff={diffTailwindV3ClassName('h-[445px]', 'h-[40px]')} />);

    expect(html).toContain('本次修改');
    expect(html).toContain('高度');
    expect(html).toContain('445 px');
    expect(html).toContain('40 px');
    expect(html).not.toContain('Base');
    expect(html).not.toContain('Tailwind');
    expect(html).not.toContain('h-[');
  });

  it('compares complete class sets so shorthand rewrites do not report unchanged sides', () => {
    const changes = summarizeStyleChanges(diffTailwindV3ClassName('p-4 h-8', 'py-4 pl-4 pr-6 h-8'));

    expect(changes).toEqual([expect.objectContaining({ property: 'padding-right', before: '1rem', after: '1.5rem' })]);
    expect(summarizeStyleChanges(diffTailwindV3ClassName('rounded-lg', 'rounded-tl-lg rounded-tr-lg rounded-br-lg rounded-bl-lg'))).toEqual([]);
  });

  it('combines a uniform four-side edit and resolves project-specific specification values', () => {
    const config = { theme: { spacing: { compact: '12px', relaxed: '24px' } } };

    expect(summarizeStyleChanges(diffTailwindV3ClassName('p-compact', 'p-relaxed'), config)).toEqual([
      expect.objectContaining({ property: 'padding', before: '12px', after: '24px' }),
    ]);
  });

  it('keeps viewport and interaction state scopes separate and avoids inventing values for removals', () => {
    const changes = summarizeStyleChanges(diffTailwindV3ClassName('h-4 md:hover:h-8', 'h-6'));

    expect(changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ property: 'height', scope: '', before: '1rem', after: '1.5rem' }),
      expect.objectContaining({ property: 'height', scope: '中屏及以上 · 鼠标悬停时', before: '2rem', after: undefined }),
    ]));
    expect(summarizeStyleChanges(diffTailwindV3ClassName('dark:h-4', 'dark:h-8'))).toEqual([]);
  });

  it('uses field option names, percentages and swatches rather than raw style syntax', () => {
    const html = renderToStaticMarkup(<HtmlStyleChangeSummary fields={fields}
      diff={diffTailwindV3ClassName('block opacity-100 bg-brand', 'flex opacity-50 bg-accent')}
      tailwindConfig={{ theme: { colors: { brand: '#E4002B', accent: '#3366FF' } } }}
    />);

    expect(html).toContain('块级');
    expect(html).toContain('弹性布局');
    expect(html).toContain('50%');
    expect(html).toContain('#E4002B');
    expect(html).toContain('#3366FF');
    expect(html).toContain('background-color:#3366FF');
  });

  it('describes unavailable original declarations without claiming that no previous style was set', () => {
    const html = renderToStaticMarkup(<HtmlStyleChangeSummary fields={fields} diff={diffTailwindV3ClassName('bg-from-plugin', 'bg-[#3366FF]')} />);

    expect(html).toContain('原样式');
    expect(html).toContain('#3366FF');
    expect(html).not.toContain('未设置');
  });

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

  it('limits the initial view and expands and collapses the remaining modifications', () => {
    act(() => root.render(<HtmlStyleChangeSummary fields={fields} diff={diffTailwindV3ClassName('w-4 h-4 opacity-100 block', 'w-8 h-8 opacity-50 flex')} />));
    expect(container.querySelectorAll('.artis-change-row')).toHaveLength(3);
    expect(container.textContent).toContain('展开其余 1 项修改');
    act(() => container.querySelector<HTMLButtonElement>('button')!.click());
    expect(container.querySelectorAll('.artis-change-row')).toHaveLength(4);
    expect(container.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    act(() => container.querySelector<HTMLButtonElement>('button')!.click());
    expect(container.querySelectorAll('.artis-change-row')).toHaveLength(3);
  });

  it('removes the summary when undo restores the original values', () => {
    act(() => root.render(<HtmlStyleChangeSummary fields={fields} diff={diffTailwindV3ClassName('h-4', 'h-8')} />));
    expect(container.textContent).toContain('本次修改');
    act(() => root.render(<HtmlStyleChangeSummary fields={fields} diff={diffTailwindV3ClassName('h-4', 'h-4')} />));
    expect(container.innerHTML).toBe('');
  });
});
