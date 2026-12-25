// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAutoHeightMessageListener } from '../../../../src/features/html-card/auto-height-runtime';

describe('createAutoHeightMessageListener', () => {
  afterEach(() => vi.restoreAllMocks());

  it('accepts valid height messages only from the target iframe', () => {
    const targetWindow = {} as Window;
    const unrelatedWindow = {} as Window;
    const iframe = { contentWindow: targetWindow } as HTMLIFrameElement;
    const onAutoHeight = vi.fn();
    const cleanup = createAutoHeightMessageListener(iframe, {
      autoHeightId: 'card-1',
      onAutoHeight,
    });
    const measurement = {
      source: 'artis-card-html-auto-height',
      id: 'card-1',
      height: 240,
      measuredWidth: 320,
      contentRevision: 3,
      requestId: 7,
    };

    window.dispatchEvent(new MessageEvent('message', {
      data: measurement,
      source: unrelatedWindow,
    }));
    window.dispatchEvent(new MessageEvent('message', {
      data: { ...measurement, id: 'another-card' },
      source: targetWindow,
    }));
    expect(onAutoHeight).not.toHaveBeenCalled();

    window.dispatchEvent(new MessageEvent('message', {
      data: measurement,
      source: targetWindow,
    }));
    expect(onAutoHeight).toHaveBeenCalledExactlyOnceWith({
      height: 240,
      measuredWidth: 320,
      contentRevision: 3,
      requestId: 7,
    });

    cleanup();
    onAutoHeight.mockClear();
    window.dispatchEvent(new MessageEvent('message', {
      data: measurement,
      source: targetWindow,
    }));
    expect(onAutoHeight).not.toHaveBeenCalled();
  });
});
