import { describe, expect, it } from 'vitest';
import { createDataUrl, getMimeType } from '../../../../src/features/html-card/mime-utils';

describe('HTML card mime utils', () => {
  it.each([
    ['style.css', 'text/css'],
    ['module.mjs', 'text/javascript'],
    ['index.html', 'text/html'],
    ['icon.svg', 'image/svg+xml'],
    ['data.json', 'application/json'],
    ['README', 'text/plain'],
  ])('按扩展名解析 %s', (path, mimeType) => {
    expect(getMimeType(path)).toBe(mimeType);
  });

  it('将源内容编码为带 UTF-8 标记的 data URL', () => {
    expect(createDataUrl('<p>你好</p>', 'text/html')).toBe(
      'data:text/html;charset=utf-8,%3Cp%3E%E4%BD%A0%E5%A5%BD%3C%2Fp%3E',
    );
  });
});
