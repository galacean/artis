import { randomUUID } from 'node:crypto';
import { chmod, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { MediaProviderConfigInput, MediaProviderConfigSummary, MediaProviderId, MediaSurfaceModels } from '@galacean/artis-app-protocol';
import { MEDIA_PROVIDERS } from './media-catalog.js';
import { validateProviderURL } from '../providers/openai-compatible-client.js';
import { resolveAgentDataDirectory } from '../storage/data-directory.js';

type StoredProvider = { apiKey?: string; baseUrl: string; models: MediaSurfaceModels; updatedAt: string }
type StoredConfig = { version: 1; providers: Partial<Record<MediaProviderId, StoredProvider>> }
export type ResolvedMediaProviderConfig = MediaProviderConfigSummary & { apiKey?: string }

const ENV_KEYS: Record<MediaProviderId, readonly string[]> = {
  'custom-image': ['ARTIS_CUSTOM_IMAGE_API_KEY', 'CUSTOM_IMAGE_API_KEY'],
  'custom-gateway': ['ARTIS_CUSTOM_GATEWAY_API_KEY', 'CUSTOM_GATEWAY_API_KEY'],
  volcengine: ['ARTIS_VOLCENGINE_API_KEY', 'ARK_API_KEY', 'VOLCENGINE_API_KEY'],
};

function sanitizeModels (input?: MediaSurfaceModels): MediaSurfaceModels {
  const result: MediaSurfaceModels = {};

  for (const surface of ['image', 'video', 'audio'] as const) {
    const value = input?.[surface]?.trim();

    if (value) {
      result[surface] = value;
    }
  }

  return result;
}

function isStoredConfig (value: unknown): value is StoredConfig {
  return Boolean(value && typeof value === 'object' && (value as StoredConfig).version === 1 && (value as StoredConfig).providers && typeof (value as StoredConfig).providers === 'object');
}

export class MediaConfigStore {
  private config: StoredConfig = { version: 1, providers: {} };
  private initialized = false;
  private tail = Promise.resolve();

  constructor (private readonly dataDirectory = resolveAgentDataDirectory(), private readonly environment: NodeJS.ProcessEnv = process.env) { }

  async initialize (): Promise<void> {
    if (this.initialized) {
      return;
    }
    await mkdir(this.dataDirectory, { recursive: true, mode: 0o700 });
    const filePath = this.filePath();

    try {
      const parsed: unknown = JSON.parse(await readFile(filePath, 'utf8'));

      if (!isStoredConfig(parsed)) {
        throw new Error('media-config.json has an unsupported format.');
      }
      this.config = parsed;
      await chmod(filePath, 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
    this.initialized = true;
  }

  summaries (): MediaProviderConfigSummary[] {
    return MEDIA_PROVIDERS.map(provider => {
      const resolved = this.resolve(provider.id);
      const { apiKey: _apiKey, ...summary } = resolved;

      return summary;
    });
  }

  resolve (providerId: MediaProviderId): ResolvedMediaProviderConfig {
    const descriptor = MEDIA_PROVIDERS.find(provider => provider.id === providerId)!;
    const stored = this.config.providers[providerId];
    const environmentKey = ENV_KEYS[providerId].find(key => this.environment[key]?.trim());
    const apiKey = environmentKey ? this.environment[environmentKey]!.trim() : stored?.apiKey;

    return {
      providerId,
      apiKeyConfigured: Boolean(apiKey),
      ...(apiKey ? { apiKey, apiKeyTail: apiKey.slice(-4) } : {}),
      credentialSource: environmentKey ? 'environment' : stored?.apiKey ? 'file' : 'none',
      baseUrl: stored?.baseUrl ?? descriptor.defaultBaseUrl,
      models: stored?.models ?? {},
      ...(stored?.updatedAt ? { updatedAt: stored.updatedAt } : {}),
    };
  }

  async update (inputs: MediaProviderConfigInput[]): Promise<MediaProviderConfigSummary[]> {
    const operation = this.tail.then(async () => {
      for (const input of inputs) {
        const current = this.config.providers[input.providerId];
        const apiKey = input.apiKey?.action === 'replace'
          ? input.apiKey.value!.trim()
          : input.apiKey?.action === 'clear'
            ? undefined
            : current?.apiKey;
        const parsedURL = validateProviderURL(input.baseUrl);
        const next: StoredProvider = {
          baseUrl: parsedURL.toString().replace(/\/+$/, ''),
          ...(apiKey ? { apiKey } : {}),
          models: sanitizeModels(input.models),
          updatedAt: new Date().toISOString(),
        };

        this.config.providers[input.providerId] = next;
      }
      await this.persist();

      return this.summaries();
    });

    this.tail = operation.then(() => undefined, () => undefined);

    return operation;
  }

  private filePath (): string {
    return path.join(this.dataDirectory, 'media-config.json');
  }

  private async persist (): Promise<void> {
    const filePath = this.filePath();
    const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
    const handle = await open(temporaryPath, 'wx', 0o600);

    try {
      await handle.writeFile(JSON.stringify(this.config), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await rename(temporaryPath, filePath);
      await chmod(filePath, 0o600);
      const directory = await open(this.dataDirectory, 'r');

      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }
}
