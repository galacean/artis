import type { AgentRuntimeAvailability } from '@galacean/artis-app-protocol';
import type { ProviderProfile, ProviderProfileStore } from '../../providers/provider-profile-store.js';
import { parseOpenAICompatibleBaseURL } from '../../providers/openai-compatible-client.js';
import { descriptor } from './manifest.js';

export type OpenAIConfiguration = Pick<ProviderProfile, 'apiKey' | 'maxTokens' | 'model'> & { baseUrl: URL }

function normalizeModel (value: string): string | undefined {
  return /^[A-Za-z0-9._:/-]{1,128}$/.test(value) ? value : undefined;
}

export async function probeOpenAI (store?: ProviderProfileStore): Promise<AgentRuntimeAvailability> {
  if (!store) {
    return { runtimeId: descriptor.id, available: false, reason: 'OpenAI-compatible BYOK profile storage is unavailable.' };
  }
  const profiles = await store.list();

  return profiles.some(profile => profile.protocol === 'openai-compatible' && profile.apiKeyConfigured && normalizeModel(profile.model) !== undefined)
    ? { runtimeId: descriptor.id, available: true }
    : { runtimeId: descriptor.id, available: false, reason: 'Create an OpenAI-compatible provider profile with an API key and model.' };
}

export async function resolveConfiguration (store: ProviderProfileStore | undefined, modelConfigRef: string | undefined): Promise<{ availability: AgentRuntimeAvailability; configuration?: OpenAIConfiguration }> {
  if (!store) {
    return {
      availability: {
        runtimeId: descriptor.id,
        available: false,
        reason: 'OpenAI-compatible BYOK profile storage is unavailable.',
      },
    };
  }
  if (!modelConfigRef) {
    return {
      availability: {
        runtimeId: descriptor.id,
        available: false,
        reason: 'Select an OpenAI-compatible provider profile before starting this runtime.',
      },
    };
  }
  const profile = await store.get(modelConfigRef);

  if (profile?.protocol !== 'openai-compatible') {
    return {
      availability: {
        runtimeId: descriptor.id,
        available: false,
        reason: 'The selected OpenAI-compatible provider profile was not found.',
      },
    };
  }
  let baseURL: URL | undefined;

  try {
    baseURL = parseOpenAICompatibleBaseURL(profile.baseUrl);
  } catch {
    baseURL = undefined;
  }
  const model = normalizeModel(profile.model);

  if (!profile.apiKey || !baseURL || !model) {
    return {
      availability: {
        runtimeId: descriptor.id,
        available: false,
        reason: 'The selected provider profile needs an API key, HTTPS base URL, and model.',
      },
    };
  }

  return {
    availability: { runtimeId: descriptor.id, available: true },
    configuration: {
      apiKey: profile.apiKey,
      baseUrl: baseURL,
      model,
      ...(profile.maxTokens === undefined ? {} : { maxTokens: profile.maxTokens }),
    },
  };
}
