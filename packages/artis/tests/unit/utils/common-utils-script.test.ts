// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { loadScriptAsync } from '../../../src/utils/common-utils';

afterEach(() => {
  document.head.querySelectorAll('script').forEach(script => script.remove());
});

describe('loadScriptAsync', () => {
  it('并发加载同一 URL 时复用节点与在途 Promise', async () => {
    const first = loadScriptAsync('/shared-script.js', { crossorigin: 'anonymous' });
    const second = loadScriptAsync('/shared-script.js');
    const script = document.head.querySelector<HTMLScriptElement>('script')!;

    expect(first).toBe(second);
    expect(document.head.querySelectorAll('script')).toHaveLength(1);
    expect(script.crossOrigin).toBe('anonymous');

    script.dispatchEvent(new Event('load'));
    await expect(Promise.all([first, second])).resolves.toEqual([script, script]);
  });

  it('失败后移除旧节点与缓存，同 URL 可以创建新请求并成功', async () => {
    const first = loadScriptAsync('/retry-script.js');
    const failedScript = document.head.querySelector<HTMLScriptElement>('script')!;

    failedScript.dispatchEvent(new Event('error'));

    await expect(first).rejects.toThrow('Failed to load script: /retry-script.js');
    expect(failedScript.isConnected).toBe(false);

    const retry = loadScriptAsync('/retry-script.js');
    const retryScript = document.head.querySelector<HTMLScriptElement>('script')!;

    expect(retryScript).not.toBe(failedScript);
    retryScript.dispatchEvent(new Event('load'));

    await expect(retry).resolves.toBe(retryScript);
  });

  it('加载成功后的调用直接复用已完成节点', async () => {
    const first = loadScriptAsync('/loaded-script.js');
    const script = document.head.querySelector<HTMLScriptElement>('script')!;

    script.dispatchEvent(new Event('load'));
    await first;

    await expect(loadScriptAsync('/loaded-script.js')).resolves.toBe(script);
    expect(document.head.querySelectorAll('script')).toHaveLength(1);
  });
});
