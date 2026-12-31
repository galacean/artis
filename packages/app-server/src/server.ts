import { httpOrigin, LOOPBACK, parseResourceReference, serviceBaseURL } from '@galacean/artis-app-protocol';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { WorkspaceProvider } from '@galacean/artis-workspace/node';
import { RendererChecks } from './renderer-checks.js';
import { extensionPackageTool } from './extension-packages.js';
import { PublishedViews } from './published-views.js';
import { PluginHost } from './plugin-host.js';
import type { ServerPlugin } from './plugin-host.js';
import { ALL_TOOL_SCOPES, toolTokenLifetime } from './security/tool-token-store.js';
import { createAppHTTPHandler } from './http/app.js';
import { RuntimeRegistry } from './runtimes/registry.js';
import { JSONProviderProfileStore } from './providers/provider-profile-store.js';
import type { ProviderProfileStore } from './providers/provider-profile-store.js';
import { OpenAICompatibleProviderService } from './providers/openai-compatible-provider-service.js';
import { RunDirectoryStore } from './runs/run-store.js';
import type { RunStore } from './runs/run-store.js';
import { RunService } from './runs/run-service.js';
import type { RunServiceOptions } from './runs/run-service.js';
import { AgentDatabase } from './storage/database.js';
import { ProjectStore } from './storage/project-store.js';
import { ConversationStore } from './storage/conversation-store.js';
import { MessageStore } from './storage/message-store.js';
import { WorkspaceCanvasStore } from './storage/workspace-canvas-store.js';
import { resolveAgentDataDirectory } from './storage/data-directory.js';
import { AgentSessionStore } from './storage/agent-session-store.js';
import { MediaTaskStore } from './storage/media-task-store.js';
import { MediaConfigStore } from './media/media-config-store.js';
import { MediaOutputStore } from './media/media-output-store.js';
import { MediaService } from './media/media-service.js';
import { ToolTokenStore } from './security/tool-token-store.js';
import { DaemonDirectoryLock } from './storage/daemon-directory-lock.js';
import { CreativeSessionService } from './creative/creative-session-service.js';
import { WorkspaceProjectHost } from './workspaces/project-host.js';
import type { HostToolRegistry } from './runtimes/host-tool-registry.js';
import { loadBuiltInSkills } from './skills/built-in-skills.js';
import type { BuiltInSkillCatalog } from './skills/built-in-skills.js';
import { ExampleImporter } from './examples/importer.js';
import { ExampleLibrary } from './examples/library.js';
import { ExampleSource } from './examples/source.js';
import type { AgentRuntimeAdapter } from './runtimes/types.js';

/** The service starts by passing shared databases, workspaces, and media to the configure. */
export type AppServerContext = {
  toolTokens: ToolTokenStore;
  database: AgentDatabase;
  canvases: WorkspaceCanvasStore;
  agentSessions: AgentSessionStore;
  workspaces: WorkspaceProjectHost;
  mediaService: MediaService;
  providerProfileStore: ProviderProfileStore;
  /** Directory storing service data; prevent multiple instances from writing concurrently. */
  dataDirectory: string;
};
/** Hosts registered in the `configure` process provide runtime and optional workspace services. */
export type AppServerAdapters = {
  runtimes: AgentRuntimeAdapter[];
  workspaceProviders?: Record<string, WorkspaceProvider>;
};

/** Configure access control, listen address, persistent directory, and runtime extensions for the service. */
export type AppServerOptions = {
  plugins?: ServerPlugin[];
  /** Provide an HTTP access control middleware that hosts check the caller's and their project's access permissions. */
  accessPolicy(context: { toolTokens: ToolTokenStore }): import('express').RequestHandler;
  /** Create runtime and workspace providers before starting to listen, returning asynchronously. */
  configure?(context: AppServerContext): AppServerAdapters | Promise<AppServerAdapters>;
  defaultWorkspaceProvider?: string;
  /** Idle runtime garbage collection wait time, in milliseconds. Defaults to 15 minutes, set to 0 to disable. */
  workspaceIdleMs?: number;
  /** Maximum tool access per run, in milliseconds. Defaults to two hours, including time before recovery. */
  toolTokenTtlMs?: number;
  /** Hosts can be set to false when showing an empty project guide on their own. */
  welcomeProjects?: boolean;
  /** A trusted example directory address; if not provided, read from `ARTIS_EXAMPLES_CATALOG_URL`. If not configured, use the built-in example. */
  examplesCatalogUrl?: string;
  publicURL?: string;
  /** The service listens on the default address 127.0.0.1. */
  host?: string;
  agentHost?: string;
  maxRequestBodyBytes?: number;
  diagnostics?: boolean;
  /** Listen on the specified port, defaulting to 0 to be allocated by the system. */
  port?: number;
  providerProfileStore?: ProviderProfileStore;
  providerProfileService?: OpenAICompatibleProviderService;
  runStore?: RunStore;
  runServiceOptions?: RunServiceOptions;
  runtimeRegistry?: RuntimeRegistry;
  database?: AgentDatabase;
  dataDirectory?: string;
  /** Use the created host service to register a tool that is callable at runtime (the `RunService` has not yet executed `initialize()`). */
  configureHostTools?(context: { runs: RunService; canvases: WorkspaceCanvasStore; creative: CreativeSessionService; skills: BuiltInSkillCatalog }): HostToolRegistry | undefined;

}

/** After starting, the service address and the closing interface. Please wait for the `close()` method to complete before exiting. */
export type AppServer = {
  url: string;
  agentUrl: string;
  /** Stop the service and release instance resources to wait for cleanup before restarting. */
  close (): Promise<void>;
}

async function closeServer (server: Server): Promise<void> {
  const closed = new Promise<void>((resolve, reject) => {
    server.close(error => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });

  server.closeAllConnections();
  await closed;
}

/** Start an HTTP service and return the access address and close function. By default, bind to the localhost loopback address, and the system assigns the port. */
export async function startAppServer(options: AppServerOptions): Promise<AppServer> {
  const configured = process.env.ARTIS_TOOL_TOKEN_TTL_MS;
  const toolTokenTtlMs = toolTokenLifetime(options.toolTokenTtlMs ?? (configured === undefined ? undefined : Number(configured)));
  const dataDirectory = options.dataDirectory ?? resolveAgentDataDirectory();
  const directoryLock = await DaemonDirectoryLock.acquire(dataDirectory);
  const database = options.database ?? new AgentDatabase(dataDirectory);

  try {
    return await startAppServerWithLock({ ...options, toolTokenTtlMs }, dataDirectory, directoryLock, database);
  } catch (error) {
    try {
      database.close();
    } finally {
      await directoryLock.release();
    }
    throw error;
  }
}

async function startAppServerWithLock(options: AppServerOptions, dataDirectory: string, directoryLock: DaemonDirectoryLock, database: AgentDatabase): Promise<AppServer> {
  await database.initialize();
  const projects = new ProjectStore(database);
  const conversations = new ConversationStore(database);
  const runStore = options.runStore ?? new RunDirectoryStore(dataDirectory);
  const messages = new MessageStore(database, runId => runStore.replayEvents(runId, 0));
  const agentSessions = new AgentSessionStore(database);
  const canvases = new WorkspaceCanvasStore(database);
  const codeWorkspaces = new WorkspaceProjectHost(database, canvases, dataDirectory, options.defaultWorkspaceProvider, options.workspaceIdleMs);
  const examples = options.welcomeProjects === false ? undefined : new ExampleLibrary(database, new ExampleImporter(
    projects, canvases, codeWorkspaces, new ExampleSource(dataDirectory,
      options.examplesCatalogUrl ?? process.env.ARTIS_EXAMPLES_CATALOG_URL),
  ));
  const mediaResources = {
    save: (projectId: string, bytes: Buffer, mimeType: string, fileName: string, origin: string, owner?: string) => codeWorkspaces.importResource(projectId, bytes, mimeType, fileName, origin, owner),
    release: (projectId: string, reference: string, owner: string) => codeWorkspaces.releaseResource(projectId, reference, owner),
    open: async (projectId: string, reference: string) => {
      const resource = codeWorkspaces.resource(projectId, parseResourceReference(reference)?.hash ?? '');

      return { path: resource.path, mimeType: resource.mediaType, size: resource.size };
    },
    read: async (projectId: string, reference: string) => {
      const hash = parseResourceReference(reference)?.hash ?? ''; const resource = codeWorkspaces.resource(projectId, hash);

      return { bytes: await codeWorkspaces.objects.read(hash), mimeType: resource.mediaType };
    },
  };
  const mediaService = new MediaService(new MediaTaskStore(database, dataDirectory), new MediaConfigStore(dataDirectory), new MediaOutputStore(mediaResources));

  await mediaService.initialize();
  const plugins = new PluginHost();
  const creativeSessions = new CreativeSessionService(database, (sessionId, briefVersion) => {
    mediaService.cancelCreativeExecution(sessionId, briefVersion);
  });
  const toolTokens = new ToolTokenStore((runId, scopes) => plugins.restrict(runId, scopes));
  // Adapters receive the host callback URL only after the listener has a port.
  const agentDaemonURLRef: { current: string } = { current: '' };
  const providerProfileStore = options.providerProfileStore ?? new JSONProviderProfileStore(dataDirectory);

  await providerProfileStore.initialize();
  const providerProfileService = options.providerProfileService ?? new OpenAICompatibleProviderService(providerProfileStore);
  const adapters = await options.configure?.({ toolTokens, database, canvases, agentSessions, workspaces: codeWorkspaces, mediaService, providerProfileStore, dataDirectory });

  for (const [name, provider] of Object.entries(adapters?.workspaceProviders ?? {})) {
    codeWorkspaces.registerProvider(name, provider);
  }
  const runtimeRegistry = options.runtimeRegistry ?? new RuntimeRegistry(adapters?.runtimes ?? []);
  const runService = new RunService(runStore, runtimeRegistry, {
    ...options.runServiceOptions,
    messageStore: messages,
    canvasStore: canvases,
    codeWorkspaces,
    mediaService,
    plugins,
    toolTokenTtlMs: options.toolTokenTtlMs,
    createToolEnvironment: (runId, projectId, conversationId, remainingMs) => {
      const { token } = toolTokens.mint(runId, projectId, remainingMs, conversationId, plugins.scopes(runId, ALL_TOOL_SCOPES));

      return {
        ARTIS_PROJECT_Id: projectId,
        ARTIS_RUN_Id: runId,
        ARTIS_TOOL_TOKEN: token,
        ...(agentDaemonURLRef.current ? { ARTIS_DAEMON_URL: agentDaemonURLRef.current } : {}),
      };
    },
    revokeToolAccess: runId => {
      toolTokens.revokeRun(runId);
    },
    findCreativeExecutionContext: (projectId, conversationId) => creativeSessions.findCreativeExecutionContext(projectId, conversationId),
    completeCreativeExecution: (context, state) => creativeSessions.completeExecution(context, state),
    cancelCreativeConversation: (projectId, conversationId) => creativeSessions.cancelConversation(projectId, conversationId),
  });

  const skills = await loadBuiltInSkills();
  const hostTools = options.configureHostTools?.({ runs: runService, canvases, creative: creativeSessions, skills });

  const checks = new RendererChecks(plugins.router);

  hostTools?.register(extensionPackageTool({ runs: runService, workspaces: codeWorkspaces, checks }));
  await plugins.initialize(options.plugins ?? [], { database, views: new PublishedViews(database, codeWorkspaces.objects), workspaces: codeWorkspaces, media: mediaService, creative: creativeSessions, runs: runService }, hostTools, skills);
  codeWorkspaces.plugins = plugins;
  const app = createAppHTTPHandler({
    codeWorkspaces,
    accessPolicy: options.accessPolicy({ toolTokens }),
    maxRequestBodyBytes: options.maxRequestBodyBytes,
    diagnostics: options.diagnostics,
    providerProfileService,
    providerProfileStore,
    runtimeRegistry,
    runService,
    projects,
    conversations,
    messages,
    canvases,
    database,
    dataDirectory,
    mediaService,
    plugins,
    toolTokens,
    hostTools,
    creativeSessions,
    examples,
  });

  const host = options.host ?? LOOPBACK;
  const port = options.port ?? 0;
  const server = app.listen(port, host);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  const boundedPort = address.port;
  // The externally reachable URL can differ from the listener address.
  const reportHost = host === '0.0.0.0' || host === '::' ? LOOPBACK : host;
  const daemonURL = httpOrigin(reportHost, boundedPort);
  const agentHost = options.agentHost ?? reportHost;
  const agentURL = options.publicURL?.trim() ? serviceBaseURL(options.publicURL) : httpOrigin(agentHost, boundedPort);

  agentDaemonURLRef.current = agentURL;
  try {
    await runService.initialize();

    for (const job of creativeSessions.listPendingContinuations()) {
      try {
        await runService.createCreativeContinuation(job);
        creativeSessions.markContinuationDelivered(job.continuationId);
      } catch {
        // Leave the durable outbox item pending so a later dispatcher pass can retry its stable run identity.
      }
    }
  } catch (error) {
    await closeServer(server);
    await examples?.close();
    plugins.close();
    await codeWorkspaces.close();
    throw error;
  }

  return {
    url: daemonURL,
    agentUrl: agentURL,
    close: async () => {
      await closeServer(server);
      await examples?.close();
      try {
        await runService.close();
      } finally {
        try {
          try { await codeWorkspaces.close(); } finally { plugins.close(); database.close(); }
        } finally {
          await directoryLock.release();
        }
      }
    },
  };
}
