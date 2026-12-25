import { describe, expect, it } from 'vitest';

import { finalizeHtmlStreamDocument } from './html-stream-document';

describe('finalizeHtmlStreamDocument', () => {
  it('按 revision 拼接、替换资源并删除生成期模板', () => {
    const html = finalizeHtmlStreamDocument({
      parts: [
        {
          revision: 2,
          content: '<section data-hm-html-picture-key="feature" style="color:red;background-image:url(old)"></section></body></html>',
        },
        {
          revision: 1,
          content: '<!doctype html><html><head><title>Demo</title></head><body><template data-hm-html-pictures><img src="loading://template"></template><img data-hm-html-picture-key="hero" src="loading://hero">',
        },
      ],
      replacements: {
        feature: 'https://cdn.example.com/feature.jpg',
        hero: 'https://cdn.example.com/hero?a=1&b=2',
      },
    });

    expect(html).not.toContain('data-hm-html-pictures');
    expect(html).not.toContain('loading://');
    expect(html).toContain('src="https://cdn.example.com/hero?a=1&amp;b=2"');
    expect(html).toContain('srcset="https://cdn.example.com/hero?a=1&amp;b=2"');
    expect(html).toContain('style="color:red;background-image:url(&quot;https://cdn.example.com/feature.jpg&quot;)"');
    expect(html.match(/data-hm-image-resolved="true"/g)).toHaveLength(2);
  });

  it('拒绝 revision 缺失或重复的分片', () => {
    expect(() => finalizeHtmlStreamDocument({
      parts: [
        { revision: 1, content: '<!doctype html><html><body>' },
        { revision: 3, content: '</body></html>' },
      ],
    })).toThrow('缺少 revision 2');
  });

  it('不会把脚本字符串中的标签当成图片节点', () => {
    const html = finalizeHtmlStreamDocument({
      parts: [{
        revision: 1,
        content: '<!doctype html><html><body><script>const value = `<img data-hm-html-picture-key="hero">`</script></body></html>',
      }],
      replacements: { hero: 'https://cdn.example.com/hero.png' },
    });

    expect(html).toContain('`<img data-hm-html-picture-key="hero">`');
    expect(html).not.toContain('https://cdn.example.com/hero.png');
  });
});
