// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Plugins, empty } from '../../shared/plugins';
import { PluginReview } from './plugin-review';
import type { ReviewedPackage } from '../code-workspace/plugin-package';

const source: ReviewedPackage = {
  fingerprint: 'a'.repeat(64),
  pkg: { apiVersion: 1, name: 'Review', id: 'demo', version: '1', description: 'Example',
    contributes: { skills: [{ id: 'notes', description: 'Notes', instructions: 'Summarize notes' }], renderers: [] } },
};

it('retains the reviewed identity and retries only activation after a partial failure', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  const install = vi.fn();
  const activate = vi.fn().mockRejectedValueOnce(new Error('Workspace busy')).mockResolvedValueOnce(undefined);
  const close = vi.fn();

  function Harness() {
    const [catalog, setCatalog] = useState(empty);

    return <Plugins.Provider value={{
      catalog, setEnabled: activate, installPlugin: async pkg => {
        install(pkg);
        setCatalog({ ...empty, installed: [{
          id: 'user-demo', version: '1', label: 'Review', apiVersion: 1, views: [],
          userPackage: { fingerprint: source.fingerprint, renderers: [] },
        }] });
      },
    }}>
      <PluginReview source={source} close={close} />
    </Plugins.Provider>;
  }

  const confirm = () => document.querySelector<HTMLButtonElement>('.plugin-review .primary-button')!.click();

  try {
    await act(async () => root.render(<Harness />));
    expect(install).not.toHaveBeenCalled();
    expect(document.querySelector('.skill-package-review')!.textContent).toBe('Summarize notes');
    await act(async () => { confirm(); confirm(); });
    expect(install).toHaveBeenCalledExactlyOnceWith(source.pkg);
    expect(activate).toHaveBeenCalledExactlyOnceWith('user-demo', true, source.fingerprint);
    expect(document.querySelector('[role=alert]')!.textContent).toContain('Workspace busy');
    expect(close).not.toHaveBeenCalled();
    await act(async () => confirm());
    expect(install).toHaveBeenCalledOnce();
    expect(activate).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
