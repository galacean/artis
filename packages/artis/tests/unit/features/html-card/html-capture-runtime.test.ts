// @vitest-environment jsdom
import { test, expect, describe } from 'vitest';

import {
  captureViewportSize,
  createHTMLCaptureTargetFromDocument,
} from '../../../../src/features/html-card/html-capture-runtime';

describe('HTML capture runtime', () => {
  test('uses logical card dimensions instead of zoomed overlay bounds', () => {
    expect(captureViewportSize({ width: 760, height: 1321 }, { width: 76, height: 132.1 })).toEqual({
      width: 760,
      height: 1321,
    });
  });

  test('直接捕获源 iframe 文档，不创建第二棵布局树', async () => {
    const iframe = document.createElement('iframe');

    document.body.appendChild(iframe);
    const sourceDocument = iframe.contentDocument!;

    const capture = await createHTMLCaptureTargetFromDocument(sourceDocument);

    expect(capture?.target).toBe(sourceDocument.documentElement);
    expect(document.querySelector('[data-artis-html-capture-replica]')).toBeNull();
    capture?.cleanup();
    expect(sourceDocument.documentElement.isConnected).toBe(true);
    iframe.remove();
  });
});
