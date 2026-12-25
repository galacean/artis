import { it, vi, expect, describe } from 'vitest';
import { UserPreferencesManager } from '../../../../src/core';

describe('UserPreferencesManager ruler preferences', () => {
  it('merges, saves, restores and resets ruler preferences', () => {
    const preferences = new UserPreferencesManager({ ruler: { enabled: false, linesVisible: false } });
    const onChange = vi.fn();

    preferences.on('rulerChange', onChange);
    expect(preferences.ruler).toEqual({ enabled: false, linesVisible: false });
    preferences.setRuler({ enabled: true });
    expect(preferences.ruler).toEqual({ enabled: true, linesVisible: false });
    expect(onChange).toHaveBeenCalledOnce();
    preferences.setRuler({ enabled: true });
    expect(onChange).toHaveBeenCalledOnce();
    const saved = JSON.parse(JSON.stringify(preferences.getPreferences()));
    const restored = new UserPreferencesManager(saved);

    restored.setPreferences({ ruler: { enabled: true, linesVisible: true } });
    expect(restored.ruler).toEqual({ enabled: true, linesVisible: true });
    expect(preferences.ruler).toEqual({ enabled: true, linesVisible: false });
    restored.reset();
    expect(restored.ruler).toEqual({ enabled: false, linesVisible: true });
    expect(saved.ruler).toEqual({ enabled: true, linesVisible: false });
  });
});
