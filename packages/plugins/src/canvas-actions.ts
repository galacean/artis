import type { ItemSchema } from '@galacean/artis';
import type { DocumentContext } from '@galacean/artis-app-client/renderer';

/** Show the action in a toolbar or context menu; only trusted host code may register actions. */
export type CanvasActionPlacement = 'toolbar' | 'context-menu';
/** Accessing, downloading, and previewing documentation during canvas operations. */
export interface CanvasActionContext {
  config: Readonly<import('@galacean/artis-app-protocol').PluginValues>;
  projectId: string;
  item: ItemSchema;
  signal: AbortSignal;
  /** Resolve documents only for actions requiring files; native images/text have no associated document. */
  document(): DocumentContext;
  download(name: string, blob: Blob): void;
  preview(load: () => Promise<Blob>): Promise<void>;
}
/** The host can display the available operations in the canvas toolbar or right-click menu. */
export interface CanvasAction {
  id: string;
  label: string;
  icon: 'play-circle' | 'zip' | 'swatchbook' | 'export' | 'download' | 'edit';
  group?: 'export';
  placements: readonly CanvasActionPlacement[];
  run(context: CanvasActionContext): Promise<void> | void;
}
/** Return an extension function that applies the operation to the current canvas element. */
export type CanvasActionProvider = (item: ItemSchema) => readonly CanvasAction[];
