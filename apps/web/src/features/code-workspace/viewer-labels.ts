import type { DocumentRendererPlugin, RendererSource } from '@galacean/artis-app-client/renderer';
import type { IconName } from '../../components/icon';
import { translate as t } from '../../shared/i18n';
import type { StaticTranslationKey } from '../../shared/i18n';

const labels: Record<string, StaticTranslationKey> = {
  'builtin.pdf': 'settings:openWith.pdf',
  'builtin.spreadsheet': 'settings:openWith.sheet',
  'builtin.markdown': 'settings:openWith.markdown',
  'builtin.html': 'settings:openWith.html',
  'builtin.text': 'settings:openWith.text',
  'builtin.image': 'settings:openWith.image',
  'builtin.audio': 'settings:openWith.audio',
  'builtin.video': 'settings:openWith.video',
};

export const sources: Record<RendererSource, StaticTranslationKey> = {
  builtin: 'settings:openWith.builtin',
  official: 'settings:openWith.official',
  'third-party': 'settings:openWith.thirdParty',
};
export const icons: Record<string, IconName> = {
  'builtin.image': 'picture', 'builtin.audio': 'audio', 'builtin.video': 'video',
  'builtin.html': 'code', 'builtin.spreadsheet': 'appstore', 'builtin.markdown': 'unordered-list',
  'builtin.text': 'text', 'builtin.pdf': 'duplicate',
};

export function readerLabel(plugin: DocumentRendererPlugin): string {
  return Object.hasOwn(labels, plugin.id) ? t(labels[plugin.id]) : plugin.label;
}
