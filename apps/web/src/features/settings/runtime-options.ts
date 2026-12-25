import type { RuntimeListResponse } from '@galacean/artis-app-protocol';
import { translate as t } from '../../shared/i18n/react';

type Runtime = RuntimeListResponse['runtimes'][number];

export function agentOptions (runtimes: Runtime[]) {
  return runtimes.filter(runtime => runtime.kind !== 'api' && runtime.runtimeId !== 'openai')
    .sort((a, b) => (a.priority ?? Number.MAX_SAFE_INTEGER) - (b.priority ?? Number.MAX_SAFE_INTEGER))
    .map(runtime => ({ ...runtime, command: runtime.command ?? runtime.runtimeId }));
}

/** Keep the user's choice while it is being checked. Never race CLI discovery against a paid provider. */
export function fallbackRuntime (runtimes: Runtime[], selectedId: string): Runtime | undefined {
  const selected = runtimes.find(runtime => runtime.runtimeId === selectedId);

  if (selected?.available || selected?.detecting) { return undefined; }
  for (const agent of agentOptions(runtimes)) {
    if (agent.available) { return agent; }
    if (agent.detecting) { return undefined; }
  }

  return runtimes.find(runtime => runtime.runtimeId === 'openai' && runtime.available);
}

type AgentImage = `data:image/${string}` | `https://${string}`

export function agentIcon (runtime?: Pick<Runtime, 'kind' | 'icon'>): 'remote' | 'agent' | AgentImage {
  const icon = runtime?.icon;

  if (typeof icon === 'string' && icon.length <= 65536) {
    if (/^data:image\/(?:svg\+xml|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(icon)) {
      return icon as AgentImage;
    }
    try {
      const url = new URL(icon);

      if (url.protocol === 'https:' && url.username === '' && url.password === '') {
        return url.href as AgentImage;
      }
    } catch { /* An invalid descriptor uses the same generic icon as a missing one. */ }
  }

  return runtime?.kind === 'remote-agent' ? 'remote' : 'agent';
}

export function agentStatus (runtime: Runtime, online: boolean): string {
  if (!online) { return t('chat:providerProfilesPanel.localDaemonIsNotConnected'); }
  if (runtime.available) {
    return runtime.kind === 'remote-agent' ? t('chat:providerProfilesPanel.available') : t('chat:providerProfilesPanel.installedAndAvailable');
  }
  if (runtime.detecting) { return t('settings:aboutSettings.underDetection'); }
  if (runtime.kind === 'remote-agent') { return t('chat:providerProfilesPanel.notAvailable'); }

  return runtime.version ? `${t('chat:providerProfilesPanel.version')} ${runtime.version}` : t('chat:providerProfilesPanel.noAvailableCommandsDetected');
}
