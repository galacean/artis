import type { ItemSchema } from '@galacean/artis';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { AppClient } from '../../shared/api/app-client';

export type CanvasSaveStatus = 'loading' | 'dirty' | 'saved' | 'failed';
export type CanvasRunCapture = { canvasRevision: number; canvasVersion: number; contentHash: string; snapshot: CanvasSnapshot };
export type CanvasProposalCapture = { snapshot: CanvasSnapshot; items: ItemSchema[]; mutationId: string; expectedVersion: number; expectedHash: string | null };

export type CanvasSessionOptions = {
  projectId: string;
  client: Pick<AppClient, 'getCanvas'>;
  getItems(): ItemSchema[];
  getSnapshot(items?: ItemSchema[]): Promise<CanvasSnapshot>;
  onStatus(status: CanvasSaveStatus): void;
  onError(message?: string): void;
  onSnapshot(snapshot: CanvasSnapshot): void;
};
