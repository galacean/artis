// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  toPng: vi.fn(),
  createHTMLCaptureReplica: vi.fn(),
  createHTMLCaptureTargetFromDocument: vi.fn(),
}));

vi.mock('@zumer/snapdom', () => ({ snapdom: { toPng: mocks.toPng } }));
vi.mock('../../../../src/features/html-card/html-capture-runtime', async importOriginal => ({
  ...await importOriginal<typeof import('../../../../src/features/html-card/html-capture-runtime')>(),
  createHTMLCaptureReplica: mocks.createHTMLCaptureReplica,
  createHTMLCaptureTargetFromDocument: mocks.createHTMLCaptureTargetFromDocument,
}));

import { captureCardAsPng } from '../../../../src/features/html-card/card-capture';

describe('HTML Card capture replica', () => {
  beforeEach(() => {
    mocks.toPng.mockReset().mockResolvedValue({ src: 'data:image/png;base64,card' });
    mocks.createHTMLCaptureReplica.mockReset().mockResolvedValue(undefined);
    mocks.createHTMLCaptureTargetFromDocument.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);

      return 1;
    });
  });

  it('优先使用同源 iframe 捕获目标，并在 PNG 完成后清理隔离节点', async () => {
    const root = document.createElement('main');
    const iframe = document.createElement('iframe');

    root.append(iframe);
    const iframeDocument = document.implementation.createHTMLDocument('iframe');

    Object.defineProperty(iframeDocument, 'readyState', { configurable: true, value: 'complete' });
    Object.defineProperty(iframe, 'contentDocument', { configurable: true, value: iframeDocument });
    const target = document.createElement('section');
    const cleanup = vi.fn();

    mocks.createHTMLCaptureTargetFromDocument.mockResolvedValue({ target, cleanup });

    await expect(captureCardAsPng(root, undefined, { width: 120, height: 80 }))
      .resolves.toBe('data:image/png;base64,card');
    expect(mocks.createHTMLCaptureTargetFromDocument).toHaveBeenCalledWith(iframeDocument);
    expect(mocks.toPng).toHaveBeenCalledWith(target, expect.objectContaining({ width: 120, height: 80 }));
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('无 iframe 文档时从 inline HTML 创建预览副本并清理副本', async () => {
    const root = document.createElement('main');
    const target = document.createElement('section');
    const cleanup = vi.fn();

    mocks.createHTMLCaptureReplica.mockResolvedValue({ target, cleanup });

    await expect(captureCardAsPng(root, {
      content: { kind: 'inline', html: '<p>preview</p>' },
    }, { width: 90, height: 60 })).resolves.toBe('data:image/png;base64,card');
    expect(mocks.createHTMLCaptureReplica).toHaveBeenCalledWith(root.ownerDocument, expect.stringContaining('<p>preview</p>'), { width: 90, height: 60 });
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('applies and removes capture styles in the fallback document', async () => {
    const root = document.createElement('main');
    const replica = document.createElement('iframe');

    document.body.append(root, replica);
    const target = replica.contentDocument!.documentElement;
    const cleanup = vi.fn(() => {
      expect(replica.contentDocument!.head.querySelector('style')).toBeNull();
    });

    mocks.createHTMLCaptureReplica.mockResolvedValue({ target, cleanup });
    mocks.toPng.mockImplementationOnce(async (element: HTMLElement) => {
      expect(element).toBe(target);
      expect(replica.contentDocument!.head.querySelector('style')?.textContent).toContain('.editor-overlay');
      expect(document.head.querySelector('style')).toBeNull();

      return { src: 'data:image/png;base64,card' };
    });

    await expect(captureCardAsPng(root, { content: { kind: 'inline', html: '<div>page</div>' } }, {
      width: 100, height: 60, captureStyle: '.editor-overlay { visibility: hidden !important }',
    })).resolves.toBe('data:image/png;base64,card');

    expect(mocks.createHTMLCaptureReplica).toHaveBeenCalledOnce();
    expect(cleanup).toHaveBeenCalledOnce();
    replica.remove();
    root.remove();
  });
});
