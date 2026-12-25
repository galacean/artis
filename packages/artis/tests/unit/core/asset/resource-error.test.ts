import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResourceError, enrichResourceError, normalizeResourceError } from '../../../../src/core/asset/resource-error';

describe('resource-error', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('应在媒体加载失败后补充 403 状态并保留资源地址', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      body: { cancel },
    });

    vi.stubGlobal('fetch', fetchMock);

    const original = new Error('Load image fail');

    const error = await enrichResourceError(original, 'https://cdn.example.com/403.png', {
      resourceUrl: 'https://cdn.example.com/403.png',
    });

    expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.com/403.png', expect.objectContaining({ method: 'HEAD' }));
    expect(error.status).toBe(403);
    expect(error.statusText).toBe('Forbidden');
    expect(error.resourceUrl).toBe('https://cdn.example.com/403.png');
    expect(error.requestUrl).toBe('https://cdn.example.com/403.png');
    expect(error.message).toContain('HTTP 403 Forbidden');
    expect(error.cause).toBe(original);
    expect(cancel).toHaveBeenCalled();
  });

  it('HEAD 不支持时应回退 GET，并返回 404', async () => {
    const getCancel = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 405, statusText: 'Method Not Allowed' })
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found', body: { cancel: getCancel } });

    vi.stubGlobal('fetch', fetchMock);

    const error = await enrichResourceError(new Error('Load video fail'), 'https://cdn.example.com/404.mp4');

    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://cdn.example.com/404.mp4', expect.objectContaining({ method: 'HEAD' }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://cdn.example.com/404.mp4', expect.objectContaining({ method: 'GET' }));
    expect(error.status).toBe(404);
    expect(error.statusText).toBe('Not Found');
    expect(error.message).toContain('HTTP 404 Not Found');
    // Read the headers immediately after they are received, and immediately release the body for GET requests, which do not wait for the full body download.
    expect(getCancel).toHaveBeenCalled();
  });

  it('网络级探测失败时不叠加 GET，并保留原始错误身份与请求地址', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('CORS'));
    const original = new Error('network failure');

    vi.stubGlobal('fetch', fetchMock);
    const error = await enrichResourceError(original, 'https://cdn.example.com/private.png');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://cdn.example.com/private.png', expect.objectContaining({ method: 'HEAD' }));
    expect(error).toBe(original);
    expect(error.status).toBeUndefined();
    expect(error.requestUrl).toBe('https://cdn.example.com/private.png');
  });

  it('同一 URL 的并发失败共用在途探测', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
    });

    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      enrichResourceError(new Error('Load image fail'), 'https://cdn.example.com/memo-403.png'),
      enrichResourceError(new Error('Load image fail'), 'https://cdn.example.com/memo-403.png'),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.status).toBe(403);
    expect(second.status).toBe(403);
  });

  it('同 URL 后续重试重新读取状态，不沿用旧 403 或空结果', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: false, status: 404 });

    vi.stubGlobal('fetch', fetchMock);
    const statuses = [];

    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push((await enrichResourceError(new Error('load failed'), 'https://cdn.example.com/retry.png')).status);
    }
    expect(statuses).toEqual([403, 404, undefined, 404]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('HEAD 成功时保留媒体解码错误，不虚构 HTTP 失败', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }));
    const original = new Error('decode failed');
    const result = await enrichResourceError(original, 'https://cdn.example.com/corrupt.png');

    expect(result).toBe(original);
    expect(result.status).toBeUndefined();
  });

  it('应支持直接从响应状态构造带 HTTP 信息的错误', () => {
    const error = createResourceError(new Error('fetch failed'), {
      status: 404,
      statusText: 'Not Found',
      resourceUrl: 'https://cdn.example.com/404.json',
    });

    expect(error.status).toBe(404);
    expect(error.statusText).toBe('Not Found');
    expect(error.message).toContain('HTTP 404 Not Found');
  });

  it.each([403, 404])('结构化异常保留原始消息、HTTP %s 和地址，不修改输入对象', status => {
    const source = Object.freeze({
      name: 'ResourceLoadError',
      message: 'resource unavailable',
      status,
      statusText: 'unavailable',
      resourceUrl: 'https://cdn.example.com/original.png',
      requestUrl: 'https://cdn.example.com/preview.png',
    });
    const error = createResourceError(source);

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ ...source, message: `resource unavailable [HTTP ${status} unavailable]` });
    expect(source.message).toBe('resource unavailable');
  });

  it('结构化异常已携带状态时不再发起 HTTP 探测', async () => {
    const fetchMock = vi.fn();

    vi.stubGlobal('fetch', fetchMock);
    const error = await enrichResourceError({ message: 'Forbidden', status: 403 }, 'https://cdn.example.com/403.png');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(error).toMatchObject({ status: 403, message: 'Forbidden [HTTP 403]', requestUrl: 'https://cdn.example.com/403.png' });
  });

  it('结构化拒绝值的非法字段不进入错误详情，消息仍可读取', () => {
    const error = normalizeResourceError({ message: 'failed', name: 123, status: '403', statusText: {}, resourceUrl: null, requestUrl: [] });

    expect(error.message).toBe('failed');
    expect(error.name).toBe('Error');
    expect(Object.keys(error)).toEqual([]);
  });
});
