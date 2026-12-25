import { UIContributions } from '@galacean/artis-plugins/ui-design/server/contributions';
import type { UIWorkflowService } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import express from 'express';
import { createMCPRouter } from '@galacean/artis-app-server/http/mcp-router';
import { HTTPError } from '@galacean/artis-app-server/http/errors';
import type { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { createHostToolRegistry } from '@galacean/artis-app-server/runtimes/host-tool-definitions';
import type { HostToolDefinitionServices } from '@galacean/artis-app-server/runtimes/host-tool-definitions';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';

export async function mcpFixture (
  tokens: ToolTokenStore,
  services: Pick<HostToolDefinitionServices, 'runs'> & Partial<Pick<HostToolDefinitionServices, 'creative'>> & { ui?: UIWorkflowService },
) {
  const registry = createHostToolRegistry({
    canvases: {} as never, creative: {} as never,
    skills: await loadBuiltInSkills(), ...services,
  });

  if (services.ui) {
    const adapter = new UIContributions({ consultation: { ensureUIExecutionContext: () => undefined }, ...services } as never);

    for (const method of ['bindHTMLCreativeExecution', 'publishUIWorkflowResult'] as const) {
      if (Object.hasOwn(services.runs, method)) { Object.assign(adapter, { [method]: Reflect.get(services.runs, method) }); }
    }
    for (const tool of adapter.tools()) { registry.register(tool); }
  }
  const router = express.Router();

  router.use(createMCPRouter(registry, tokens, services.runs));
  router.use((error: unknown, _request: express.Request, response: express.Response, next: express.NextFunction) => {
    if (error instanceof HTTPError) {
      response.status(error.statusCode).json({ code: error.code, message: error.message });
    } else {
      next(error);
    }
  });

  return router;
}

export async function callMCP (baseURL: string, token: string, name: string, args: unknown) {
  const response = await fetch(baseURL + '/v1/mcp', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const frame = await response.json();

  if (!response.ok) { return { status: response.status, body: frame }; }
  if (frame.result.isError) { throw new Error(frame.result.content[0].text); }

  return { status: response.status, body: JSON.parse(frame.result.content[0].text) };
}
