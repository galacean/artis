// @vitest-environment jsdom

import { beforeEach, describe, expect, test } from 'vitest';

import {
  createHtmlElementLocator,
  resolveHtmlElementLocator,
} from '../../../../src/features/html-card/html-element-locator';

describe('HTML element locator', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  test('优先使用全局唯一且可读的语义属性', () => {
    document.body.innerHTML = '<main><h1 aria-label="主标题">标题</h1></main>';
    const element = document.querySelector('h1')!;

    const locator = createHtmlElementLocator(element);

    expect(locator).toEqual({
      selector: 'h1[aria-label="主标题"]',
    });
    expect(resolveHtmlElementLocator(document, locator)).toBe(element);
  });

  test('没有语义属性时生成包含同类型序号的结构路径', () => {
    document.body.innerHTML = `
      <main>
        <section class="relative h-screen"></section>
        <section class="relative h-screen">
          <h1 class="font-display-lg md:text-display-lg">标题</h1>
        </section>
      </main>
    `;
    const element = document.querySelectorAll('h1')[0];

    const locator = createHtmlElementLocator(element);

    expect(locator.selector).toBe(
      'body > main > section[class~="relative"][class~="h-screen"]:nth-of-type(2) > h1[class~="font-display-lg"][class~="md:text-display-lg"]',
    );
    expect(resolveHtmlElementLocator(document, locator)).toBe(element);
  });

  test('生成路径时忽略 targeting 注入的运行时 class', () => {
    document.body.innerHTML = `
      <main>
        <p class="copy artis-html-element-target-selected">内容</p>
      </main>
    `;
    const element = document.querySelector('p')!;

    const locator = createHtmlElementLocator(element);

    expect(locator.selector).toBe('body > main > p[class~="copy"]');
    expect(locator.selector).not.toContain('artis-html-element-target-selected');
    expect(resolveHtmlElementLocator(document, locator)).toBe(element);
  });
});
