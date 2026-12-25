import type { PluginManifest, RunTask } from '@galacean/artis-app-protocol';
import { locales } from './locales.js';

/** List of plugins that generate images, videos, or audio. */
export const mediaGeneration: PluginManifest = {
  description: locales.en.description, descriptionKey: 'description', locales,
  apiVersion: 1, id: 'media-generation', label: 'Media Generation', version: '1.0.0',
  views: [],
  skills: ['media-generation'],
  instructions: 'For explicit image, video or audio generation and editing, read the media-generation Skill. Use only the configured media tools. Do not submit a second generation for an existing task.',
  tools: [
    { name: 'media_generate', scopes: ['media:generate'] },
    { name: 'media_repoll', scopes: ['media:repoll'] },
  ],
};

/** Create a request to reprocess a specified media task, submitted by the host. */
export function regenerateMedia(taskId: string): RunTask {
  return { kind: 'plugin', pluginId: mediaGeneration.id, action: 'regenerate', input: { taskId } };
}
