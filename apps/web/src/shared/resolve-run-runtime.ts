import type { AgentRuntimeModelSelection, RuntimeListResponse } from '@galacean/artis-app-protocol';

export type RunRuntimeSelection = {
  runtimeId: string;
  providerProfileId?: string;
  runtimeModelByRuntime: Record<string, AgentRuntimeModelSelection>;
}

export type ResolvedRunRuntime = {
  runtimeId: string;
  providerProfileId?: string;
  runtimeModel?: AgentRuntimeModelSelection;
}

export function resolveRunRuntime (selection: RunRuntimeSelection, runtimes: RuntimeListResponse['runtimes']): ResolvedRunRuntime {
  if (selection.runtimeId === 'openai') {
    return { runtimeId: selection.runtimeId, ...(selection.providerProfileId ? { providerProfileId: selection.providerProfileId } : {}) };
  }
  const runtime = runtimes.find(candidate => candidate.runtimeId === selection.runtimeId);
  const configured = selection.runtimeModelByRuntime[selection.runtimeId];
  const pendingCatalog = runtime?.modelsOnDemand && runtime.modelsSource !== 'live';
  const model = configured?.model && (pendingCatalog || runtime?.models?.some(option => option.id === configured.model)) ? configured.model : undefined;
  const selectedModel = runtime?.models?.find(option => option.id === model);
  const reasoningOptions = selectedModel?.reasoningOptions ?? runtime?.reasoningOptions;
  const reasoning = configured?.reasoning && ((pendingCatalog && !reasoningOptions) || reasoningOptions?.some(option => option.id === configured.reasoning)) ? configured.reasoning : undefined;
  const runtimeModel = model || reasoning ? { ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) } : undefined;

  return { runtimeId: selection.runtimeId, ...(runtimeModel ? { runtimeModel } : {}) };
}
