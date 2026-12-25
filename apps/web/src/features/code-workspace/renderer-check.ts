import { pluginMessages, resolvePluginConfig } from '@galacean/artis-app-protocol';
import type { PluginLocales, PluginConfig, PackageRenderer } from '@galacean/artis-app-protocol';
import { getLocale } from '../../shared/i18n';
import { mountViewer } from './viewer-frame';

/** Reuse the production isolation and file API. Only synthetic example bytes enter the sandbox. */
export async function checkRenderers(renderers: PackageRenderer[], signal: AbortSignal, config: PluginConfig = {}, locales?: PluginLocales): Promise<void> {
  const locale = getLocale();
  const messages = pluginMessages(locales, locale);
  const target = document.createElement('div');

  target.setAttribute('aria-hidden', 'true');
  target.inert = true;
  target.style.cssText = 'position:fixed;top:0;left:-800px;width:640px;height:360px;pointer-events:none;opacity:0';
  document.body.append(target);
  try {
    for (const { id, script, name, sample } of renderers) {
      signal.throwIfAborted();
      const bytes = sample.base64 === undefined ? new TextEncoder().encode(sample.text)
        : Uint8Array.from(atob(sample.base64), char => char.charCodeAt(0));

      try {
        const dispose = await mountViewer(target, { script, label: name, messages }, { name: sample.name, mediaType: sample.mediaType, bytes }, { signal, locale, config: resolvePluginConfig(config) }, true);

        dispose();
      } catch (cause) {
        throw new Error(id + ' / ' + (cause instanceof Error ? cause.message : 'Renderer failed.'), { cause });
      }
    }
  } finally {
    target.remove();
  }
}
