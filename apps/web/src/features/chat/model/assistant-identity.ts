import type { ChatMessageRecord, ProviderProfileSummary, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { productConfig } from 'virtual:product-config';
import { agentIcon } from '../../settings/runtime-options';
import { lastRuntimeIdentity } from '../../settings/runtime-identity';

export type AssistantIdentity = {
  displayName: string;
  icon: ReturnType<typeof agentIcon> | 'provider' | 'brand';
  providerId?: string;
}

export function resolveAssistantIdentity (message: ChatMessageRecord, profiles: ProviderProfileSummary[], runtimes: RuntimeListResponse['runtimes']): AssistantIdentity {
  if (message.providerProfileId) {
    const profile = profiles.find(candidate => candidate.id === message.providerProfileId);

    if (profile) {
      return { displayName: profile.displayName, icon: 'provider', providerId: profile.presetId };
    }
  }
  if (message.runtimeId) {
    const runtime = runtimes.find(candidate => candidate.runtimeId === message.runtimeId) ?? lastRuntimeIdentity(message.runtimeId);

    return { displayName: runtime?.displayName ?? message.runtimeId, icon: agentIcon(runtime) };
  }

  return { displayName: productConfig.brand.name, icon: 'brand' };
}
