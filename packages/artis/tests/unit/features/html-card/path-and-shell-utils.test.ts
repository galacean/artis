// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountHTMLShell } from '../../../../src/features/html-card/shell-runtime';
import { dirname, normalizePath, resolvePath, shouldRewriteResource, splitResourcePath } from '../../../../src/features/html-card/path-utils';

describe('HTML card path and shell helpers', () => {
  it('规范化路径、解析目录和资源后缀', () => {
    expect(normalizePath('/cards/./nested/../index.html')).toBe('cards/index.html');
    expect(normalizePath('../cards//index.html')).toBe('cards/index.html');
    expect(dirname('cards/nested/index.html')).toBe('cards/nested');
    expect(dirname('index.html')).toBe('');
    expect(resolvePath('/assets/main.css', 'cards/index.html')).toBe('assets/main.css');
    expect(resolvePath('../assets/main.css', 'cards/nested/index.html')).toBe('cards/assets/main.css');
    expect(splitResourcePath('image.png?size=2#preview')).toEqual({ path: 'image.png', suffix: '?size=2#preview' });
    expect(splitResourcePath('image.png')).toEqual({ path: 'image.png', suffix: '' });
  });

  it('识别无需改写的资源地址', () => {
    expect(shouldRewriteResource('images/a.png')).toBe(true);
    expect(shouldRewriteResource('data:image/png;base64,abc')).toBe(false);
    expect(shouldRewriteResource('//cdn.example/a.png')).toBe(false);
    expect(shouldRewriteResource('#local-anchor')).toBe(false);
  });

  it('按壳层渲染结果返回内容容器和清理函数', () => {
    const container = document.createElement('div');
    const content = { html: '<p>content</p>' } as never;

    expect(mountHTMLShell(container, content).contentContainer).toBe(container);

    const rendered = document.createElement('section');
    const renderElement = vi.fn(() => rendered);

    expect(mountHTMLShell(container, content, { render: renderElement } as never)).toEqual({ contentContainer: rendered });

    const cleanup = vi.fn();
    const renderResult = { contentContainer: rendered, cleanup };

    expect(mountHTMLShell(container, content, { render: vi.fn(() => renderResult) } as never)).toEqual(renderResult);
    expect(renderElement).toHaveBeenCalledWith(container, { content });
  });
});
