import { describe, expect, it } from 'vitest';

import {
  HtmlElementPatchError,
  applyHtmlElementPatch,
} from './html-element-patch';

const document = `<!doctype html>
<html>
  <head><title>Demo</title></head>
  <body>
    <main>
      <h1 class="title">Old &amp; title</h1>
      <img class="hero" src="old.png" alt="Old">
      <p class="copy" style="color: red; font-size: 16px">Copy</p>
      <p class="copy">Second</p>
    </main>
  </body>
</html>`;

describe('applyHtmlElementPatch', () => {
  it('只替换目标文本并保留文档其他源码', () => {
    const result = applyHtmlElementPatch({
      html: document,
      selector: 'body > main > h1',
      operations: [{ op: 'set-text', value: 'New <title>' }],
    });

    expect(result.html).toBe(document.replace(
      'Old &amp; title',
      'New &lt;title&gt;',
    ));
    expect(result.changed).toBe(true);
  });

  it('允许编辑只包含文本和 br 的元素，并保留新文本中的换行语义', () => {
    const html = '<main><h1 class="title">第一行<br class="mobile-only">第二行</h1></main>';
    const result = applyHtmlElementPatch({
      html,
      selector: 'h1.title',
      operations: [{ op: 'set-text', value: '新标题\n补充说明' }],
    });

    expect(result.html).toBe(
      '<main><h1 class="title">新标题<br>补充说明</h1></main>',
    );
  });

  it('仍拒绝 set-text 覆盖具有语义子元素的内容', () => {
    expect(() => applyHtmlElementPatch({
      html: '<main><h1>标题<strong>重点</strong></h1></main>',
      selector: 'h1',
      operations: [{ op: 'set-text', value: '新标题' }],
    })).toThrow(/文本和换行/);
  });

  it('合并属性和样式操作后只改写对应属性', () => {
    const result = applyHtmlElementPatch({
      html: document,
      selector: 'img.hero',
      operations: [{
        op: 'set-attributes',
        attributes: {
          alt: 'Snow & lake',
          src: 'https://cdn.example.com/hero.png',
        },
      }],
    });
    const styled = applyHtmlElementPatch({
      html: result.html,
      selector: 'p.copy:nth-of-type(1)',
      operations: [{
        op: 'set-styles',
        remove: ['font-size'],
        styles: { color: '#fff', 'border-radius': '8px' },
      }],
    });

    expect(styled.html).toContain('src="https://cdn.example.com/hero.png"');
    expect(styled.html).toContain('alt="Snow &amp; lake"');
    expect(styled.html).toContain('style="color: #fff; border-radius: 8px"');
    expect(styled.html).not.toContain('font-size: 16px');
    expect(styled.html).toContain('<p class="copy">Second</p>');
  });

  it('拒绝非唯一 selector，而不是猜测目标', () => {
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'p.copy',
      operations: [{ op: 'set-text', value: 'Ambiguous' }],
    })).toThrowError(new HtmlElementPatchError(
      'HTML_ELEMENT_SELECTOR_NOT_UNIQUE',
      'HTML 元素 selector 必须唯一命中，实际命中 2 个元素',
    ));
  });

  it('支持替换或删除单个节点', () => {
    const replaced = applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: [{ op: 'replace-node', html: '<h2 class="title">Replacement</h2>' }],
    });
    const removed = applyHtmlElementPatch({
      html: replaced.html,
      selector: 'img.hero',
      operations: [{ op: 'remove-node' }],
    });

    expect(removed.html).toContain('<h2 class="title">Replacement</h2>');
    expect(removed.html).not.toContain('<img class="hero"');
  });

  it('拒绝脚本 URL 和与 replace-node 混用的操作', () => {
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'img.hero',
      operations: [{
        op: 'set-attributes',
        attributes: { src: 'javascript:alert(1)' },
      }],
    })).toThrowError(/不安全的 URL/);

    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: [
        { op: 'replace-node', html: '<h1>New</h1>' },
        { op: 'set-text', value: 'Again' },
      ],
    })).toThrowError(/必须.*唯一操作/);
  });

  it('限制单次 patch 的操作数量', () => {
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: Array.from({ length: 17 }, () => ({
        op: 'set-text' as const,
        value: 'New',
      })),
    })).toThrowError(/1 到 16/);
  });

  it('拒绝畸形或未知的运行时操作', () => {
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: [{ op: 'set-text', value: 42 } as never],
    })).toThrowError(/value 必须是字符串/);
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: [{ op: 'append-everywhere' } as never],
    })).toThrowError(/未知操作/);
    expect(() => applyHtmlElementPatch({
      html: document,
      selector: 'h1.title',
      operations: [{ op: 'set-attributes', remove: [42] } as never],
    })).toThrowError(/remove 只能包含字符串/);
  });
});
