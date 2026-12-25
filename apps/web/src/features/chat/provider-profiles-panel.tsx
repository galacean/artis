import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AgentRuntimeModelSelection, ProviderModelOption, ProviderProfileInput, ProviderProfileSummary, RuntimeListResponse } from '@galacean/artis-app-protocol';
import {
  translate as t,
  formatNumber,
  localizedMessage,
  renderMessage,
  useDisplayMessage,
  useLocale,
} from '../../shared/i18n/react';
import type { DisplayMessage, StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ModalCloseButton } from '../../components/dialog';
import { FieldSelect } from '../../components/ui';
import { APIProviderIcon } from './api-provider-icon';
import {
  API_PROVIDER_PRESETS,
  DEFAULT_API_PROVIDER_PRESET,
  apiProviderPresetById,
  apiProviderPresetForProfile,
  normalizedAPIProviderBaseURL,
} from './api-provider-presets';
import type { APIProviderPresetId } from './api-provider-presets';
import { AgentIcon } from './agent-icon';
import { agentIcon, agentOptions, agentStatus } from '../settings/runtime-options';

type SettingsTab = 'api' | 'local'
type ProviderKind = 'custom' | APIProviderPresetId
type BusyAction = 'models' | 'refresh'

type ProviderProfilesPanelProps = {
  activeProfileId?: string;
  activeRuntimeId: string;
  daemonOnline: boolean;
  localRuntimeModels: Record<string, AgentRuntimeModelSelection>;
  profiles: ProviderProfileSummary[];
  runtimes: RuntimeListResponse['runtimes'];
  onClose: () => void;
  onLoadModels: (profileId: string) => Promise<ProviderModelOption[]>;
  onLocalRuntimeModelChange: (runtimeId: string, selection: AgentRuntimeModelSelection) => void;
  onLoadRuntimeModels?: (runtimeId: string) => Promise<void>;
  onRefreshRuntimes: () => Promise<void>;
  onRuntimeChange: (runtimeId: string) => void;
  onSave: (profile: ProviderProfileInput) => Promise<void>;
  onSelect: (profileId?: string) => void;
}
type ProviderProfilesContentProps = Omit<ProviderProfilesPanelProps, 'onClose'>

type ProfileDraft = {
  apiKey: string;
  baseUrl: string;
  displayName: string;
  id: string;
  maxTokens: string;
  model: string;
  presetId?: APIProviderPresetId;
}

type ModelLoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; count: number }
  | { status: 'error'; message: DisplayMessage }

function providerKindFromProfile (profile: ProviderProfileSummary): ProviderKind {
  return apiProviderPresetForProfile(profile)?.id ?? 'custom';
}

function nextProfileId (kind: ProviderKind, profiles: ProviderProfileSummary[]): string {
  const base = kind === 'custom' ? 'custom-provider' : `${kind}-default`;
  const used = new Set(profiles.map(profile => profile.id));

  if (!used.has(base)) {
    return base;
  }
  let suffix = 2;

  while (used.has(`${base}-${suffix}`)) {
    suffix += 1;
  }

  return `${base}-${suffix}`;
}

function newDraft (kind: ProviderKind, profiles: ProviderProfileSummary[]): ProfileDraft {
  if (kind === 'custom') {
    return {
      id: nextProfileId(kind, profiles),
      displayName: 'Custom Provider',
      baseUrl: '',
      maxTokens: '',
      model: '',
      apiKey: '',
    };
  }
  const preset = apiProviderPresetById(kind);

  if (!preset) {
    throw new Error(`Unknown API provider preset: ${kind}`);
  }

  return {
    id: nextProfileId(kind, profiles),
    displayName: preset.displayName,
    baseUrl: preset.baseUrl,
    maxTokens: '',
    model: '',
    presetId: preset.id,
    apiKey: '',
  };
}

function draftFromProfile (profile: ProviderProfileSummary): ProfileDraft {
  const preset = apiProviderPresetForProfile(profile);

  return {
    id: profile.id,
    displayName: profile.displayName,
    baseUrl: profile.baseUrl,
    maxTokens: profile.maxTokens === undefined ? '' : String(profile.maxTokens),
    model: profile.model,
    ...(preset ? { presetId: preset.id } : {}),
    apiKey: '',
  };
}

function missingField (label: StaticTranslationKey): DisplayMessage {
  return { render: () => t('chat:providerProfilesPanel.requiredField', { field: t(label) }) };
}

export function ProviderProfilesContent ({
  activeProfileId,
  activeRuntimeId,
  daemonOnline,
  localRuntimeModels,
  onLoadModels,
  onLocalRuntimeModelChange,
  onLoadRuntimeModels,
  onRefreshRuntimes,
  onRuntimeChange,
  onSave,
  onSelect,
  profiles,
  runtimes,
}: ProviderProfilesContentProps): React.JSX.Element {
  const locale = useLocale();
  const activeProfile = profiles.find(profile => profile.id === activeProfileId);
  const agents = agentOptions(runtimes);
  const initialLocalRuntimeId = activeRuntimeId !== 'openai' ? activeRuntimeId : (agents[0]?.runtimeId ?? '');
  const initialProviderKind = activeProfile ? providerKindFromProfile(activeProfile) : DEFAULT_API_PROVIDER_PRESET.id;
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => activeRuntimeId === 'openai' ? 'api' : 'local');
  const [selectedLocalRuntimeId, setSelectedLocalRuntimeId] = useState<string>(initialLocalRuntimeId);
  const [providerKind, setProviderKind] = useState<ProviderKind>(initialProviderKind);
  const [draft, setDraft] = useState<ProfileDraft>(() => activeProfile ? draftFromProfile(activeProfile) : newDraft(initialProviderKind, profiles));
  const [customModelEditing, setCustomModelEditing] = useState(false);
  const [showAPIKey, setShowAPIKey] = useState(false);
  const [formError, setFormError] = useDisplayMessage();
  const [models, setModels] = useState<ProviderModelOption[]>([]);
  const [modelLoadState, setModelLoadState] = useState<ModelLoadState>({ status: 'idle' });
  const [busy, setBusy] = useState<BusyAction>();
  const lastProfileIdRef = useRef(activeProfile?.id);
  const pendingDraftRef = useRef<ProfileDraft | undefined>(undefined);
  const pendingKindRef = useRef<ProviderKind | undefined>(undefined);
  const modelDiscoveryAttemptedRef = useRef(new Set<string>());
  const saveTailRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (activeRuntimeId !== 'openai') {
      setSelectedLocalRuntimeId(activeRuntimeId);
    }
  }, [activeRuntimeId]);

  useLayoutEffect(() => {
    const profileChanged = lastProfileIdRef.current !== activeProfile?.id;

    lastProfileIdRef.current = activeProfile?.id;
    if (activeProfile) {
      const nextKind = providerKindFromProfile(activeProfile);
      const activatingPendingProfile = profileChanged && pendingDraftRef.current?.id === activeProfile.id;

      if (pendingKindRef.current && pendingKindRef.current !== nextKind) {
        return;
      }
      pendingDraftRef.current = undefined;
      pendingKindRef.current = undefined;
      setProviderKind(nextKind);
      setDraft(previous => ({
        ...draftFromProfile(activeProfile),
        apiKey: previous.id === activeProfile.id ? previous.apiKey : '',
      }));
      if (profileChanged && !activatingPendingProfile) {
        setModels([]);
        setModelLoadState({ status: 'idle' });
        setCustomModelEditing(false);
        setShowAPIKey(false);
        setFormError(undefined);
      }

      return;
    }
    if (profileChanged) {
      const nextKind = pendingKindRef.current ?? DEFAULT_API_PROVIDER_PRESET.id;

      setProviderKind(nextKind);
      setDraft(pendingDraftRef.current ?? newDraft(nextKind, profiles));
      setModels([]);
      setModelLoadState({ status: 'idle' });
      setCustomModelEditing(false);
      setShowAPIKey(false);
      setFormError(undefined);
    }
  }, [activeProfile, profiles]);

  const update = (field: keyof ProfileDraft, value: string): ProfileDraft => {
    const next = { ...draft, [field]: value };

    setDraft(next);
    setFormError(undefined);

    return next;
  };

  const selectTab = (tab: SettingsTab): void => {
    setActiveTab(tab);
    if (tab === 'local') {
      const selectedRuntime = agents.find(runtime => runtime.runtimeId === selectedLocalRuntimeId && runtime.available);
      const runtime = selectedRuntime ?? agents.find(runtime => runtime.available);

      if (daemonOnline && runtime) {
        setSelectedLocalRuntimeId(runtime.runtimeId);
        onRuntimeChange(runtime.runtimeId);
      }
    } else if (tab === 'api' && activeProfile?.apiKeyConfigured) {
      onRuntimeChange('openai');
    }
  };

  const toProviderInput = (value: ProfileDraft, allowMissingModel = false): ProviderProfileInput | undefined => {
    if (!value.id.trim() || !value.displayName.trim() || !value.baseUrl.trim()) {
      setFormError(missingField('chat:providerProfilesPanel.baseURL'));

      return undefined;
    }
    if (!allowMissingModel && !value.model.trim()) {
      setFormError(missingField('canvas:canvasElementInfoPanel.model'));

      return undefined;
    }
    const maxTokens = value.maxTokens.trim() ? Number(value.maxTokens) : undefined;

    if (maxTokens !== undefined && (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 1_048_576)) {
      setFormError(localizedMessage('chat:providerProfilesPanel.tokenRange'));

      return undefined;
    }

    return {
      id: value.id.trim(),
      displayName: value.displayName.trim(),
      protocol: 'openai-compatible',
      baseUrl: value.baseUrl.trim(),
      model: value.model.trim(),
      ...(maxTokens === undefined ? {} : { maxTokens }),
      ...(value.presetId === undefined ? {} : { presetId: value.presetId }),
      ...(value.apiKey.trim() ? { apiKey: value.apiKey.trim() } : {}),
    };
  };

  const persistDraft = async (value = draft, requireAPIKey = false, discoverModels = true, credentialsConfigured = false): Promise<string | undefined> => {
    const allowMissingModel = providerKind !== 'custom' && Boolean(value.apiKey.trim());
    const input = toProviderInput(value, allowMissingModel);

    if (!input) {
      return undefined;
    }
    const savedProfile = profiles.find(profile => profile.id === input.id);

    if (requireAPIKey && !input.apiKey && !savedProfile?.apiKeyConfigured) {
      setFormError(missingField('chat:providerProfilesPanel.apiKey'));

      return undefined;
    }
    const save = saveTailRef.current.then(async () => {
      await onSave(input);
    });

    saveTailRef.current = save.catch(() => undefined);
    await save;
    const apiKeyConfigured = Boolean(input.apiKey) || credentialsConfigured || Boolean(savedProfile?.apiKeyConfigured);
    const runnable = apiKeyConfigured && Boolean(input.model);

    if (runnable) {
      onSelect(input.id);
    } else {
      pendingKindRef.current = providerKind;
      pendingDraftRef.current = value;
    }
    if (input.apiKey) {
      setDraft(previous => previous.id === input.id ? { ...previous, apiKey: '' } : previous);
    }
    setFormError(undefined);
    if (runnable) {
      onRuntimeChange('openai');
    }
    if (apiKeyConfigured && discoverModels && (input.apiKey || !modelDiscoveryAttemptedRef.current.has(input.id))) {
      modelDiscoveryAttemptedRef.current.add(input.id);
      void loadModels(input.id, { ...value, apiKey: '' });
    }

    return input.id;
  };

  const commitDraft = (value = draft): void => {
    void persistDraft(value).catch((error: unknown) => {
      setFormError(error instanceof Error ? error : localizedMessage('chat:providerProfilesPanel.saveFailed'));
    });
  };

  const loadModels = async (profileId: string, value = draft): Promise<void> => {
    setBusy('models');
    setModelLoadState({ status: 'loading' });
    try {
      const result = await onLoadModels(profileId);

      setModels(result);
      const selectedModel = result.some(model => model.id === value.model) ? value.model : result[0]?.id;

      if (selectedModel && selectedModel !== value.model) {
        const next = { ...value, model: selectedModel, apiKey: '' };

        setDraft(previous => previous.id === profileId ? next : previous);
        await persistDraft(next, false, false, true);
      }
      setModelLoadState(result.length > 0
        ? { status: 'success', count: result.length }
        : { status: 'error', message: localizedMessage('chat:providerProfilesPanel.noModels') });
    } catch (error) {
      setModelLoadState({ status: 'error', message: error instanceof Error ? error : localizedMessage('chat:providerProfilesPanel.loadFailed') });
    } finally {
      setBusy(undefined);
    }
  };

  useEffect(() => {
    if (activeTab !== 'api' || !activeProfile?.apiKeyConfigured || modelDiscoveryAttemptedRef.current.has(activeProfile.id)) {
      return;
    }
    modelDiscoveryAttemptedRef.current.add(activeProfile.id);
    void loadModels(activeProfile.id);
  }, [activeProfile?.apiKeyConfigured, activeProfile?.id, activeTab]);

  const selectProviderKind = (kind: ProviderKind): void => {
    // The user explicitly switched the provider preset. Invalidate any prior discovery-map
    // attempts so revisiting a previously-loaded provider still triggers a fresh fetch;
    // otherwise the per-profile Set kept across the panel lifetime would suppress the
    // load-models effect on every revisit while the visible list had already been cleared.
    modelDiscoveryAttemptedRef.current.clear();
    const savedProfile = profiles.find(profile => providerKindFromProfile(profile) === kind);
    const nextDraft = savedProfile ? draftFromProfile(savedProfile) : newDraft(kind, profiles);

    pendingDraftRef.current = nextDraft;
    pendingKindRef.current = kind;
    setProviderKind(kind);
    setModels([]);
    setModelLoadState({ status: 'idle' });
    setCustomModelEditing(false);
    setShowAPIKey(false);
    setFormError(undefined);
    if (savedProfile) {
      setDraft(nextDraft);
      onSelect(savedProfile.apiKeyConfigured ? savedProfile.id : undefined);
    } else {
      setDraft(nextDraft);
      onSelect(undefined);
    }
  };

  const refreshRuntimes = async (): Promise<void> => {
    setBusy('refresh');
    try {
      await onRefreshRuntimes();
    } finally {
      setBusy(undefined);
    }
  };

  const selectedPreset = providerKind === 'custom' ? undefined : apiProviderPresetById(providerKind);
  const draftProfile = profiles.find(profile => profile.id === draft.id);
  const hasAPIKey = Boolean(draft.apiKey.trim()) || Boolean(draftProfile?.apiKeyConfigured);
  const useCustomModelInput = providerKind === 'custom' || customModelEditing;
  const selectedAccountModel = models.some(model => model.id === draft.model) ? draft.model : '';
  const remoteAgents = agents.some(runtime => runtime.kind === 'remote-agent');
  const selectedLocalRuntime = agents.find(runtime => runtime.runtimeId === selectedLocalRuntimeId);

  useEffect(() => {
    if (activeTab === 'local' && selectedLocalRuntime?.available && selectedLocalRuntime.modelsOnDemand
      && !selectedLocalRuntime.detecting && !selectedLocalRuntime.models) {
      void onLoadRuntimeModels?.(selectedLocalRuntimeId);
    }
  }, [activeTab, onLoadRuntimeModels, selectedLocalRuntimeId, selectedLocalRuntime?.available, selectedLocalRuntime?.detecting, selectedLocalRuntime?.modelsOnDemand, selectedLocalRuntime?.models]);

  const selectedRemote = selectedLocalRuntime?.kind === 'remote-agent';
  const selectedLocalConfiguration = localRuntimeModels[selectedLocalRuntimeId] ?? {};
  const localModels = selectedLocalRuntime?.models?.slice() ?? [{ id: 'default', label: selectedRemote ? 'Default' : t('chat:providerProfilesPanel.cliDefault') }];
  const savedModel = selectedLocalConfiguration.model;

  if (savedModel && selectedLocalRuntime?.modelsOnDemand && selectedLocalRuntime.modelsSource !== 'live' && !localModels.some(model => model.id === savedModel)) {
    localModels.push({ id: savedModel, label: savedModel });
  }
  const localModelValue = localModels.some(model => model.id === selectedLocalConfiguration.model) ? selectedLocalConfiguration.model ?? 'default' : 'default';
  const localModel = localModels.find(model => model.id === localModelValue);
  const localReasoningOptions = localModel?.reasoningOptions ?? selectedLocalRuntime?.reasoningOptions ?? [];
  const localReasoningValue = localReasoningOptions.some(option => option.id === selectedLocalConfiguration.reasoning) ? selectedLocalConfiguration.reasoning ?? 'default' : 'default';
  const defaultReasoningLabel = localModel?.defaultReasoningId ? t('chat:providerProfilesPanel.defaultValue', { value: localModel.defaultReasoningId }) : selectedRemote ? 'Default' : t('chat:providerProfilesPanel.cliDefault');
  const maxTokensPlaceholder = selectedPreset?.maxTokensPlaceholder ?? 8_192;
  const getKeyURL = selectedPreset?.getKeyURL ?? DEFAULT_API_PROVIDER_PRESET.getKeyURL;
  const providerOptions: { id: ProviderKind; label: string }[] = [
    { id: 'custom', label: t('chat:providerProfilesPanel.customProvider') },
    ...API_PROVIDER_PRESETS.map(preset => ({ id: preset.id, label: preset.displayName })),
  ];
  const providerIsConfigured = (kind: ProviderKind): boolean => profiles.some(profile => providerKindFromProfile(profile) === kind && profile.apiKeyConfigured);

  return (
    <div className='settings-body'>
        <div className='settings-mode-tabs' role='tablist' aria-label={t('chat:providerProfilesPanel.providerType')}>
          <button id='settings-local-tab' type='button' role='tab' aria-controls='settings-local-panel' aria-selected={activeTab === 'local'} className={`settings-mode-tab${activeTab === 'local' ? ' is-active' : ''}`} onClick={() => {
            selectTab('local');
          }}>
            <Icon name={remoteAgents ? 'robot' : 'code'} />
            <span><strong>{remoteAgents ? 'Agents' : t('chat:providerProfilesPanel.localCLI')}</strong><small>{agents.length} {remoteAgents ? 'Agents' : t('chat:providerProfilesPanel.cli')}</small></span>
          </button>
          <button id='settings-api-tab' type='button' role='tab' aria-controls='settings-api-panel' aria-selected={activeTab === 'api'} className={`settings-mode-tab${activeTab === 'api' ? ' is-active' : ''}`} onClick={() => {
            selectTab('api');
          }}>
            <Icon name='cloud-server' />
            <span><strong>{t('chat:providerProfilesPanel.apiProviders')}</strong><small>{providerOptions.map(option => option.label).join(' · ')}</small></span>
          </button>
        </div>

        {activeTab === 'local'
          ? (
            <section id='settings-local-panel' role='tabpanel' aria-labelledby='settings-local-tab' className='settings-section'>
              <div className='settings-section-heading with-action'>
                <div>
                  <h3>{remoteAgents ? 'Agents' : t('chat:providerProfilesPanel.localCLI')}</h3>
                  {!remoteAgents && <p>{t('chat:providerProfilesPanel.useNativeCommandLineAgentDetectedBy')}</p>}
                </div>
                <button type='button' className='settings-icon-button' aria-label={t('chat:providerProfilesPanel.reDetection')} data-tooltip={t('chat:providerProfilesPanel.reDetection')} data-tooltip-pos='inline-start' disabled={busy !== undefined} onClick={() => { void refreshRuntimes(); }}>
                  {busy === 'refresh' ? <Icon name='spinner' size={16} /> : <Icon name='reload' size={16} />}
                </button>
              </div>

              <div className='local-cli-list'>
                {agents.map(runtime => {
                  const available = daemonOnline && runtime.available;
                  const active = activeRuntimeId === runtime.runtimeId && available;
                  const selected = selectedLocalRuntimeId === runtime.runtimeId;

                  return (
                    <button key={runtime.runtimeId} type='button' className={`local-cli-card${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}`} aria-pressed={selected} onClick={() => {
                      setSelectedLocalRuntimeId(runtime.runtimeId);
                      if (available) {
                        onRuntimeChange(runtime.runtimeId);
                      }
                    }}>
                      <AgentIcon icon={agentIcon(runtime)} className='local-cli-icon agent-provider-icon' />
                      <span className='local-cli-copy'>
                        <strong>{runtime.displayName}</strong>
                        <small>{agentStatus(runtime, daemonOnline)}</small>
                      </span>
                      <span className={`local-cli-state${available ? ' is-ready' : ''}`}>
                        {active ? <><Icon name='check' /> {t('chat:providerProfilesPanel.inUse')}</> : available ? t('chat:providerProfilesPanel.available') : runtime.detecting ? t('settings:aboutSettings.underDetection') : t('chat:providerProfilesPanel.notAvailable')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedLocalRuntime && !selectedRemote && <div className='local-cli-details'>
                <div><span>{t('chat:toolPresentation.command')}</span><code>{selectedLocalRuntime.command}</code></div>
                <div><span>{t('chat:providerProfilesPanel.version')}</span><strong>{selectedLocalRuntime?.version ?? t('chat:providerProfilesPanel.automaticallyDetectedByDaemon')}</strong></div>
              </div>}
              <div className='local-cli-configuration'>
                <label className='field-label' htmlFor='local-cli-model'>
                  <span className='field-label-title'>{t('canvas:canvasElementInfoPanel.model')}{selectedLocalRuntime?.modelsSource && <span className={`local-cli-source is-${selectedLocalRuntime.modelsSource}`}>{selectedLocalRuntime.modelsSource === 'live' ? t('chat:providerProfilesPanel.liveListFromCli') : t('chat:providerProfilesPanel.builtInFallbackList')}</span>}</span>
                  <FieldSelect id='local-cli-model' size='lg' ariaLabel={t('canvas:canvasElementInfoPanel.model')} value={localModelValue} options={localModels.map(model => ({ value: model.id, label: model.label }))} disabled={!selectedLocalRuntime?.available} onChange={value => {
                    onLocalRuntimeModelChange(selectedLocalRuntimeId, {
                      ...(value === 'default' ? {} : { model: value }),
                    });
                  }} />
                </label>
                <label className='field-label' htmlFor='local-cli-reasoning'>
                  <span className='field-label-title'>{t('chat:providerProfilesPanel.inferenceIntensity')}</span>
                  <FieldSelect id='local-cli-reasoning' size='lg' ariaLabel={t('chat:providerProfilesPanel.inferenceIntensity')} value={localReasoningValue} options={[{ value: 'default', label: defaultReasoningLabel }, ...localReasoningOptions.map(option => ({ value: option.id, label: option.label }))]} disabled={!selectedLocalRuntime?.available} onChange={value => {
                    onLocalRuntimeModelChange(selectedLocalRuntimeId, {
                      ...(localModelValue === 'default' ? {} : { model: localModelValue }),
                      ...(value === 'default' ? {} : { reasoning: value }),
                    });
                  }} />
                </label>
              </div>
              {selectedLocalRuntime?.available === false && selectedLocalRuntime.reason && <p className='settings-status'>{selectedLocalRuntime.reason}</p>}
            </section>
          )
          : activeTab === 'api' ? (
            <section id='settings-api-panel' role='tabpanel' aria-labelledby='settings-api-tab' className='settings-section settings-section-byok'>
              <div className='settings-byok-head'>
                <div className='settings-byok-title'>
                  <APIProviderIcon providerId={providerKind === 'custom' ? undefined : providerKind} fallback='server' className='settings-provider-icon' />
                  <h3>OpenAI API</h3>
                  <span className='settings-byok-info-wrap'>
                    <button type='button' className='settings-byok-info-button' aria-labelledby='settings-byok-info-tooltip'>
                      <Icon name='info-circle' />
                    </button>
                    <span id='settings-byok-info-tooltip' className='settings-byok-info-tooltip' role='tooltip'>{t('chat:providerProfilesPanel.byokHint')}</span>
                  </span>
                </div>
              </div>

              <div className='api-provider-picker' role='tablist' aria-label={t('chat:providerProfilesPanel.apiProviders')}>
                <div className='api-provider-picker-options'>
                  {providerOptions.map(option => {
                    const active = providerKind === option.id;
                    const configured = providerIsConfigured(option.id);

                    return <button key={option.id} type='button' role='tab' aria-selected={active} className={`api-provider-chip${active ? ' is-active' : ''}`} onClick={() => {
                      if (!active) {
                        selectProviderKind(option.id);
                      }
                    }} title={t('chat:mediaProvidersPanel.label', { value1: option.label, value2: configured ? t('chat:mediaProvidersPanel.configured') : t('chat:mediaProvidersPanel.notConfigured') })}>
                      <span className={`api-provider-chip-status${configured ? ' is-configured' : ''}`} aria-hidden='true' />
                      <span>{option.label}</span>
                    </button>;
                  })}
                </div>
              </div>

              <div className='settings-byok-form'>

                <label className='field-label settings-field-wide' htmlFor='provider-api-key'><span className='field-label-title'>{t('chat:providerProfilesPanel.apiKey')} <span className='field-required' aria-label={t('chat:providerProfilesPanel.required')}>*</span></span>
                  <span className='settings-byok-key-row'>
                    <span className='settings-byok-key-input-wrap'>
                      <input id='provider-api-key' aria-label={t('chat:providerProfilesPanel.apiKey')} type={showAPIKey ? 'text' : 'password'} value={draft.apiKey} onChange={event => update('apiKey', event.target.value)} onBlur={() => {
                        if (draft.apiKey.trim()) {
                          commitDraft();
                        }
                      }} placeholder={draftProfile?.apiKeyConfigured ? `••••••••••••••••${draftProfile.apiKeyTail ? `····${draftProfile.apiKeyTail}` : ''}` : t('chat:mediaProvidersPanel.enterApiKey')} autoComplete='off' />
                      <button type='button' className='settings-byok-key-toggle' title={showAPIKey ? t('chat:mediaProvidersPanel.hiddenKey') : t('chat:mediaProvidersPanel.displayKey')} aria-label={showAPIKey ? t('chat:mediaProvidersPanel.hiddenKey') : t('chat:mediaProvidersPanel.displayKey')} onMouseDown={event => {
                        event.preventDefault();
                      }} onClick={() => {
                        setShowAPIKey(value => !value);
                      }}>{showAPIKey ? <Icon name='eye-off' /> : <Icon name='eye' />}</button>
                    </span>
                    <a className='settings-byok-key-link' href={getKeyURL} target='_blank' rel='noreferrer'>{t('chat:providerProfilesPanel.getKey')}</a>
                  </span>
                  <span className='settings-byok-hint'>{t('chat:providerProfilesPanel.storedLocally')}</span>
                </label>

                <label className='field-label settings-field-wide' htmlFor='provider-base-url'><span className='field-label-title'>{t('chat:providerProfilesPanel.baseURL')} <span className='field-required' aria-label={t('chat:providerProfilesPanel.required')}>*</span></span>
                  <input id='provider-base-url' type='url' value={draft.baseUrl} onChange={event => {
                    const value = event.target.value;

                    if (selectedPreset && normalizedAPIProviderBaseURL(value) !== normalizedAPIProviderBaseURL(selectedPreset.baseUrl)) {
                      setProviderKind('custom');
                      setDraft(previous => ({ ...previous, baseUrl: value, displayName: 'Custom Provider', presetId: undefined }));
                      setModels([]);
                      setModelLoadState({ status: 'idle' });

                      return;
                    }
                    update('baseUrl', value);
                  }} onBlur={() => {
                    commitDraft();
                  }} spellCheck={false} />
                </label>

                <label className='field-label settings-field-wide' htmlFor='provider-max-tokens'>{t('chat:providerProfilesPanel.maxTokens')}
                  <input id='provider-max-tokens' type='number' min='1' max='1048576' step='1' placeholder={String(maxTokensPlaceholder)} value={draft.maxTokens} onChange={event => update('maxTokens', event.target.value)} onBlur={() => {
                    commitDraft();
                  }} />
                  <span className='settings-byok-hint'>{t('chat:providerProfilesPanel.maxTokensHint')}</span>
                </label>

                {useCustomModelInput
                  ? (
                    <label className='field-label settings-field-wide' htmlFor='provider-model'><span className='field-label-title'>{t('canvas:canvasElementInfoPanel.model')} <span className='field-required' aria-label={t('chat:providerProfilesPanel.required')}>*</span></span>
                      <input id='provider-model' value={draft.model} onChange={event => update('model', event.target.value)} onBlur={() => {
                        commitDraft();
                      }} placeholder={t('chat:providerProfilesPanel.enterModelID')} spellCheck={false} />
                    </label>
                  )
                  : (
                    <label className='field-label settings-field-wide' htmlFor='provider-model'><span className='field-label-title'>{t('canvas:canvasElementInfoPanel.model')} <span className='field-required' aria-label={t('chat:providerProfilesPanel.required')}>*</span></span>
                      <FieldSelect id='provider-model' size='lg' ariaLabel={t('canvas:canvasElementInfoPanel.model')} value={selectedAccountModel} placeholder={hasAPIKey ? t('chat:providerProfilesPanel.noModels') : t('chat:providerProfilesPanel.waitingModels')} options={[...models.map(model => ({ value: model.id, label: t('chat:providerProfilesPanel.accountModel', { model: model.label }) })), { value: '__custom__', label: t('chat:providerProfilesPanel.customModel') }]} disabled={models.length === 0} onChange={value => {
                        if (value === '__custom__') {
                          setCustomModelEditing(true);
                          setDraft(previous => ({ ...previous, model: '' }));

                          return;
                        }
                        const next = update('model', value);

                        commitDraft(next);
                      }} />
                    </label>
                  )}

                {modelLoadState.status === 'loading' && <span className='settings-byok-model-status' role='status'><Icon name='spinner' /> {t('chat:providerProfilesPanel.loadingModels')}</span>}
                {modelLoadState.status === 'success' && <span className='settings-byok-model-status is-success' role='status'>✓ {t('chat:providerProfilesPanel.loadedModels', { total: formatNumber(modelLoadState.count, locale) })}</span>}
                {modelLoadState.status === 'error' && <span className='settings-byok-model-status is-error' role='alert'>{renderMessage(modelLoadState.message)}</span>}
                {formError && <span className='settings-byok-model-status is-error' role='alert'>{formError}</span>}
              </div>
            </section>
          ) : null}
    </div>
  );
}

export function ProviderProfilesPanel (props: ProviderProfilesPanelProps): React.JSX.Element {
  useLocale();
  const { onClose, ...contentProps } = props;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);

  return (
    <div className='settings-backdrop' onMouseDown={event => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    }}>
      <section className='settings-panel' role='dialog' aria-modal='true' aria-labelledby='settings-dialog-title' onMouseDown={event => {
        event.stopPropagation();
      }}>
        <header className='settings-header'>
          <div>
            <p className='settings-eyebrow'>{t('app:workspace.setting')}</p>
            <div className='settings-heading-line'>
              <h2 id='settings-dialog-title'>{t('chat:providerProfilesPanel.modelAndProvider')}</h2>
              <p>{t('chat:providerProfilesPanel.selectNativeCliOrConfigureApiProvider')}</p>
            </div>
          </div>
          <ModalCloseButton onClose={onClose} ariaLabel={t('chat:providerProfilesPanel.closeSettings')} autoFocus />
        </header>
        <ProviderProfilesContent {...contentProps} />
      </section>
    </div>
  );
}
