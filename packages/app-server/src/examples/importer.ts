import { extname } from 'node:path';
import { DOCUMENT_CARD_TYPE } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';
import { workspaceMediaTypes } from '@galacean/artis-workspace';
import type { ProjectStore } from '../storage/project-store.js';
import type { ExampleEntry } from './format.js';
import type { ExampleSource } from './source.js';
import type { WorkspaceCanvasStore } from '../storage/workspace-canvas-store.js';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';

type ExampleProject = {
  title: string;
  checkpoint?: string;
  items: Array<SharedCanvasItem & { asset?: string; view?: { id: string; type: string; files: string[] }; extension?: Record<string, unknown> }>;
};
type CopyCatalog = Record<string, Record<string, string>>;

export function language(locale: string | undefined): 'zh' | 'zh-TW' | 'en' {
  try {
    const parsed = new Intl.Locale(locale ?? 'en');

    if (parsed.language === 'zh') {
      return parsed.script === 'Hant' || ['TW', 'HK', 'MO'].includes(parsed.region ?? '') ? 'zh-TW' : 'zh';
    }
  } catch {
    // Invalid browser language tags use the English fallback.
  }

  return 'en';
}

function localized(value: string, copy: CopyCatalog, locale: string | undefined): string {
  return value.replace(/\{\{([A-Za-z][\w.-]*)\}\}/g, (_, key: string) => {
    const slot = copy[key];

    if (!slot?.en?.trim()) {
      throw new Error(`Example slot is missing English text: ${key}`);
    }
    const lang = language(locale);

    const localizedText = lang === 'zh-TW' ? slot['zh-TW'] ?? slot.zh : lang === 'zh' ? slot.zh : undefined;

    return typeof localizedText === 'string' && localizedText.trim() ? localizedText : slot.en;
  });
}

function localize(project: ExampleProject, copy: CopyCatalog, locale: string | undefined): ExampleProject {
  const data = structuredClone(project);
  const fill = (value: unknown): unknown => typeof value === 'string' ? localized(value, copy, locale) : value;

  data.title = String(fill(data.title));
  if (data.checkpoint !== undefined) {
    data.checkpoint = String(fill(data.checkpoint));
  }
  for (const item of data.items) {
    if (item.extension !== undefined) { throw new Error('Expected portable example items.'); }
    if (item.asset !== undefined) {
      item.asset = localized(item.asset, copy, locale);
    }
    if (item.name !== undefined) {
      item.name = fill(item.name);
    }
    if ((item.type === 'text' || item.type === 'richtext') && typeof item.property.text === 'string') {
      item.property.text = fill(item.property.text);
    }
  }

  return data;
}

export class ExampleImporter {
  constructor(
    private readonly projects: ProjectStore,
    private readonly canvases: WorkspaceCanvasStore,
    private readonly workspaces: WorkspaceProjectHost,
    readonly source: ExampleSource,
  ) {}

  async import(entry: ExampleEntry, locale: string, complete: () => void) {
    const read = await this.source.archive(entry);
    const copy = JSON.parse(read('copy.json').toString()) as CopyCatalog;
    const data = localize(JSON.parse(read('project.json').toString()) as ExampleProject, copy, locale);
    const readAsset = (name: string) => {
      const bytes = read('assets/' + name);

      return /\.(html|svg|txt)$/.test(name) ? Buffer.from(localized(bytes.toString('utf8'), copy, locale)) : bytes;
    };

    if (!data.title.trim() || !data.items.length || new Set(data.items.map(item => item.id)).size !== data.items.length) {
      throw new Error('Invalid example project.');
    }
    const project = this.projects.beginImport(data.title);

    try {
      for (const item of data.items) {
        const { asset, view } = item;

        delete item.asset;
        delete item.view;
        if (view) {
          const plugin = this.workspaces.plugins?.entries().find(entry => entry.manifest.views.some(v => v.type === view.type));

          // Hosts without this view can still open the ordinary file in asset.
          if (plugin?.instance.importView) {
            const files = view.files.map(name => ({ name, content: readAsset(name).toString('utf8') }));
            const card = await plugin.instance.importView({
              projectId: project.id, type: view.type, id: view.id, title: String(item.name), files,
            });

            item.extension = card.extension;
            item.property.cardType = card.cardType;
            continue;
          }
        }

        if (asset === undefined) {
          continue;
        }
        const extension = extname(asset).slice(1).toLowerCase();
        const mediaType = Object.hasOwn(workspaceMediaTypes, extension) ? workspaceMediaTypes[extension] : undefined;

        if (mediaType === undefined) {
          throw new Error(`Invalid example asset: ${asset}`);
        }
        const bytes = readAsset(asset);
        const file = await this.workspaces.importResource(project.id, bytes, mediaType, asset, 'example');

        if (item.type === 'sprite' && mediaType.startsWith('image/')) {
          item.property.image = file.path;
        } else if (item.type === 'card' && item.property.cardType === DOCUMENT_CARD_TYPE) {
          item.extension = { ...item.extension, artisFile: file };
        } else {
          throw new Error(`Unexpected example asset item type: ${item.type}`);
        }
      }
      await this.canvases.updateWorkspace(project.id, () => ({ items: data.items, persist() {} }));
      if (data.checkpoint !== undefined) {
        await this.workspaces.checkpoint(project.id, data.checkpoint);
      }
      this.projects.finishImport(project.id, complete);

      return this.projects.get(project.id)!;
    } catch (error) {
      this.projects.delete(project.id);
      throw error;
    }
  }
}
