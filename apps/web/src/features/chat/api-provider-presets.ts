export type APIProviderPreset = {
  baseUrl: string;
  displayName: string;
  getKeyURL: string;
  id: string;
  maxTokensPlaceholder: number;
  optionLabel: string;
}

export const API_PROVIDER_PRESETS = [
  {
    id: 'openai',
    displayName: 'OpenAI',
    optionLabel: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    maxTokensPlaceholder: 16_384,
    getKeyURL: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    optionLabel: 'DeepSeek — OpenAI',
    baseUrl: 'https://api.deepseek.com',
    maxTokensPlaceholder: 384_000,
    getKeyURL: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'kimi',
    displayName: 'Kimi',
    optionLabel: 'Kimi — OpenAI',
    baseUrl: 'https://api.moonshot.cn/v1',
    maxTokensPlaceholder: 131_072,
    getKeyURL: 'https://platform.kimi.com/console/api-keys',
  },
] as const satisfies readonly APIProviderPreset[];

export type APIProviderPresetId = typeof API_PROVIDER_PRESETS[number]['id']
export type BuiltInAPIProviderPreset = typeof API_PROVIDER_PRESETS[number]

export const DEFAULT_API_PROVIDER_PRESET = API_PROVIDER_PRESETS[0];

export function normalizedAPIProviderBaseURL (value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function apiProviderPresetById (id: string | undefined): BuiltInAPIProviderPreset | undefined {
  return API_PROVIDER_PRESETS.find(preset => preset.id === id);
}

export function apiProviderPresetForProfile (profile: { baseUrl: string; presetId?: string } | undefined): BuiltInAPIProviderPreset | undefined {
  if (!profile) {
    return undefined;
  }

  const persistedPreset = apiProviderPresetById(profile.presetId);

  if (persistedPreset) {
    return persistedPreset;
  }
  const baseURL = normalizedAPIProviderBaseURL(profile.baseUrl);

  return API_PROVIDER_PRESETS.find(preset => normalizedAPIProviderBaseURL(preset.baseUrl) === baseURL);
}
