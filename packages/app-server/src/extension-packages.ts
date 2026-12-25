import { canonicalSerialize, composerFields, parsePluginPackage, validSetting } from '@galacean/artis-app-protocol';
import type { PluginPackage } from '@galacean/artis-app-protocol';
import { createHash } from 'node:crypto';
import { assertBundledViewer } from '@galacean/artis-workspace/node';
import type { RendererChecks } from './renderer-checks.js';
import { hashSkillSnapshotFiles } from './skills/built-in-skills.js';
import type { ServerPlugin, PluginServices } from './plugin-host.js';
import { HTTPError } from './http/errors.js';
import { HostToolError } from './runtimes/host-tool-registry.js';
import type { HostToolDefinition } from './runtimes/host-tool-registry.js';

export function validatePackage(input: unknown): PluginPackage {
  return parsePluginPackage(input, assertBundledViewer);
}

export function userPlugin(pkg: PluginPackage): ServerPlugin {
  const id = 'user-' + pkg.id;
  const { version, name, description, contributes } = pkg;
  const mode = contributes.composerMode;
  const fields = mode && composerFields(mode, pkg.config);
  const fingerprint = createHash('sha256').update(canonicalSerialize(pkg)).digest('hex');
  const renderers = contributes.renderers.map(({ script, sample: _sample, ...entry }) => ({
    ...entry, hash: createHash('sha256').update(script).digest('hex'),
  }));
  const snapshotFiles = new Map<string, string>();
  const skills = contributes.skills.map(({ id: key, description, instructions }) => {
    const skillId = id + '--' + key;
    const markdown = `---\nname: ${skillId}\ndescription: ${JSON.stringify(description)}\n---\n\n${instructions}\n`;
    const path = skillId + '/SKILL.md';

    snapshotFiles.set(path, markdown);

    return { id: skillId, description, instructions, contentHash: hashSkillSnapshotFiles(new Map([[path, markdown]])), references: new Map() };
  });

  return {
    manifest: {
      apiVersion: 1, id, label: name, labelKey: pkg.nameKey, version, description, descriptionKey: pkg.descriptionKey,
      ...(mode && { composerMode: { ...mode, skill: id + '--' + mode.skill } }),
      locales: pkg.locales, skills: skills.map(skill => skill.id), config: pkg.config, userPackage: { renderers, fingerprint },
      views: renderers.filter(renderer => renderer.mediaTypes.length).map(renderer => ({
        type: id + '.' + renderer.id, entryTypes: renderer.mediaTypes,
      })),
    },
    activate: () => ({
      skills: skills.length ? { commands: [], snapshotFiles, contentHash: hashSkillSnapshotFiles(snapshotFiles), skills } : undefined,
      validate: fields && (({ task }) => {
        if (task.kind !== 'agent' || !task.pluginPreferences || !Object.hasOwn(task.pluginPreferences, id)) { return; }
        const values = task.pluginPreferences[id];

        if (values === null || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length !== fields.length
          || fields.some(({ key, field }) => !Object.hasOwn(values, key) || !validSetting(field, (values as Record<string, unknown>)[key]))) {
          throw new HTTPError(400, 'INVALID_PLUGIN_PREFERENCES', 'Invalid composer preferences for ' + id);
        }
      }),
    }),
  };
}

export function extensionPackageTool({ runs, workspaces, checks }: Pick<PluginServices, 'runs' | 'workspaces'> & { checks: RendererChecks }): HostToolDefinition {
  return {
    name: 'extension_package', domain: 'project', requiredScopes: ['package:write'], sideEffectLevel: 'confirmable',
    description: 'Validate and publish one inert .artis-plugin.json attachment. Read create-artis-plugin first. The canvas tests each renderer against its sample in an isolated frame before publishing. Never installs the package.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['package'],
      properties: {
        package: { type: 'object', description: 'Complete package with contributes.skills and/or contributes.renderers.' },
        expectedVersion: { type: 'string', description: 'Exact work version, only for revisions.' },
      },
    },
    isAvailable: context => Boolean(context.conversationId),
    async execute(context, value) {
      const { projectId, conversationId, runId } = context;
      const input = value as { package: unknown; expectedVersion?: string };

      if (!conversationId || !input || Object.keys(input).some(key => !['package', 'expectedVersion'].includes(key))) {
        throw new HostToolError('INVALID_ARGUMENTS', 400, 'Expected a plugin package.');
      }
      let pkg;

      try {
        pkg = validatePackage(input.package);
      } catch (error) {
        throw new HostToolError('INVALID_ARGUMENTS', 400, error instanceof Error ? error.message : 'Invalid package.');
      }
      await runs.assertToolRunActive(runId, projectId);
      if (pkg.contributes.renderers.length) {
        await checks.verify(runs, projectId, runId, pkg, context.signal);
        await runs.assertToolRunActive(runId, projectId);
      }
      const workId = 'plugin-' + pkg.id;
      const root = 'output/' + workId;
      const file = root + '/' + pkg.id + '.artis-plugin.json';
      const files = {
        [file]: canonicalSerialize(pkg),
        ['works/' + workId + '.tsx']: `export default <Document id="${workId}" title={${JSON.stringify(pkg.name)}} root="${root}" src="${file}" />;\n`,
      };
      const receipt = await workspaces.publishPluginWork(projectId, conversationId, runId, { workId, expectedVersion: input.expectedVersion }, async () => files, context.signal);

      return { ...receipt, file, validated: true, installed: false };
    },
  };
}
