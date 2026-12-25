import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveAgentDataDirectory } from '../storage/data-directory.js';
import { parseOpenAICompatibleBaseURL } from './openai-compatible-client.js';

const PROFILE_FILE_NAME = 'provider-profiles.json';
const PROFILE_FILE_VERSION = 1;

export type ProviderProfile = {
  apiKey: string;
  baseUrl: string;
  displayName: string;
  id: string;
  maxTokens?: number;
  model: string;
  presetId?: string;
  protocol: 'openai-compatible';
  updatedAt: string;
}

export type ProviderProfileSummary = Omit<ProviderProfile, 'apiKey'> & {
  apiKeyConfigured: boolean;
  apiKeyTail?: string;
}

export type UpsertProviderProfile = {
  apiKey?: string;
  baseUrl: string;
  displayName: string;
  id: string;
  maxTokens?: number;
  model: string;
  presetId?: string;
  protocol: 'openai-compatible';
}

export type ProviderProfileStore = {
  initialize (): Promise<void>;
  get (id: string): Promise<ProviderProfile | undefined>;
  list (): Promise<ProviderProfileSummary[]>;
  upsert (input: UpsertProviderProfile): Promise<ProviderProfileSummary>;
  delete (id: string): Promise<boolean>;
}

type PersistedProfileStore = {
  profiles: ProviderProfile[];
  version: typeof PROFILE_FILE_VERSION;
}

function toSummary (profile: ProviderProfile): ProviderProfileSummary {
  const { apiKey, ...summary } = profile;

  return {
    ...summary,
    apiKeyConfigured: apiKey.length > 0,
    ...(apiKey.length > 0 ? { apiKeyTail: apiKey.slice(-4) } : {}),
  };
}

function assertProfileId (id: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) {
    throw new Error('Provider profile ID must contain 1-64 letters, numbers, dots, underscores, or dashes.');
  }
}

function assertNonEmptyText (value: string, name: string, maximumLength: number): void {
  if (!value.trim() || value.length > maximumLength) {
    throw new Error(`Provider profile ${name} must contain 1-${maximumLength} characters.`);
  }
}

function validateInput (input: UpsertProviderProfile): void {
  assertProfileId(input.id);
  assertNonEmptyText(input.displayName, 'display name', 128);
  assertNonEmptyText(input.baseUrl, 'base URL', 2_048);
  if (input.model.length > 128) {
    throw new Error('Provider profile model must contain at most 128 characters.');
  }
  parseOpenAICompatibleBaseURL(input.baseUrl.trim());
  if (input.maxTokens !== undefined && (!Number.isInteger(input.maxTokens) || input.maxTokens < 1 || input.maxTokens > 1_048_576)) {
    throw new Error('Provider profile max tokens must be an integer between 1 and 1048576.');
  }
  if (input.presetId !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(input.presetId)) {
    throw new Error('Provider preset ID must contain 1-64 letters, numbers, dots, underscores, or dashes.');
  }
  if (input.apiKey !== undefined && input.apiKey.length > 16_384) {
    throw new Error('Provider profile API key exceeds 16384 characters.');
  }
}

export class InMemoryProviderProfileStore implements ProviderProfileStore {
  private readonly profiles = new Map<string, ProviderProfile>();

  async initialize (): Promise<void> {
    await Promise.resolve();
  }

  async get (id: string): Promise<ProviderProfile | undefined> {
    const profile = this.profiles.get(id);

    return profile ? { ...profile } : undefined;
  }

  async list (): Promise<ProviderProfileSummary[]> {
    return [...this.profiles.values()]
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
      .map(toSummary);
  }

  async upsert (input: UpsertProviderProfile): Promise<ProviderProfileSummary> {
    validateInput(input);
    const existing = this.profiles.get(input.id);
    const profile: ProviderProfile = {
      id: input.id,
      displayName: input.displayName.trim(),
      protocol: input.protocol,
      baseUrl: input.baseUrl.trim(),
      model: input.model.trim(),
      ...(input.maxTokens === undefined ? {} : { maxTokens: input.maxTokens }),
      ...(input.presetId === undefined ? {} : { presetId: input.presetId }),
      apiKey: input.apiKey ?? existing?.apiKey ?? '',
      updatedAt: new Date().toISOString(),
    };

    this.profiles.set(profile.id, profile);

    return toSummary(profile);
  }

  async delete (id: string): Promise<boolean> {
    return this.profiles.delete(id);
  }
}

export class JSONProviderProfileStore implements ProviderProfileStore {
  private readonly profiles = new Map<string, ProviderProfile>();
  private initialized = false;
  private mutationTail: Promise<void> = Promise.resolve();

  constructor (private readonly dataDirectory = resolveAgentDataDirectory()) { }

  async initialize (): Promise<void> {
    if (this.initialized) {
      return;
    }
    await mkdir(this.dataDirectory, { recursive: true, mode: 0o700 });
    await chmod(this.dataDirectory, 0o700);
    const profilePath = this.getProfilePath();

    await this.load(profilePath);
    this.initialized = true;
  }

  async get (id: string): Promise<ProviderProfile | undefined> {
    await this.initialize();
    const profile = this.profiles.get(id);

    return profile ? { ...profile } : undefined;
  }

  async list (): Promise<ProviderProfileSummary[]> {
    await this.initialize();

    return [...this.profiles.values()]
      .sort((left, right) => left.displayName.localeCompare(right.displayName))
      .map(toSummary);
  }

  async upsert (input: UpsertProviderProfile): Promise<ProviderProfileSummary> {
    validateInput(input);
    await this.initialize();

    return this.serialize(async () => {
      const existing = this.profiles.get(input.id);
      const profile: ProviderProfile = {
        id: input.id,
        displayName: input.displayName.trim(),
        protocol: input.protocol,
        baseUrl: input.baseUrl.trim(),
        model: input.model.trim(),
        ...(input.maxTokens === undefined ? {} : { maxTokens: input.maxTokens }),
        ...(input.presetId === undefined ? {} : { presetId: input.presetId }),
        apiKey: input.apiKey ?? existing?.apiKey ?? '',
        updatedAt: new Date().toISOString(),
      };

      this.profiles.set(profile.id, profile);
      await this.persist();

      return toSummary(profile);
    });
  }

  async delete (id: string): Promise<boolean> {
    await this.initialize();

    return this.serialize(async () => {
      const deleted = this.profiles.delete(id);

      if (deleted) {
        await this.persist();
      }

      return deleted;
    });
  }

  private getProfilePath (): string {
    return path.join(this.dataDirectory, PROFILE_FILE_NAME);
  }

  private async load (profilePath: string): Promise<boolean> {
    try {
      const content = await readFile(profilePath, 'utf8');
      const parsed = JSON.parse(content) as Partial<PersistedProfileStore>;

      if (parsed.version !== PROFILE_FILE_VERSION || !Array.isArray(parsed.profiles)) {
        throw new Error('Provider profile store has an unsupported format.');
      }
      for (const profile of parsed.profiles) {
        this.validatePersistedProfile(profile);
        this.profiles.set(profile.id, profile);
      }
      await chmod(profilePath, 0o600);

      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  }

  private validatePersistedProfile (profile: unknown): asserts profile is ProviderProfile {
    if (!profile || typeof profile !== 'object') {
      throw new Error('Provider profile store contains an invalid profile.');
    }
    const value = profile as Record<string, unknown>;

    if (value.protocol !== 'openai-compatible' || typeof value.apiKey !== 'string' || typeof value.updatedAt !== 'string') {
      throw new Error('Provider profile store contains an invalid profile.');
    }
    if (value.maxTokens !== undefined && typeof value.maxTokens !== 'number') {
      throw new Error('Provider profile store contains an invalid profile.');
    }
    if (value.presetId !== undefined && typeof value.presetId !== 'string') {
      throw new Error('Provider profile store contains an invalid profile.');
    }
    validateInput({
      id: typeof value.id === 'string' ? value.id : '',
      displayName: typeof value.displayName === 'string' ? value.displayName : '',
      protocol: value.protocol,
      baseUrl: typeof value.baseUrl === 'string' ? value.baseUrl : '',
      model: typeof value.model === 'string' ? value.model : '',
      ...(value.maxTokens === undefined ? {} : { maxTokens: value.maxTokens }),
      ...(value.presetId === undefined ? {} : { presetId: value.presetId }),
      apiKey: value.apiKey,
    });
  }

  private async persist (): Promise<void> {
    const profilePath = this.getProfilePath();
    const temporaryPath = `${profilePath}.${randomUUID()}.tmp`;
    const content = JSON.stringify({
      version: PROFILE_FILE_VERSION,
      profiles: [...this.profiles.values()],
    } satisfies PersistedProfileStore);

    try {
      await writeFile(temporaryPath, content, { encoding: 'utf8', mode: 0o600 });
      await rename(temporaryPath, profilePath);
      await chmod(profilePath, 0o600);
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }

  private async serialize<T> (operation: () => Promise<T>): Promise<T> {
    const result = this.mutationTail.then(operation, operation);

    this.mutationTail = result.then(() => undefined, () => undefined);

    return result;
  }
}
