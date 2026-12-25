import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AgentRuntimeModelSelection, ProviderConnectionTestResponse, ProviderModelListResponse, ProviderProfileInput, ProviderProfileListResponse, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import { agentOptions, fallbackRuntime } from './runtime-options';
import { runtimeDiscoveryFor } from './runtime-discovery';

export type RuntimeSettingsState = {
  daemonOnline: boolean;
  providerProfileId?: string;
  providerProfiles: ProviderProfileListResponse['profiles'];
  runtimeId: string;
  runtimeModelByRuntime: Record<string, AgentRuntimeModelSelection>;
  runtimes: RuntimeListResponse['runtimes'];
  chooseProviderProfile: (profileId?: string) => void;
  chooseRuntime: (runtimeId: string) => void;
  chooseRuntimeModel: (runtimeId: string, selection: AgentRuntimeModelSelection) => void;
  getProviderModels: (profileId: string) => Promise<ProviderModelListResponse>;
  loadRuntimeModels: (runtimeId: string) => Promise<void>;
  refreshDaemon: () => Promise<void>;
  saveProviderProfile: (profile: ProviderProfileInput) => Promise<void>;
  deleteProviderProfile: (profileId: string) => Promise<void>;
  testProviderConnection: (profileId: string) => Promise<ProviderConnectionTestResponse>;
}

export function useRuntimeSettings (): RuntimeSettingsState {
  const [client] = useState(() => new AppClient());
  const [discovery] = useState(() => runtimeDiscoveryFor(client));
  const { daemonOnline, providerProfiles, runtimes, profilesReady } = useSyncExternalStore(discovery.subscribe, discovery.snapshot);
  const providerInitializedRef = useRef(false);
  const preferences = useRef(readBrowserPreferences()).current;
  const [runtimeId, setRuntimeId] = useState(preferences.runtimeId ?? '');
  const [providerProfileId, setProviderProfileId] = useState<string | undefined>(() => preferences.providerProfileByRuntime?.openai);
  const [runtimeModelByRuntime, setRuntimeModelByRuntime] = useState<Record<string, AgentRuntimeModelSelection>>(() => preferences.runtimeModelByRuntime ?? {});

  providerInitializedRef.current ||= Boolean(providerProfileId);

  const loadRuntimeModels = useCallback((id: string) => discovery.loadModels(id), [discovery]);
  const refreshDaemon = useCallback(() => discovery.refresh(true), [discovery]);

  useEffect(() => {
    void discovery.refresh();
  }, [discovery]);

  useEffect(() => {
    const fallback = fallbackRuntime(runtimes, runtimeId);

    if (fallback) {
      setRuntimeId(fallback.runtimeId);
      writeBrowserPreferences({ runtimeId: fallback.runtimeId });
    }
  }, [runtimes, runtimeId]);

  const chooseRuntime = (nextRuntimeId: string): void => {
    setRuntimeId(nextRuntimeId);
    writeBrowserPreferences({ runtimeId: nextRuntimeId });
  };
  const chooseRuntimeModel = (selectedRuntimeId: string, selection: AgentRuntimeModelSelection): void => {
    const next = selection.model || selection.reasoning
      ? { ...runtimeModelByRuntime, [selectedRuntimeId]: selection }
      : Object.fromEntries(Object.entries(runtimeModelByRuntime).filter(([id]) => id !== selectedRuntimeId));

    setRuntimeModelByRuntime(next);
    writeBrowserPreferences({ runtimeModelByRuntime: next });
  };
  const chooseProviderProfile = (profileId?: string): void => {
    providerInitializedRef.current = true;
    setProviderProfileId(profileId);
    const current = readBrowserPreferences();
    const next = { ...current.providerProfileByRuntime };

    if (profileId) {
      next.openai = profileId;
    } else {
      delete next.openai;
    }
    writeBrowserPreferences({ providerProfileByRuntime: next });
  };

  useEffect(() => {
    if (!daemonOnline || !profilesReady) {
      return;
    }
    if (providerProfileId && providerProfiles.some(profile => profile.id === providerProfileId && profile.apiKeyConfigured)) {
      return;
    }
    if (providerProfileId) {
      chooseProviderProfile(undefined);

      return;
    }
    if (providerInitializedRef.current) {
      return;
    }
    const first = providerProfiles.find(profile => profile.apiKeyConfigured)?.id;

    if (first) {
      chooseProviderProfile(first);
    }
  }, [daemonOnline, profilesReady, providerProfiles, providerProfileId]);

  // A remote-only service might still be connecting. Show its real identity
  // without persisting an unavailable runtime or enabling the send button.
  const visibleRuntime = runtimes.find(runtime => runtime.runtimeId === runtimeId)
    ?? agentOptions(runtimes)[0] ?? runtimes[0];

  return {
    daemonOnline,
    providerProfileId,
    providerProfiles,
    runtimeId: visibleRuntime?.runtimeId ?? runtimeId,
    runtimeModelByRuntime,
    runtimes,
    chooseProviderProfile,
    chooseRuntime,
    chooseRuntimeModel,
    getProviderModels: profileId => client.getProviderModels(profileId),
    loadRuntimeModels,
    refreshDaemon,
    saveProviderProfile: async profile => {
      await client.upsertProviderProfile(profile);
      await refreshDaemon();
    },
    deleteProviderProfile: async profileId => {
      await client.deleteProviderProfile(profileId);
      await refreshDaemon();
    },
    testProviderConnection: profileId => client.testProviderConnection(profileId),
  };
}
