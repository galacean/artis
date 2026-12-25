import type { AgentRuntimeAdapter, AppServerContext } from '@galacean/artis-app-server';
import type { HostToolRegistry } from '@galacean/artis-app-server/tools';
import { createOpenAIRuntime } from '@galacean/artis-app-server/runtime';
import { createCodexAppServerRuntime } from './codex/index.js';
import { createAgyRuntime } from './agy/index.js';

type RuntimeServices = Pick<AppServerContext, 'mediaService' | 'agentSessions' | 'toolTokens' | 'providerProfileStore' | 'canvases'>;

// Factories bind dependencies only. Discovery, execution and cancellation belong to each adapter.
const localAgents = [
  createCodexAppServerRuntime,
  createAgyRuntime,
];

export function createDaemonRuntimes (services: RuntimeServices, hostTools: () => HostToolRegistry | undefined): AgentRuntimeAdapter[] {
  const { mediaService, agentSessions, toolTokens, providerProfileStore, canvases } = services;
  const localServices = { mediaService, sessionStore: agentSessions, toolTokens, hostTools };

  return [
    createOpenAIRuntime({ mediaService, toolTokens, hostTools, providerProfileStore, canvasStore: canvases }),
    ...localAgents.map(create => create(localServices)),
  ];
}
