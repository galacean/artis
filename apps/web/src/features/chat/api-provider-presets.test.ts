import { describe, expect, it } from 'vitest';
import { API_PROVIDER_PRESETS, apiProviderPresetForProfile } from './api-provider-presets';

describe('API provider presets', () => {
  it('exposes the configured API provider order', () => {
    expect(API_PROVIDER_PRESETS.map(preset => preset.id)).toEqual(['openai', 'deepseek', 'kimi']);
  });

  it('uses a persisted preset ID instead of inferring provider identity from its URL', () => {
    expect(apiProviderPresetForProfile({
      presetId: 'kimi',
      baseUrl: 'https://proxy.example/v1',
    })?.displayName).toBe('Kimi');
  });

  it('recognizes legacy profiles by normalized base URL', () => {
    expect(apiProviderPresetForProfile({ baseUrl: 'https://api.deepseek.com/' })?.id).toBe('deepseek');
    expect(apiProviderPresetForProfile({ baseUrl: 'https://provider.example/v1' })).toBeUndefined();
  });
});
