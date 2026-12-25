import { it, expect, describe } from 'vitest';
import { CardTypeRegistry } from '../../../../src/features/html-card';

describe('CardTypeRegistry', () => {
  it('registers, queries and unregisters card types', () => {
    const registry = new CardTypeRegistry();
    const config = {
      type: 'example',
      label: 'Example',
      iconUrl: 'https://example.com/icon.png',
    };

    expect(registry.register(config)).toBe(true);
    expect(registry.getAll()).toEqual([config]);
    expect(registry.has(config.type)).toBe(true);
    expect(registry.get(config.type)).not.toBe(config);
    expect(registry.unregister(config.type)).toBe(true);
    expect(registry.has(config.type)).toBe(false);
  });

  it('rejects duplicate registration without replacing the original config', () => {
    const registry = new CardTypeRegistry();

    registry.register({ type: 'card', label: 'Original', iconUrl: 'original.svg' });

    expect(registry.register({ type: 'card', label: 'Replacement', iconUrl: 'replacement.svg' })).toBe(false);
    expect(registry.get('card')?.label).toBe('Original');
  });
});
