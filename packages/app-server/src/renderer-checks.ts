import { randomUUID } from 'node:crypto';
import type { Router } from 'express';
import type { PackageRenderer, PluginConfig, PluginPackage } from '@galacean/artis-app-protocol';
import type { RunService } from './runs/run-service.js';
import { HostToolError } from './runtimes/host-tool-registry.js';
import { HTTPError } from './http/errors.js';

type Pending = {
  projectId: string;
  runId: string;
  renderers: PackageRenderer[];
  config?: PluginConfig;
  locales?: PluginPackage['locales'];
  finish(reason?: string): void;
};

/** A run event carries only a one-use reference. No submitted script runs in the service process. */
export class RendererChecks {
  private readonly pending = new Map<string, Pending>();

  constructor(router: Router) {
    const path = '/v1/projects/:projectId/runs/:runId/renderer-checks/:requestId';
    const find = (params: Record<string, string>) => {
      const pending = this.pending.get(params.requestId);

      if (!pending || pending.projectId !== params.projectId || pending.runId !== params.runId) {
        throw new HTTPError(404, 'CHECK_EXPIRED', 'Renderer check expired.');
      }

      return pending;
    };

    router.get(path, (request, response) => {
      response.setHeader('Cache-Control', 'no-store');
      const { renderers, config, locales } = find(request.params);

      response.json({ renderers, config, locales });
    });
    router.post(path, (request, response) => {
      const pending = find(request.params);
      const body = request.body as { ok?: unknown; error?: unknown } | undefined;

      if (typeof body?.ok !== 'boolean') { throw new HTTPError(400, 'CHECK_INVALID', 'Invalid renderer result.'); }
      pending.finish(body.ok ? undefined : typeof body.error === 'string' && body.error ? body.error.slice(0, 300) : 'Renderer failed.');

      response.json({ received: true });
    });
  }

  async verify(runs: RunService, projectId: string, runId: string, pkg: PluginPackage, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    const requestId = randomUUID();
    const result = Promise.withResolvers<string | undefined>();
    const abort = () => result.resolve('Renderer check cancelled.');
    const timeout = setTimeout(() => result.resolve('Open the project in Artis to test the renderer and retry.'), 30000);

    this.pending.set(requestId, { projectId, runId, renderers: pkg.contributes.renderers, config: pkg.config, locales: pkg.locales, finish: result.resolve });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      await runs.publish(runId, { type: 'agent', payload: { type: 'plugin_check_request', requestId } });
      const error = await result.promise;

      if (error) { throw new HostToolError('INVALID_ARGUMENTS', 400, error); }
    } finally {
      this.pending.delete(requestId);
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }
}
