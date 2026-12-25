import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createOpenAICompatibleTransport, parseOpenAICompatibleBaseURL, parsePublicMediaURL, resolveOpenAICompatibleBaseURL, resolvePublicMediaURL } from '@galacean/artis-app-server/providers/openai-compatible-client';

describe('OpenAI-compatible provider guard', () => {
  it('accepts HTTPS public provider URLs and normalizes their path', () => {
    expect(parseOpenAICompatibleBaseURL('https://provider.example/v1')).toMatchObject({
      protocol: 'https:',
      hostname: 'provider.example',
      pathname: '/v1/',
    });
  });

  it('rejects unsafe URL components, non-loopback HTTP, and private literal addresses', () => {
    expect(() => parseOpenAICompatibleBaseURL('https://key@provider.example/v1')).toThrow('credentials');
    expect(() => parseOpenAICompatibleBaseURL('http://provider.example/v1')).toThrow('HTTPS');
    expect(() => parseOpenAICompatibleBaseURL('https://192.168.1.4/v1')).toThrow('private');
  });

  it('rejects public host names which resolve to private addresses', async () => {
    await expect(resolveOpenAICompatibleBaseURL('https://provider.example/v1', async () => [{ address: '10.0.0.5', family: 4 }]))
      .rejects.toThrow('private');
  });

  it('allows signed public media URLs while rejecting private download targets', async () => {
    const signedURL = 'https://cdn.example/generated/image.png?Expires=1789459422&Signature=test';

    expect(parsePublicMediaURL(signedURL)).toMatchObject({ pathname: '/generated/image.png', search: '?Expires=1789459422&Signature=test' });
    await expect(resolvePublicMediaURL(signedURL, async () => [{ address: '8.8.8.8', family: 4 }]))
      .resolves.toMatchObject({ url: expect.objectContaining({ search: '?Expires=1789459422&Signature=test' }) });
    await expect(resolvePublicMediaURL(signedURL, async () => [{ address: '10.0.0.5', family: 4 }]))
      .rejects.toThrow('private');
  });

  it('permits loopback development providers only when DNS remains on loopback', async () => {
    await expect(resolveOpenAICompatibleBaseURL('http://localhost:11434/v1', async () => [{ address: '127.0.0.1', family: 4 }]))
      .resolves.toMatchObject({ addresses: [{ address: '127.0.0.1', family: 4 }] });
    await expect(resolveOpenAICompatibleBaseURL('http://localhost:11434/v1', async () => [{ address: '8.8.8.8', family: 4 }]))
      .rejects.toThrow('non-loopback');
  });

  it('uses the pinned DNS address with Node all-address lookups', async () => {
    let requestURL: string | undefined;
    const server = createServer((request, response) => {
      requestURL = request.url;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ data: [{ id: 'test-model' }] }));
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });

    try {
      const { port } = server.address() as AddressInfo;
      const transport = createOpenAICompatibleTransport(async hostname => {
        expect(hostname).toBe('localhost');

        return [{ address: '127.0.0.1', family: 4 }];
      });
      const upstream = await transport.fetch(new URL(`http://localhost:${port}/v1/models`), { method: 'GET' });

      try {
        await expect(upstream.response.json()).resolves.toEqual({ data: [{ id: 'test-model' }] });
      } finally {
        await upstream.close();
      }
      expect(requestURL).toBe('/v1/models');
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });
});
