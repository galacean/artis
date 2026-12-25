import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { JSONProviderProfileStore } from '@galacean/artis-app-server/providers/provider-profile-store';

describe('JSONProviderProfileStore', () => {
  it('persists credentials before model discovery completes', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-profiles-'));

    try {
      const store = new JSONProviderProfileStore(dataDirectory);
      const created = await store.upsert({
        id: 'kimi-default',
        displayName: 'Kimi',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.moonshot.cn/v1',
        model: '',
        presetId: 'kimi',
        apiKey: 'sk-kimi-key',
      });

      expect(created).toMatchObject({ model: '', apiKeyConfigured: true });
      await expect(store.get('kimi-default')).resolves.toMatchObject({ model: '', apiKey: 'sk-kimi-key' });
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('persists API keys privately while exposing only configured state and tail', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-profiles-'));

    try {
      const store = new JSONProviderProfileStore(dataDirectory);
      const created = await store.upsert({
        id: 'openai-default',
        displayName: 'OpenAI default',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1',
        maxTokens: 32_768,
        model: 'gpt-4.1-mini',
        presetId: 'openai',
        apiKey: 'sk-this-key-must-never-reach-the-browser',
      });
      const restored = new JSONProviderProfileStore(dataDirectory);

      expect(created).toMatchObject({
        id: 'openai-default',
        apiKeyConfigured: true,
        apiKeyTail: 'wser',
        maxTokens: 32_768,
        presetId: 'openai',
      });
      expect(created).not.toHaveProperty('apiKey');
      await expect(restored.list()).resolves.toEqual([created]);
      await expect(restored.get('openai-default')).resolves.toMatchObject({
        apiKey: 'sk-this-key-must-never-reach-the-browser',
      });
      expect((await stat(dataDirectory)).mode & 0o777).toBe(0o700);
      await expect(stat(path.join(dataDirectory, 'provider-profiles.json'))).resolves.toMatchObject({ mode: expect.any(Number) });
      expect((await stat(path.join(dataDirectory, 'provider-profiles.json'))).mode & 0o777).toBe(0o600);
      await expect(readFile(path.join(dataDirectory, 'provider-profiles.json'), 'utf8')).resolves.toContain('sk-this-key-must-never-reach-the-browser');
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('keeps the saved key when updating public profile fields without another key', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-profiles-'));

    try {
      const store = new JSONProviderProfileStore(dataDirectory);

      await store.upsert({
        id: 'profile-1',
        displayName: 'Before',
        protocol: 'openai-compatible',
        baseUrl: 'https://provider.example/v1',
        model: 'gpt-4.1-mini',
        apiKey: 'sk-1234',
      });
      const updated = await store.upsert({
        id: 'profile-1',
        displayName: 'After',
        protocol: 'openai-compatible',
        baseUrl: 'https://provider.example/v1',
        model: 'gpt-4.1',
      });

      expect(updated).toMatchObject({ displayName: 'After', model: 'gpt-4.1', apiKeyConfigured: true, apiKeyTail: '1234' });
      expect(updated).not.toHaveProperty('maxTokens');
      await expect(store.get('profile-1')).resolves.toMatchObject({ apiKey: 'sk-1234' });
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('rejects provider URLs that could make the daemon reach private networks', async () => {
    const dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-agent-profiles-'));

    try {
      const store = new JSONProviderProfileStore(dataDirectory);

      await expect(store.upsert({
        id: 'unsafe',
        displayName: 'Unsafe',
        protocol: 'openai-compatible',
        baseUrl: 'https://192.168.1.1/v1',
        model: 'gpt-4.1-mini',
        apiKey: 'sk-1234',
      })).rejects.toThrow('private');
    } finally {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });
});
