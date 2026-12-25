// @vitest-environment jsdom
import { it, vi, expect, describe, beforeEach } from 'vitest';

const snapdomMocks = vi.hoisted(() => ({ toPng: vi.fn() }));
const captureMocks = vi.hoisted(() => ({
  fromDocument: vi.fn(),
  createReplica: vi.fn(),
}));

vi.mock('@zumer/snapdom', () => ({
  snapdom: { toPng: snapdomMocks.toPng },
}));

vi.mock('../../../../src/features/html-card/html-capture-runtime', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../../src/features/html-card/html-capture-runtime')>();

  return {
    ...actual,
    createHTMLCaptureTargetFromDocument: captureMocks.fromDocument,
    createHTMLCaptureReplica: captureMocks.createReplica,
  };
});

import { captureCardAsPng } from '../../../../src/features/html-card/card-capture';

describe('captureCardAsPng', () => {
  beforeEach(() => {
    snapdomMocks.toPng.mockReset().mockResolvedValue({ src: 'data:image/png;base64,card' });
    captureMocks.fromDocument.mockReset().mockResolvedValue(undefined);
    captureMocks.createReplica.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0);

      return 1;
    });
  });

  it('waits for the live card and delegates PNG encoding to snapdom', async () => {
    const root = document.createElement('main');

    await expect(captureCardAsPng(root, undefined, { width: 100, height: 60, pixelRatio: 3 }))
      .resolves.toBe('data:image/png;base64,card');
    expect(snapdomMocks.toPng).toHaveBeenCalledWith(root, expect.objectContaining({
      backgroundColor: 'transparent',
      dpr: 3,
      embedFonts: true,
      height: 60,
      reconcile: true,
      width: 100,
    }));
    expect(snapdomMocks.toPng).toHaveBeenCalledWith(root, expect.not.objectContaining({
      clip: expect.anything(),
    }));
  });

  it('applies a capture style only while rendering and restores the source DOM', async () => {
    const root = document.createElement('main');

    root.innerHTML = '<div class="editor-overlay">badge</div>';
    document.body.appendChild(root);
    snapdomMocks.toPng.mockImplementationOnce(async (target: HTMLElement) => {
      expect(target.querySelector('style')?.textContent).toContain('.editor-overlay');
      expect(target.querySelector('.editor-overlay')?.textContent).toBe('badge');

      return { src: 'data:image/png;base64,card' };
    });

    await captureCardAsPng(root, undefined, {
      width: 100, height: 60, captureStyle: '.editor-overlay { visibility: hidden !important }',
    });

    expect(root.querySelector('style')).toBeNull();
    expect(root.querySelector('.editor-overlay')?.textContent).toBe('badge');
    root.remove();
  });

  it('removes the capture style if rasterization fails', async () => {
    const root = document.createElement('main');

    document.body.appendChild(root);
    snapdomMocks.toPng.mockRejectedValueOnce(new Error('capture failed'));

    await expect(captureCardAsPng(root, undefined, {
      width: 100, height: 60, captureStyle: '.editor-overlay { visibility: hidden }',
    })).rejects.toThrow('capture failed');

    expect(root.querySelector('style')).toBeNull();
    root.remove();
  });
});
