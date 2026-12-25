import type { PluginManifest } from '@galacean/artis-app-protocol';
import { locales } from './locales.js';

function workflowTool(action: string, scope: 'ui:read' | 'ui:write') {
  return { action, name: 'ui_workflow_' + action, scopes: [scope] };
}

export const workflowTools = {
  start: workflowTool('start', 'ui:write'),
  resume: workflowTool('resume', 'ui:write'),
  agent_response: workflowTool('agent_response', 'ui:write'),
  read: workflowTool('read', 'ui:read'),
};

/** Declare the UI Design plugin and its capabilities. */
export const uiDesign: PluginManifest = {
  description: locales.en.description, descriptionKey: 'description', locales,
  apiVersion: 1, id: 'ui-design', label: 'UI Design', version: '1.0.0',
  config: {
    output: { title: locales.en['config.output'], titleKey: 'config.output', scope: 'project', type: 'select', default: 'html', agent: true, options: [
      { value: 'html', label: locales.en['config.html'], labelKey: 'config.html' }, { value: 'image', label: locales.en['config.image'], labelKey: 'config.image' },
    ] },
    device: { title: locales.en['config.device'], titleKey: 'config.device', scope: 'project', type: 'select', default: 'desktop', agent: true, options: [
      { value: 'desktop', label: locales.en['config.desktop'], labelKey: 'config.desktop' }, { value: 'mobile', label: locales.en['config.mobile'], labelKey: 'config.mobile' },
    ] },
    designSystem: { title: locales.en['config.designSystem'], titleKey: 'config.designSystem', scope: 'project', type: 'string', default: '', agent: true },
  },
  instructions: 'UI mode and pluginPreferences["ui-design"] are defaults, not authorization to create a deliverable. Reply to greetings, thanks and questions normally without starting or resuming a UI workflow. Only when the current user request asks to create or modify an app/web UI deliverable (not static graphics, posters, illustrations, or e-commerce product detail image sets), read the ui-design Skill and use ui_workflow_start. Apply pluginPreferences["ui-design"] as defaults; explicit user requirements take precedence. For continuation, read the current conversation context, resume an unfinished workflow by its exact ID, or revise an exact published artifact version. Ask when the target or intent is unclear. Never create an empty workflow or Canvas preview just to show loading.',
  views: [{ type: 'ui-design.prototype', entryTypes: ['text/html'] }, { type: 'ui-design.specification', entryTypes: ['text/markdown'] }],
  creativeScenario: { factKeys: ['ui.output', 'ui.device', 'ui.viewport', 'ui.designSystem', 'ui.imagePolicy'] },
  skills: ['ui-design'],
  tools: Object.values(workflowTools).map(({ name, scopes }) => ({ name, scopes })),
};
