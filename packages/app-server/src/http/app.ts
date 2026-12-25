import express from 'express';
import type { ErrorRequestHandler, Express, NextFunction, Request, Response } from 'express';
import type { ExampleLibrary } from '../examples/library.js';
import { HTTPError } from './errors.js';
import { createHealthRouter } from '../routes/health.js';
import { createProviderProfilesRouter } from '../routes/provider-profiles.js';
import { createRuntimesRouter } from '../routes/runtimes.js';
import { createRunsRouter } from '../routes/runs.js';
import type { OpenAICompatibleProviderService } from '../providers/openai-compatible-provider-service.js';
import type { ProviderProfileStore } from '../providers/provider-profile-store.js';
import type { RuntimeRegistry } from '../runtimes/registry.js';
import type { RunService } from '../runs/run-service.js';
import type { ProjectStore } from '../storage/project-store.js';
import type { ConversationStore } from '../storage/conversation-store.js';
import type { MessageStore } from '../storage/message-store.js';
import type { WorkspaceCanvasStore } from '../storage/workspace-canvas-store.js';
import type { AgentDatabase } from '../storage/database.js';
import { createProjectRouter } from './project-routes.js';
import { createConversationRouter } from './conversation-routes.js';
import type { MediaService } from '../media/media-service.js';
import { createMediaRouter } from './media-routes.js';
import type { ToolTokenStore } from '../security/tool-token-store.js';
import { createCreativeRouter } from './creative-routes.js';
import { createWorkspaceCanvasRouter } from './workspace-canvas-routes.js';
import type { CreativeSessionService } from '../creative/creative-session-service.js';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';
import { createCodeWorkspaceRouter } from '../workspaces/routes.js';
import { createDocumentPreviewRouters } from './document-preview-routes.js';
import { createProjectFileRouter } from './project-file-routes.js';
import { HostToolRegistry } from '../runtimes/host-tool-registry.js';
import { createMCPRouter } from './mcp-router.js';

const DEFAULT_REQUEST_BODY_BYTES = 32 * 1024 * 1024;

/** Connect the dependencies and options required for routing the service to a custom HTTP host. */
export type AppHTTPOptions = {
  accessPolicy: import('express').RequestHandler;
  maxRequestBodyBytes?: number;
  diagnostics?: boolean;
  providerProfileService: OpenAICompatibleProviderService;
  providerProfileStore: ProviderProfileStore;
  runtimeRegistry: RuntimeRegistry;
  runService: RunService;
  projects: ProjectStore;
  conversations: ConversationStore;
  messages: MessageStore;
  canvases: WorkspaceCanvasStore;
  database: AgentDatabase;
  dataDirectory?: string;
  mediaService: MediaService;
  plugins: import('../plugin-host.js').PluginHost;
  toolTokens: ToolTokenStore;
  hostTools?: HostToolRegistry;
  creativeSessions: CreativeSessionService;
  codeWorkspaces: WorkspaceProjectHost;
  examples?: ExampleLibrary;
}

function normalizeError (error: unknown): HTTPError {
  if (error instanceof HTTPError) {
    return error;
  }
  const expressError = error as { status?: number; type?: string };

  if (expressError.type === 'entity.too.large' || expressError.status === 413) {
    return new HTTPError(413, 'REQUEST_TOO_LARGE', 'Request body exceeds the configured size limit.');
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return new HTTPError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  return new HTTPError(500, 'INTERNAL_ERROR', 'The daemon could not process this request.');
}

const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  const normalized = normalizeError(error);

  if (normalized.code === 'INTERNAL_ERROR') {
    console.error(`[daemon] ${request.method} ${request.originalUrl} failed`, error);
  }

  const details = process.env.ARTIS_DAEMON_EXPOSE_ERRORS !== '1' || normalized.code !== 'INTERNAL_ERROR'
    ? undefined
    : error instanceof Error ? error.message : String(error);

  response.status(normalized.statusCode).json({
    code: normalized.code,
    message: normalized.message,
    ...(details ? { details } : {}),
  });
};

function notFoundHandler (_request: Request, _response: Response, next: NextFunction): void {
  next(new HTTPError(404, 'NOT_FOUND', 'Route not found.'));
}

/** Create an Artis request processor for an existing HTTP service, managing the listening port and lifecycle through the host. */
export function createAppHTTPHandler(options: AppHTTPOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  const previews = createDocumentPreviewRouters(options.codeWorkspaces);

  // These GETs authenticate a document-scoped capability, independently of host API credentials.
  app.use(previews.files);
  app.use(options.accessPolicy);
  // Pairing hosts can strip their resource prefix in accessPolicy before reaching this router.
  app.use(previews.files);
  app.use((request, response, next) => {
    if (request.method === 'OPTIONS') {
      response.status(204).end();

      return;
    }
    next();
  });
  app.use('/v1/projects/:projectId/workspace-sync/updates', express.json({ limit: options.maxRequestBodyBytes ?? 48 * 1024 * 1024 }));
  app.use(express.json({ limit: options.maxRequestBodyBytes ?? DEFAULT_REQUEST_BODY_BYTES }));
  app.use(previews.create);
  app.use(createHealthRouter(options.runtimeRegistry, options.database, options.dataDirectory, options.diagnostics));
  app.use(createProviderProfilesRouter(options.providerProfileStore, options.providerProfileService));
  app.use(createRuntimesRouter(options.runtimeRegistry));
  app.use(createProjectRouter(options.projects, options.canvases, options.dataDirectory, options.conversations, options.messages, options.runService, options.mediaService, options.codeWorkspaces, options.examples));
  app.use(createWorkspaceCanvasRouter(options.projects, options.canvases));
  app.use(createCodeWorkspaceRouter(options.codeWorkspaces));
  app.use(createProjectFileRouter(options.codeWorkspaces, options.projects));
  app.use(createConversationRouter(options.conversations, options.messages, options.runService, options.codeWorkspaces));
  app.use(createMediaRouter(options.mediaService, options.projects, options.runService));
  app.use(options.plugins.router);
  app.use(createCreativeRouter(options.creativeSessions, options.projects, options.conversations, options.runService));
  app.use(createMCPRouter(options.hostTools ?? new HostToolRegistry(), options.toolTokens, options.runService, {
    readProjectImage: (projectId, reference, runId) => options.mediaService.readProjectImage(projectId, reference, runId),
  }));
  app.use(createRunsRouter(options.runService, options.projects));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
