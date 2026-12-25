import type { ProviderProfileSummary, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { useRef, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { AgentIcon } from '../chat/agent-icon';
import { APIProviderIcon } from '../chat/api-provider-icon';
import { apiProviderPresetForProfile } from '../chat/api-provider-presets';
import { agentIcon, agentOptions, agentStatus } from '../settings/runtime-options';
import { useUIDismissible } from '../../components/ui';

type ExecutionAvatarMenuProps = {
  activeProfileId?: string;
  daemonOnline: boolean;
  profiles: ProviderProfileSummary[];
  runtimeId: string;
  runtimes: RuntimeListResponse['runtimes'];
  onOpenSettings: () => void;
  onProviderProfileChange: (profileId?: string) => void;
  onRefreshRuntimes: () => Promise<void>;
  onRuntimeChange: (runtimeId: string) => void;
}

function safeHost (value: string): string {
  try {
    return new URL(value).host;
  } catch {
    return value;
  }
}

function providerLabel (profile: ProviderProfileSummary): string {
  return profile.presetId ?? 'Custom Provider';
}

export function ExecutionAvatarMenu ({ activeProfileId, daemonOnline, onOpenSettings, onProviderProfileChange, onRefreshRuntimes, onRuntimeChange, profiles, runtimeId, runtimes }: ExecutionAvatarMenuProps): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openai = runtimes.find(runtime => runtime.runtimeId === 'openai');
  const agents = agentOptions(runtimes);
  const remoteAgents = agents.some(runtime => runtime.kind === 'remote-agent');
  const activeAgent = agents.find(agent => agent.runtimeId === runtimeId);
  const availableAgents = agents.filter(agent => daemonOnline && agent.available);
  const agentLabel = activeAgent?.displayName ?? (runtimeId || 'Agent');
  const configuredProfiles = profiles.filter(profile => profile.apiKeyConfigured);
  const activeProfile = configuredProfiles.find(profile => profile.id === activeProfileId);
  const activeProviderId = apiProviderPresetForProfile(activeProfile)?.id;
  const apiActive = runtimeId === 'openai';
  const executionLabel = apiActive ? activeProfile?.displayName ?? 'API Providers' : agentLabel;

  useUIDismissible({ open, onDismiss: () => setOpen(false), insideRefs: [menuRef, triggerRef], outsideEvent: 'mousedown', outsideCapture: false, escapeCapture: false, preventEscapeDefault: false, returnFocusRef: triggerRef });

  const toggleOpen = (): void => {
    setOpen(current => !current);
  };
  const openSettings = (): void => {
    setOpen(false);
    onOpenSettings();
  };
  const useAgents = (): void => {
    const agent = availableAgents.find(option => option.runtimeId === runtimeId) ?? availableAgents[0];

    if (!agent) {
      openSettings();

      return;
    }
    onRuntimeChange(agent.runtimeId);
  };
  const useAPIProviders = (): void => {
    const profile = activeProfile ?? configuredProfiles[0];

    if (!profile) {
      openSettings();

      return;
    }
    onProviderProfileChange(profile.id);
    onRuntimeChange('openai');
  };
  const selectProfile = (profileId: string): void => {
    onProviderProfileChange(profileId);
    onRuntimeChange('openai');
    setOpen(false);
  };
  const refreshRuntimes = async (): Promise<void> => {
    setRefreshing(true);
    try {
      await onRefreshRuntimes();
    } finally {
      setRefreshing(false);
    }
  };

  const currentModeLabel = apiActive ? 'API Providers' : agentLabel;
  const currentModeDetail = apiActive
    ? activeProfile ? `${activeProfile.displayName} · ${safeHost(activeProfile.baseUrl)}` : t('composer:executionMenu.apiProviderNotSelected')
    : activeAgent ? agentStatus(activeAgent, daemonOnline) : t('composer:executionMenu.notReady');

  return (
    <div className='composer-avatar-menu'>
      <button ref={triggerRef} type='button' className={`avatar-agent-trigger${open ? ' is-active' : ''}`} onClick={toggleOpen} aria-haspopup='dialog' aria-expanded={open} aria-label={t('composer:executionMenu.selectExecutionMode', { value1: executionLabel })} data-tooltip={t('composer:executionMenu.selectExecutionMode', { value1: executionLabel })} data-tooltip-pos='top'>
        {apiActive ? <APIProviderIcon providerId={activeProviderId} fallback={activeProviderId ? 'server' : 'api'} className='provider-trigger-icon' /> : <AgentIcon icon={agentIcon(activeAgent)} className='agent-trigger-icon' />}
        <span className='avatar-trigger-more' aria-hidden='true' />
      </button>
      {open && <div ref={menuRef} className='avatar-popover' role='dialog' aria-label={t('composer:executionMenu.selectExecutionMode2')}>
        <div className='avatar-popover-head'><strong>{currentModeLabel}</strong><span>{currentModeDetail}</span></div>
        <button type='button' className={`avatar-item${!apiActive ? ' is-active' : ''}`} aria-current={!apiActive ? 'true' : undefined} onClick={useAgents}>
          <span className='avatar-item-icon'><Icon name={remoteAgents ? 'robot' : 'code'} /></span><span>{remoteAgents ? 'Agents' : t('composer:executionMenu.usingLocalCli')}</span>
          <span className='avatar-item-meta'>{!apiActive ? t('chat:providerProfilesPanel.inUse') : availableAgents.length > 0 ? t('composer:executionMenu.available', { value1: availableAgents.length }) : t('composer:executionMenu.notReady2')}</span>
          {!apiActive && <Icon name='check' className='avatar-item-check' />}
        </button>
        <button type='button' className={`avatar-item${apiActive ? ' is-active' : ''}`} aria-current={apiActive ? 'true' : undefined} onClick={useAPIProviders}>
          <span className='avatar-item-icon'><Icon name='cloud-server' /></span><span>{t('composer:executionMenu.usingApiProviders')}</span>
          <span className='avatar-item-meta'>{apiActive ? t('chat:providerProfilesPanel.inUse') : configuredProfiles.length > 0 ? t('composer:executionMenu.configurations', { value1: configuredProfiles.length }) : t('composer:executionMenu.notConfigured')}</span>
          {apiActive && <Icon name='check' className='avatar-item-check' />}
        </button>
        {!apiActive ? <>
          <div className='avatar-section-label'>{remoteAgents ? 'Agents' : t('chat:providerProfilesPanel.localCLI')}</div>
          {agents.map(runtime => {
            const selected = runtime.runtimeId === runtimeId;

            return <button key={runtime.runtimeId} type='button' className={`avatar-item avatar-runtime-item${selected ? ' is-active' : ''}`} disabled={!daemonOnline || !runtime.available} aria-current={selected ? 'true' : undefined} onClick={() => onRuntimeChange(runtime.runtimeId)}>
              <AgentIcon icon={agentIcon(runtime)} className='avatar-item-icon avatar-provider-icon agent-provider-icon' />
              <span className='avatar-profile-copy'><strong>{runtime.displayName}</strong><small>{agentStatus(runtime, daemonOnline)}</small></span>
              {selected && <Icon name='check' className='avatar-item-check' />}
            </button>;
          })}
          <button type='button' className='avatar-item' disabled={refreshing} onClick={() => { void refreshRuntimes(); }}>
            <span className='avatar-item-icon'>{refreshing ? <Icon name='spinner' /> : <Icon name='reload' />}</span><span>{t('chat:providerProfilesPanel.reDetection')}</span>
          </button>
        </> : <>
          <div className='avatar-section-label'>API Provider</div>
          {configuredProfiles.map(profile => {
            const selected = profile.id === activeProfileId;
            const providerId = apiProviderPresetForProfile(profile)?.id;

            return <button key={profile.id} type='button' className={`avatar-item avatar-runtime-item${selected ? ' is-active' : ''}`} disabled={!openai?.available} aria-current={selected ? 'true' : undefined} onClick={() => selectProfile(profile.id)}>
              <APIProviderIcon providerId={providerId} className='avatar-item-icon avatar-provider-icon' />
              <span className='avatar-profile-copy'><strong>{profile.displayName}</strong><small>{providerLabel(profile)} · {profile.model}</small></span>
              {selected && <Icon name='check' className='avatar-item-check' />}
            </button>;
          })}
          {configuredProfiles.length === 0 && <button type='button' className='avatar-empty-item' onClick={openSettings}>{t('composer:executionMenu.configureApiProvider')}</button>}
        </>}
        <div className='avatar-divider' />
        <button type='button' className='avatar-item' onClick={openSettings}><span className='avatar-item-icon'><Icon name='settings' /></span><span>{t('chat:providerProfilesPanel.modelAndProvider')}</span></button>
      </div>}
    </div>
  );
}
