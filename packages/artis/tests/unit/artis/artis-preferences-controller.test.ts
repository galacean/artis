import { describe, expect, test, vi } from 'vitest';

import { ArtisPreferencesController } from '../../../src/artis/artis-preferences-controller';

describe('ArtisPreferencesController', () => {
  test('applies background and forwards all preference switches', () => {
    const calls = {
      background: vi.fn(),
      page: vi.fn(),
      asyncLoad: vi.fn(),
      screenshot: vi.fn(),
      ignoreNames: vi.fn(),
    };
    const host = {
      renderer: { background: { applyConfig: calls.background } },
      preferences: {
        page: { filterItemNames: [], ignoredInteractionNames: [] },
        setPage: calls.page,
        setAsyncLoad: calls.asyncLoad,
        setScreenshot: calls.screenshot,
      },
      selection: { setIgnoreNames: calls.ignoreNames },
    } as never;
    const controller = new ArtisPreferencesController(host);

    controller.setBackground({ type: 'color', color: '#102030' });
    controller.setGroupVisibleEnabled(true);
    controller.setStaticPreviewEnabled(true);
    controller.setStaticPreviewName('preview');
    controller.setAsyncEnabled(false);
    controller.setScreenShotEnabled(false);

    expect(calls.background).toHaveBeenCalledWith({ type: 'color', color: '#102030' });
    expect(calls.page).toHaveBeenNthCalledWith(1, { groupVisible: true });
    expect(calls.page).toHaveBeenNthCalledWith(2, { staticPreview: true });
    expect(calls.page).toHaveBeenNthCalledWith(3, { staticPreviewName: 'preview' });
    expect(calls.asyncLoad).toHaveBeenCalledWith({ enabled: false });
    expect(calls.screenshot).toHaveBeenCalledWith({ enabled: false });
  });

  test('deduplicates filter and ignored names and synchronizes selection', () => {
    const page = { filterItemNames: ['existing'], ignoredInteractionNames: ['locked'] };
    const setPage = vi.fn((patch: Record<string, unknown>) => Object.assign(page, patch));
    const setIgnoreNames = vi.fn();
    const host = {
      renderer: { background: { applyConfig: vi.fn() } },
      preferences: {
        page,
        setPage,
      },
      selection: { setIgnoreNames },
    } as never;
    const controller = new ArtisPreferencesController(host);

    controller.addFilterItemNames(['existing', 'new', 'new']);
    controller.addIgnoredInteractionNames('locked');
    controller.addIgnoredInteractionNames(['locked', 'hidden']);
    controller.syncIgnoreNamesToSelection();

    expect(setPage).toHaveBeenNthCalledWith(1, { filterItemNames: ['existing', 'new'] });
    expect(setPage).toHaveBeenNthCalledWith(2, { ignoredInteractionNames: ['locked'] });
    expect(setPage).toHaveBeenNthCalledWith(3, { ignoredInteractionNames: ['locked', 'hidden'] });
    expect(setIgnoreNames).toHaveBeenLastCalledWith(['locked', 'hidden']);
  });
});
