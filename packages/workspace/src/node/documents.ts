import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { CanvasItem, Resource } from '../protocol.js';
import { WorkspaceError } from '../protocol.js';
import { scriptDependencies } from '../document-dependencies.js';
import type { ScriptDependency } from '../document-dependencies.js';
/** Validate the statically addressable part of a self-contained HTML package. */
export async function validateDocumentDependencies(directory: string, items: CanvasItem[], resources: Resource[]): Promise<void> {
  for (const item of items) {
    const metadata = item.extension?.artisWorkspace as {
      kind: string;
      source: string;
      files?: string[];
    } | undefined;

    if (!metadata || metadata.kind !== 'document' || !/\.html?$/i.test(metadata.source)) {
      continue;
    }
    const known = new Set((metadata.files ?? [metadata.source]).filter(file => resources.some(resource => resource.path === file)));

    for (const file of metadata.files ?? [metadata.source]) {
      if (!/\.(html?|css|svg|js|mjs)$/i.test(file)) {
        continue;
      }
      const source = await readFile(path.join(directory, file), 'utf8');
      const references: string[] = [];
      const inspectScript = (script: string): void => {
        let dependencies: ScriptDependency[];

        try { dependencies = scriptDependencies(script); } catch { throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 包含无法解析的 JavaScript，请先构建为浏览器可运行的文件。`); }
        for (const dependency of dependencies) {
          const reference = dependency.value;

          if (dependency.kind === 'module') {
            if (reference === undefined || !/^(?:\.{1,2}\/|data:|blob:)/i.test(reference)) {
              throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 包含未打包的模块依赖 ${reference ?? 'import(动态表达式)'}；请打包依赖，或使用作品包内的相对模块路径。`);
            }
            references.push(reference);
          } else if (reference !== undefined && /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference) && !/^(?:data:|blob:)/i.test(reference)) {
            throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 运行时加载外部资源 ${reference}；请将依赖包含在作品包内。`);
          }
        }
      };

      if (/\.m?js$/i.test(file)) { inspectScript(source); } else if (/\.html?$/i.test(file)) {
        for (const script of source.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
          const type = /\btype\s*=\s*["']([^"']*)["']/i.exec(script[1])?.[1]?.toLowerCase();

          if (type === undefined || ['', 'module', 'text/javascript', 'application/javascript'].includes(type)) { inspectScript(script[2]); }
        }
      }
      // Bundled JavaScript contains shader comments and strings such as url(type).
      // They are not HTML/CSS dependencies. Only inspect the relevant language regions.
      const markup = /\.(?:css|m?js)$/i.test(file) ? '' : source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, tag => tag.slice(0, tag.indexOf('>') + 1))
        .replace(/<!--[\s\S]*?-->/g, '');
      const styles = /\.css$/i.test(file) ? [source] : [
        ...[...markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map(match => match[1]),
        ...[...markup.matchAll(/\bstyle\s*=\s*(["'])([\s\S]*?)\1/gi)].map(match => match[2]),
      ];

      for (const tag of markup.matchAll(/<(?:script|img|source|video|audio|link|image|use|input)\b[^>]*>/gi)) {
        for (const match of tag[0].matchAll(/\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi)) {
          references.push(match[1]);
        }
      }
      for (const css of styles) {
        for (const match of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*["']?([^)'"\s]+)["']?\s*\)|@import\s+["']([^"']+)["']/gi)) {
          references.push(match[1] ?? match[2]);
        }
      }
      for (const reference of references) {
        if (/^(?:data:|blob:|#)/i.test(reference)) {
          continue;
        }
        if (/^(?:[a-z]+:|\/)/i.test(reference)) {
          throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 包含外部或根相对资源 ${reference}，请打包为文档目录内的相对资源。`);
        }
        let decoded: string;

        try {
          decoded = decodeURIComponent(reference.split(/[?#]/)[0]);
        } catch {
          throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 包含无效资源路径。`);
        }
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), decoded));

        if (!known.has(target)) {
          throw new WorkspaceError('DOCUMENT_DEPENDENCY', `${file} 缺少依赖 ${reference}；请生成依赖并为 Document 指定 root。`);
        }
      }
    }
  }
}

export { assertBundledViewer, UnbundledViewerError } from '../document-dependencies.js';
