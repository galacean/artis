// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { uiDesign, mediaGeneration, slides } from '@galacean/artis-plugins/web';
import { Plugins, empty } from '../../shared/plugins';
import { composerCatalog } from '../composer/task-types';
import { PluginSettings } from './plugin-settings';

describe('service plugins', () => {
  it('contributes only declared modes and filters examples by the active service catalog', () => {
    const enabled = [slides, mediaGeneration];
    const taskTypes = composerCatalog({ ...empty, enabled });

    expect(taskTypes.modes.map(mode => mode.id)).toEqual(['agent']);
    expect(taskTypes.examples).toHaveLength(2);
    expect(taskTypes.find('ui-design').id).toBe('agent');
    expect(composerCatalog({ ...empty, enabled: [slides] }).examples).toEqual([]);
    expect(composerCatalog({ ...empty, enabled: [...enabled, uiDesign] }).modes.map(mode => mode.id)).toEqual(['agent', 'ui-design']);
    expect(composerCatalog({ ...empty, enabled: [{ ...uiDesign, version: '2.0.0' }] }).modes.map(mode => mode.id)).toEqual(['agent']);
  });

  it('shows actual service state even for a mismatched web version and unlocks after a failed save', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const nextDesign = { ...uiDesign, version: '2.0.0' };
    const catalog = { revision: 1, installed: [nextDesign, mediaGeneration], enabled: [nextDesign] };
    const change = Promise.withResolvers<void>();
    const setEnabled = vi.fn(() => change.promise);

    act(() => root.render(<Plugins.Provider value={{ catalog, setEnabled }}><PluginSettings /></Plugins.Provider>));
    const [design, media] = host.querySelectorAll<HTMLButtonElement>('[role="switch"]');

    expect(design.getAttribute('aria-checked')).toBe('true');
    expect(media.getAttribute('aria-checked')).toBe('false');
    act(() => media.click());
    expect(setEnabled).toHaveBeenCalledExactlyOnceWith(mediaGeneration.id, true);
    expect(media.disabled).toBe(true);
    expect(design.disabled).toBe(true);
    await act(async () => { change.reject(new Error('Service unavailable')); });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Service unavailable');
    expect(media.disabled).toBe(false);
    expect(media.getAttribute('aria-checked')).toBe('false');
    act(() => root.unmount());
  });
});
