// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import {
  createHtmlStyleReadScope,
  diffTailwindV3ClassName,
  expandHtmlBorderRadius,
  getTailwindV3TokenCandidates,
  inspectHtmlAuthoredStyle,
  normalizeHtmlComputedStyleValue,
  parseTailwindV3ClassToken,
  parseTailwindV3Utility,
  restoreHtmlStyleMutation,
  rewriteTailwindV3ClassName,
  setHtmlAuthoredStyle,
} from './html-style-authoring';

describe('scoped HTML style reads', () => {
  it.each(['Arial, sans-serif', 'Microsoft YaHei, system-ui, sans-serif', 'system-ui, sans-serif'])(
    'font changes compile into an effective font-family declaration: %s', async family => {
      const element = document.createElement('div');

      element.className = 'font-mono';
      document.body.append(element);
      const options = { dialect: 'tailwind-v3' as const, source: 'tailwind' as const };
      const mutation = setHtmlAuthoredStyle(element, 'font-family', family, options);
      const compiled = await postcss([tailwindcss({
        content: [{ raw: `<div class="${element.className}"></div>`, extension: 'html' }],
        corePlugins: { preflight: false },
      })]).process('@tailwind utilities;', { from: undefined });
      const style = document.createElement('style');

      style.textContent = compiled.css;
      document.head.append(style);
      try {
        expect(compiled.css).toContain(`font-family: ${family}`);
        expect(compiled.css).not.toContain(`font-weight: ${family}`);
        expect(getComputedStyle(element).fontFamily.replaceAll('"', '')).toBe(family);
        expect(inspectHtmlAuthoredStyle(element, 'font-family', options)?.value).toBe(family);
        restoreHtmlStyleMutation(element, mutation, options);
        expect(element.className).toBe('font-mono');
      } finally {
        element.remove();
        style.remove();
      }
    },
  );

  it('replaces previously emitted invalid family hints when changing the font', () => {
    const element = document.createElement('div');

    element.className = 'font-[family:Arial,_sans-serif] font-bold';
    setHtmlAuthoredStyle(element, 'font-family', 'system-ui, sans-serif', { dialect: 'tailwind-v3', source: 'tailwind' });
    expect(element.className).toBe('font-bold font-[family-name:system-ui,_sans-serif]');
  });
  it('indexes nested CSS rules once for a batch and preserves existing lookup order', async () => {
    const style = document.createElement('style');

    style.textContent = '@media all { .custom { width: 24px; height: 32px } } .custom { width: 48px }';
    document.head.append(style);
    const sheet = style.sheet!;
    const rules = vi.spyOn(sheet, 'cssRules', 'get');
    const element = document.createElement('div');

    element.className = 'custom unrelated';
    const options = { dialect: 'tailwind-v3' as const, readScope: createHtmlStyleReadScope() };

    try {
      expect(inspectHtmlAuthoredStyle(element, 'width', options)?.value).toBe('24px');
      expect(inspectHtmlAuthoredStyle(element, 'height', options)?.value).toBe('32px');
      expect(inspectHtmlAuthoredStyle(element, 'padding', options)).toBeUndefined();
      expect(rules).toHaveBeenCalledTimes(1);
      sheet.insertRule('.new-rule { width: 60px }', 0);
      element.className = 'new-rule';
      expect(inspectHtmlAuthoredStyle(element, 'width', { ...options, readScope: createHtmlStyleReadScope() })?.value).toBe('60px');
      await Promise.resolve();
      expect(inspectHtmlAuthoredStyle(element, 'width', options)?.value).toBe('60px');
    } finally {
      rules.mockRestore();
      style.remove();
    }
  });

  it('keeps stylesheet indexes isolated between iframe documents', () => {
    const frames = [document.createElement('iframe'), document.createElement('iframe')];
    const readScope = createHtmlStyleReadScope();

    try {
      frames.forEach(frame => document.body.append(frame));
      frames.forEach((frame, index) => {
        const doc = frame.contentDocument!;
        const style = doc.createElement('style');

        style.textContent = `.custom { width: ${24 + index}px }`;
        doc.head.append(style);
        const element = doc.createElement('div');

        element.className = 'custom';
        expect(inspectHtmlAuthoredStyle(element, 'width', { dialect: 'tailwind-v3', readScope })?.value).toBe(`${24 + index}px`);
      });
    } finally {
      frames.forEach(frame => frame.remove());
    }
  });
});

describe('parseTailwindV3Utility', () => {
  it('preserves every family in design-system font tokens, including optional feature settings', () => {
    const config = { theme: { fontFamily: { body: ['Roboto', 'Noto Sans SC', 'sans-serif'], heading: [['Lobster', 'serif'], { fontFeatureSettings: 'normal' }] } } };

    expect(parseTailwindV3Utility('font-body', config)).toEqual([{ property: 'font-family', value: 'Roboto, Noto Sans SC, sans-serif' }]);
    expect(getTailwindV3TokenCandidates('font-family', config)).toEqual([
      expect.objectContaining({ token: 'body', value: 'Roboto, Noto Sans SC, sans-serif' }),
      expect.objectContaining({ token: 'heading', value: 'Lobster, serif' }),
    ]);
  });
  it.each(['border', 'outline'])('keeps %s line styles separate from widths through a write/read round trip', kind => {
    for (const style of ['none', 'solid', 'dashed', 'dotted', 'double']) {
      const className = rewriteTailwindV3ClassName(`${kind}-2 ${kind}-solid`, `${kind}-style`, style);
      const element = document.createElement('div');

      element.className = className;
      expect(className).toContain(`${kind}-${style}`);
      expect(inspectHtmlAuthoredStyle(element, `${kind}-style`, { dialect: 'tailwind-v3' })?.value).toBe(style);
      expect(inspectHtmlAuthoredStyle(element, `${kind}-width`, { dialect: 'tailwind-v3' })?.value).toBe('2px');
    }
  });
  it('restores mixed radii without reverting unrelated later changes', () => {
    const element = document.createElement('div');

    element.className = 'rounded-tl-md rounded-br-xl hover:rounded-full p-4';
    const options = { dialect: 'tailwind-v3' as const };
    const mutation = setHtmlAuthoredStyle(element, 'border-radius', '12px', options);

    setHtmlAuthoredStyle(element, 'width', '40px', options);
    restoreHtmlStyleMutation(element, mutation, options);
    expect(element.className).toContain('rounded-tl-md');
    expect(element.className).toContain('rounded-br-xl');
    expect(element.className).toContain('hover:rounded-full');
    expect(element.className).toContain('w-[40px]');
    expect(element.className).not.toContain('rounded-[12px]');
  });
  it('preserves mixed configured corner values when replacing one corner', () => {
    const config = {theme:{borderRadius:{card:'4px 8px'}}};
    const next = rewriteTailwindV3ClassName('rounded-card', 'border-top-left-radius', '2px', config);
    const element = document.createElement('div');

    element.className = next;
    expect(inspectHtmlAuthoredStyle(element,'border-top-right-radius',{dialect:'tailwind-v3',tailwindConfig:config})?.value).toBe('8px');
    expect(inspectHtmlAuthoredStyle(element,'border-bottom-right-radius',{dialect:'tailwind-v3',tailwindConfig:config})?.value).toBe('4px');
  });
  it('expands named and elliptical radii for independent corner editing', () => {
    expect(parseTailwindV3Utility('rounded-t-lg')).toEqual([
      {property:'border-top-left-radius',value:'.5rem'},
      {property:'border-top-right-radius',value:'.5rem'},
    ]);
    expect(parseTailwindV3Utility('rounded-br-none')).toEqual([{property:'border-bottom-right-radius',value:'0px'}]);
    expect(expandHtmlBorderRadius('4px 8px / 12px 16px')).toEqual({
      'border-top-left-radius':'4px 12px','border-top-right-radius':'8px 16px',
      'border-bottom-right-radius':'4px 12px','border-bottom-left-radius':'8px 16px',
    });
  });
  it('keeps other corners and responsive classes when one corner changes', () => {
    const element = document.createElement('div');

    element.className = 'rounded-lg md:rounded-2xl p-4';
    const options = {source:'tailwind' as const, dialect:'tailwind-v3' as const};
    const mutation = setHtmlAuthoredStyle(element,'border-top-left-radius','3px',options);

    expect(element.className).toContain('rounded-tl-[3px]');
    expect(element.className).toContain('rounded-tr-lg');
    expect(element.className).toContain('md:rounded-2xl');
    expect(inspectHtmlAuthoredStyle(element,'border-bottom-right-radius',options)?.value).toBe('.5rem');
    setHtmlAuthoredStyle(element,'border-top-right-radius','7px',options);
    restoreHtmlStyleMutation(element,mutation,options);
    expect(inspectHtmlAuthoredStyle(element,'border-top-left-radius',options)?.value).toBe('.5rem');
    expect(inspectHtmlAuthoredStyle(element,'border-top-right-radius',options)?.value).toBe('7px');
    setHtmlAuthoredStyle(element,'border-radius','2px',options);
    expect(inspectHtmlAuthoredStyle(element,'border-top-right-radius',options)?.value).toBe('2px');
    expect(element.className).toContain('md:rounded-2xl');
  });
  it('解析基础 utility 与任意值', () => {
    expect(parseTailwindV3Utility('w-4')).toEqual([{ property: 'width', value: '1rem' }]);
    expect(parseTailwindV3Utility('text-[length:18px]')).toEqual([{ property: 'font-size', value: '18px' }]);
    expect(parseTailwindV3Utility('text-[#3c4043]')).toEqual([{ property: 'color', value: '#3c4043' }]);
    expect(parseTailwindV3Utility('text-[rgb(60_64_67)]')).toEqual([{ property: 'color', value: 'rgb(60 64 67)' }]);
    expect(parseTailwindV3Utility('border-dashed')).toEqual([{ property: 'border-style', value: 'dashed' }]);
    expect(parseTailwindV3Utility('text-[color:#123456]')).toEqual([{ property: 'color', value: '#123456' }]);
    expect(parseTailwindV3Utility('border-[length:3px]')).toEqual([{ property: 'border-width', value: '3px' }]);
    expect(parseTailwindV3Utility('px-6')).toEqual([
      { property: 'padding-left', value: '1.5rem' },
      { property: 'padding-right', value: '1.5rem' },
    ]);
    expect(parseTailwindV3Utility('flex-col')).toEqual([{ property: 'flex-direction', value: 'column' }]);
    expect(parseTailwindV3Utility('justify-between')).toEqual([{ property: 'justify-content', value: 'space-between' }]);
    expect(parseTailwindV3Utility('items-center')).toEqual([{ property: 'align-items', value: 'center' }]);
    expect(parseTailwindV3Utility('gap-4')).toEqual([{ property: 'gap', value: '1rem' }]);
    expect(parseTailwindV3Utility('grid-cols-3')).toEqual([
      { property: 'grid-template-columns', value: 'repeat(3, minmax(0, 1fr))' },
    ]);
    expect(parseTailwindV3Utility('grid-cols-[240px_1fr]')).toEqual([
      { property: 'grid-template-columns', value: '240px 1fr' },
    ]);
    expect(parseTailwindV3Utility('w-screen')).toEqual([
      { property: 'width', value: '100vw' },
    ]);
    expect(parseTailwindV3Utility('h-screen')).toEqual([
      { property: 'height', value: '100vh' },
    ]);
    expect(parseTailwindV3Utility('max-w-full')).toEqual([
      { property: 'max-width', value: '100%' },
    ]);
    expect(parseTailwindV3Utility('min-h-[320px]')).toEqual([
      { property: 'min-height', value: '320px' },
    ]);
    expect(parseTailwindV3Utility('right-4')).toEqual([
      { property: 'right', value: '1rem' },
    ]);
    expect(parseTailwindV3Utility('bottom-screen')).toEqual([
      { property: 'bottom', value: '100vh' },
    ]);
    expect(parseTailwindV3Utility('z-20')).toEqual([
      { property: 'z-index', value: '20' },
    ]);
    expect(parseTailwindV3Utility('flex-wrap')).toEqual([
      { property: 'flex-wrap', value: 'wrap' },
    ]);
    expect(parseTailwindV3Utility('inline-flex')).toEqual([
      { property: 'display', value: 'inline-flex' },
    ]);
    expect(parseTailwindV3Utility('font-semibold')).toEqual([
      { property: 'font-weight', value: '600' },
    ]);
    expect(parseTailwindV3Utility('shadow-sm')).toEqual([
      { property: 'box-shadow', value: '0 1px 2px 0 rgb(0 0 0 / 0.05)' },
    ]);
    expect(parseTailwindV3Utility('aspect-video')).toEqual([{ property: 'aspect-ratio', value: '16 / 9' }]);
    expect(parseTailwindV3Utility('aspect-[4/3]')).toEqual([{ property: 'aspect-ratio', value: '4 / 3' }]);
    expect(parseTailwindV3Utility('object-top')).toEqual([{ property: 'object-position', value: 'top' }]);
  });
  it('解析 HTML 内的配置 token', () => {
    const config = {
      theme: {
        extend: {
          boxShadow: { card: '0 8px 24px rgb(0 0 0 / 0.12)' },
          colors: { primary: '#1677ff' },
          spacing: { card: '22rem' },
        },
      },
    };

    expect(parseTailwindV3Utility('text-primary', config)).toEqual([{ property: 'color', value: '#1677ff' }]);
    expect(parseTailwindV3Utility('w-card', config)).toEqual([{ property: 'width', value: '22rem' }]);
    expect(parseTailwindV3Utility('shadow-card', config)).toEqual([
      { property: 'box-shadow', value: '0 8px 24px rgb(0 0 0 / 0.12)' },
    ]);
  });
  it('不接管 variant', () => {
    expect(parseTailwindV3Utility('md:w-1/2')).toEqual([]);
    expect(parseTailwindV3Utility('hover:text-red-500')).toEqual([]);
  });
});

describe('parseTailwindV3ClassToken', () => {
  it('解析断点、交互状态并保留任意值中的冒号', () => {
    expect(parseTailwindV3ClassToken('md:hover:bg-[url(data:image/svg+xml;utf8,<svg></svg>)]')).toEqual({
      breakpoint: 'md',
      state: 'hover',
      utilityToken: 'bg-[url(data:image/svg+xml;utf8,<svg></svg>)]',
      variants: ['md', 'hover'],
    });
    expect(parseTailwindV3ClassToken('px-4')).toEqual({
      breakpoint: 'base',
      state: 'default',
      utilityToken: 'px-4',
      variants: [],
    });
  });
});

describe('normalizeHtmlComputedStyleValue', () => {
  it('归一化逻辑对齐、图片焦点、固有比例和数值精度', () => {
    expect(normalizeHtmlComputedStyleValue('text-align', 'start')).toBe('left');
    expect(normalizeHtmlComputedStyleValue('text-align', 'start', { direction: 'rtl' })).toBe('right');
    expect(normalizeHtmlComputedStyleValue('object-position', '50% 50%')).toBe('center');
    expect(normalizeHtmlComputedStyleValue('aspect-ratio', 'auto 900 / 600')).toBe('auto');
    expect(normalizeHtmlComputedStyleValue('gap', 'normal')).toBe('normal');
    expect(normalizeHtmlComputedStyleValue('max-width', 'none')).toBe('none');
    expect(normalizeHtmlComputedStyleValue('max-height', 'none')).toBe('none');
    expect(normalizeHtmlComputedStyleValue('right', 'auto')).toBe('auto');
    expect(normalizeHtmlComputedStyleValue('width', '111.375px')).toBe('111.38px');
  });
});

describe('rewriteTailwindV3ClassName', () => {
  it('替换控制同一属性的 Tailwind class', () => {
    expect(rewriteTailwindV3ClassName('w-4 mx-auto text-white', 'width', '24px')).toBe('mx-auto text-white w-[24px]');
  });
  it('清除基础属性 utility 时保留 variant 与无关类', () => {
    expect(rewriteTailwindV3ClassName('w-4 md:w-8 text-white', 'width', '')).toBe('md:w-8 text-white');
  });
  it('只替换当前响应式与交互上下文的 utility', () => {
    expect(rewriteTailwindV3ClassName(
      'w-4 md:w-8 md:hover:w-10',
      'width',
      '48px',
      undefined,
      { breakpoint: 'md', state: 'hover' },
    )).toBe('w-4 md:w-8 md:hover:w-[48px]');
  });
  it('生成语义化的网格列 utility', () => {
    expect(rewriteTailwindV3ClassName(
      'grid grid-cols-2 gap-4',
      'grid-template-columns',
      'repeat(4, minmax(0, 1fr))',
    )).toBe('grid gap-4 grid-cols-4');
  });
  it('生成常用层级 utility', () => {
    expect(rewriteTailwindV3ClassName('absolute z-10', 'z-index', '30')).toBe(
      'absolute z-30',
    );
    expect(rewriteTailwindV3ClassName('absolute z-10', 'z-index', '999')).toBe(
      'absolute z-[999]',
    );
  });
  it('优先生成标准 Tailwind utility', () => {
    expect(rewriteTailwindV3ClassName('font-bold', 'font-weight', '600')).toBe(
      'font-semibold',
    );
    expect(rewriteTailwindV3ClassName('opacity-100', 'opacity', '0.5')).toBe(
      'opacity-50',
    );
    expect(
      rewriteTailwindV3ClassName('overflow-visible', 'overflow', 'hidden'),
    ).toBe('overflow-hidden');
    expect(rewriteTailwindV3ClassName('border-2', 'border-width', '1px')).toBe(
      'border',
    );
    expect(
      rewriteTailwindV3ClassName('outline-2', 'outline-width', '1px'),
    ).toBe('outline-1');
    expect(
      rewriteTailwindV3ClassName(
        'shadow-sm',
        'box-shadow',
        '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
      ),
    ).toBe('shadow-lg');
    expect(
      rewriteTailwindV3ClassName(
        'shadow-sm',
        'box-shadow',
        '0 3px 9px rgb(0 0 0 / 0.2)',
      ),
    ).toBe('shadow-[0_3px_9px_rgb(0_0_0_/_0.2)]');
  });
  it('按盒模型冲突组替换 utility', () => {
    expect(rewriteTailwindV3ClassName('p-4 px-6 pb-2', 'padding-top', '20px')).toBe('px-6 pb-2 pt-[20px]');
    expect(rewriteTailwindV3ClassName('pt-2 px-6', 'padding', '16px')).toBe('p-[16px]');
    expect(rewriteTailwindV3ClassName('p-4', 'padding-top', '20px')).toBe('pr-4 pb-4 pl-4 pt-[20px]');
    expect(rewriteTailwindV3ClassName('mx-auto md:m-8', 'margin-left', '8px')).toBe('md:m-8 mr-auto ml-[8px]');
    expect(rewriteTailwindV3ClassName('md:hover:p-space-sm p-4', 'padding-right', '24px', { theme: { spacing: { 'space-sm': '1rem' } } }, { breakpoint: 'md', state: 'hover' })).toBe('p-4 md:hover:pt-space-sm md:hover:pb-space-sm md:hover:pl-space-sm md:hover:pr-[24px]');
  });
  it('生成可审阅的 class diff', () => {
    expect(diffTailwindV3ClassName('px-4 text-sm', 'px-6 text-sm')).toEqual({
      added: ['px-6'],
      after: 'px-6 text-sm',
      before: 'px-4 text-sm',
      removed: ['px-4'],
    });
  });
  it('生成 class diff 时忽略宿主 runtime token', () => {
    expect(diffTailwindV3ClassName(
      'text-sm artis-html-element-target-selected',
      'text-lg artis-html-tailwind-state-preview',
      {
        ignoredTokens: new Set([
          'artis-html-element-target-selected',
          'artis-html-tailwind-state-preview',
        ]),
      },
    )).toEqual({
      added: ['text-lg'],
      after: 'text-lg',
      before: 'text-sm',
      removed: ['text-sm'],
    });
  });
});

describe('Tailwind authoring bindings', () => {
  it('按上下文读取 binding', () => {
    document.head.innerHTML = '<script src="https://cdn.tailwindcss.com"></script>';
    const element = document.createElement('div');

    element.className = 'w-4 md:w-8 hover:w-10';
    expect(inspectHtmlAuthoredStyle(element, 'width', { context: { breakpoint: 'md' } })?.binding).toMatchObject({
      breakpoint: 'md',
      classToken: 'md:w-8',
      state: 'default',
      utilityToken: 'w-8',
    });
  });

  it('从 Tailwind config 提供语义 token 候选', () => {
    const candidates = getTailwindV3TokenCandidates('color', {
      theme: { extend: { colors: { 'on-surface': '#202124' } } },
    }, { breakpoint: 'md' });

    expect(candidates).toEqual([
      { classToken: 'md:text-on-surface', token: 'on-surface', value: '#202124' },
    ]);
  });

  it('从 Tailwind config 提供尺寸约束 token 候选', () => {
    expect(getTailwindV3TokenCandidates('max-width', {
      theme: { extend: { maxWidth: { content: '72rem' } } },
    })).toEqual([
      { classToken: 'max-w-content', token: 'content', value: '72rem' },
    ]);
  });

  it('从 Tailwind config 提供阴影 token 候选', () => {
    expect(getTailwindV3TokenCandidates('box-shadow', {
      theme: { extend: { boxShadow: { card: '0 8px 24px rgb(0 0 0 / 0.12)' } } },
    })).toEqual([
      {
        classToken: 'shadow-card',
        token: 'card',
        value: '0 8px 24px rgb(0 0 0 / 0.12)',
      },
    ]);
  });

  it('选择语义 token 时写入原始 class token', () => {
    document.head.innerHTML = '<script src="https://cdn.tailwindcss.com"></script>';
    const element = document.createElement('div') as HTMLElement;

    element.className = 'px-4 md:hover:px-6 text-sm';
    setHtmlAuthoredStyle(element, 'padding-left', '2rem', {
      context: { breakpoint: 'md', state: 'hover' },
      source: 'tailwind',
      tailwindClassToken: 'md:hover:pl-space-lg',
    });
    expect(element.className).toBe('px-4 text-sm md:hover:pr-6 md:hover:pl-space-lg');
  });

  it('恢复样式时保留原始语义 class token', () => {
    document.head.innerHTML = '<script src="https://cdn.tailwindcss.com"></script>';
    const element = document.createElement('div') as HTMLElement;

    element.className = 'absolute left-space-sm';
    const options = {
      tailwindConfig: { theme: { extend: { spacing: { 'space-sm': '8px' } } } },
    };
    const mutation = setHtmlAuthoredStyle(element, 'left', '', options);

    restoreHtmlStyleMutation(element, mutation, options);

    expect(element.className).toBe('absolute left-space-sm');
  });
});
