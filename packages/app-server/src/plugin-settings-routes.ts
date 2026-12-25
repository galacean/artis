import { Router } from 'express';
import type { PluginSettingsUpdate } from '@galacean/artis-app-protocol';
import type { PluginHost } from './plugin-host.js';
import { HTTPError } from './http/errors.js';

function project(value: unknown): string | undefined {
  if (value === undefined) { return undefined; }
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(value)) {
    throw new HTTPError(400, 'INVALID_PROJECT', 'Invalid project ID');
  }

  return value;
}

export function createPluginSettingsRouter(host: PluginHost): Router {
  const router = Router();
  const active = (id: string) => {
    const entry = host.entries().find(item => item.manifest.id === id && item.manifest.config);

    if (!entry) { throw new HTTPError(404, 'PLUGIN_UNKNOWN', 'Plugin unavailable'); }

    return entry;
  };

  router.get('/v1/plugin-settings', (req, res) => {
    const projectId = project(req.query.projectId);

    res.json(Object.fromEntries(host.entries().filter(({ manifest }) => manifest.config)
      .map(({ manifest }) => [manifest.id, host.settings.read(manifest, projectId)])));
  });
  router.get('/v1/plugins/:id/settings/options', async (req, res) => {
    const entry = active(req.params.id);
    const projectId = project(req.query.projectId);

    res.json(entry.instance.configOptions ? await entry.instance.configOptions(projectId) : {});
  });
  router.put('/v1/plugins/:id/settings', async (req, res) => {
    const entry = active(req.params.id);
    const projectId = project(req.query.projectId);
    const change = req.body as PluginSettingsUpdate;

    if (entry.instance.configOptions) {
      for (const scope of ['service', 'project'] as const) {
        const patch = change?.[scope];

        if (!patch) { continue; }
        const options = await entry.instance.configOptions(scope === 'project' ? projectId : undefined);

        for (const [key, choices] of Object.entries(options)) {
          const value = patch.values?.[key];

          if (value !== undefined && value !== '' && !choices.some(choice => choice.value === value)) {
            throw new HTTPError(400, 'PLUGIN_SETTINGS_INVALID', 'Invalid option');
          }
        }
      }
    }
    res.json(host.settings.update(active(req.params.id).manifest, projectId, change));
  });

  return router;
}
