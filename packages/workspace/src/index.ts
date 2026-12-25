import type { CanvasItem } from './protocol.js';
export * from './protocol.js';
export * from './plugins.js';
export * from './document-dependencies.js';
export { WORKSPACE_PROTOCOL_VERSION } from './protocol-version.js';
export { workspaceMediaTypes } from './media-types.js';
export { parseJSON } from './json.js';
/** All works share a stable ID along with an optional title. */
export type WorkProps = { id: string; title?: string };
/** Common source path and identifier for file-type works such as images, videos, and documents. */
export type FileProps = WorkProps & { src: string };
/** The source path for the video work and an optional cover. */
export type VideoProps = FileProps & { poster?: string };
/** Declare the properties for the document entry, resource directory, optional source code directory, and reader type. */
export type DocumentProps = FileProps & { root?: string; sourceRoot?: string; type?: string };
/** Declare the content and metadata for a plain text work. */
export type TextProps = WorkProps & { text: string };
/** Declare the types of works supported by the file. */
export type WorkKind = 'Image' | 'Video' | 'Audio' | 'Document' | 'Text';
/** Fields that can be declared in various works and mandatory requirements. */
export const workProps: Record<WorkKind, Record<string, 'string' | 'required'>> = {
  Image: { id: 'required', title: 'string', src: 'required' },
  Video: { id: 'required', title: 'string', src: 'required', poster: 'string' },
  Audio: { id: 'required', title: 'string', src: 'required' },
  Document: { id: 'required', title: 'string', src: 'required', root: 'string', sourceRoot: 'string', type: 'string' },
  Text: { id: 'required', title: 'string', text: 'required' },
};
/** Convert verified declaration properties to canvas elements. Handle external source code by parsing declarations first. */
export function projectWork(kind: WorkKind, props: Record<string, string>): CanvasItem {
  const type = kind === 'Image' ? 'sprite' : kind === 'Video' ? 'video' : kind === 'Text' ? 'text' : 'card';
  const property: Record<string, unknown> = { position: [240, 160], width: 480, height: kind === 'Text' ? 48 : kind === 'Audio' ? 120 : 320 };

  if (kind === 'Image') { property.image = props.src; property.sizeMode = 'fixed'; }
  if (kind === 'Video') { property.video = props.src; property.muted = true; property.sizeMode = 'fixed'; }
  if (kind === 'Text') { Object.assign(property, { text: props.text, fontSize: 28, fontFamily: 'Arial', lineHeight: 1.4, color: [0.1, 0.1, 0.1, 1] }); }
  if (kind === 'Audio' || kind === 'Document') { property.cardType = 'artis.workspace'; }

  return { id: 'node-' + props.id, type, name: props.title ?? props.id, property, extension: { artisWorkspace: { workId: props.id, kind: kind.toLowerCase(), ...(kind === 'Document' && props.type ? { viewType: props.type } : {}), ...(props.src ? { source: props.src } : {}), ...(props.poster ? { poster: props.poster } : {}), ...(props.sourceRoot ? { sourceRoot: props.sourceRoot } : {}), ...(props.root ? { root: props.root } : {}) }, artisWorkspaceLayout: { position: true, width: true, height: true } } };
}

/** Generate JSX type declarations for editors based on installed document types. */
export function authoringDeclarations(types: string[] = [], retained: Record<string, string> = {}): string {
  const names = types.map(value => JSON.stringify(value)).join(' | ') || 'never';
  const components = Object.entries(workProps).map(([name, fields]) => {
    const props = Object.entries(fields).map(([key, value]) => key + (value === 'required' ? '' : '?') + ': ' + (key === 'type' ? 'InstalledDocumentType' : 'string'));
    const variants = ['{' + props.join('; ') + '}'];

    if (name === 'Document') {
      for (const [id, type] of Object.entries(retained)) {
        if (!types.includes(type)) { variants.push(`{id: ${JSON.stringify(id)}; type: ${JSON.stringify(type)}; src: string; root?: string; sourceRoot?: string; title?: string}`); }
      }
    }

    return 'const ' + name + ': (props: ' + variants.join(' | ') + ') => JSX.Element;';
  });

  return ['export {};', 'declare global { namespace JSX { interface Element {} }', 'type InstalledDocumentType = ' + names + ';', ...components, '}'].join('\n') + '\n';
}
