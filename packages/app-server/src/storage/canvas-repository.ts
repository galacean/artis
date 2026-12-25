import { createHash } from 'node:crypto';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type {
  CanvasDocumentResponse,
  CanvasInspectRequest,
  CanvasInspectResponse,
  PutCanvasRequest,
  PutCanvasResponse,
} from '@galacean/artis-app-protocol';

/** Canvas persistence contract shared by HTTP routes and Agent runtimes. */
export interface CanvasRepository {
  get(projectId: string): Promise<CanvasDocumentResponse | undefined>;
  inspect(projectId: string, input: CanvasInspectRequest): Promise<CanvasInspectResponse | undefined>;
  commit(projectId: string, input: Omit<PutCanvasRequest, 'protocolVersion'>, source?: { runId?: string; proposalId?: string }): Promise<PutCanvasResponse>;
}

export class CanvasVersionConflictError extends Error {
  readonly code = 'CANVAS_VERSION_CONFLICT';

  constructor (readonly version: number, readonly contentHash: string | null) {
    super('Canvas changed. Read the current project state before committing again.');
    this.name = 'CanvasVersionConflictError';
  }
}

export function canvasContentHash (items: CanvasDocumentResponse['items']): string {
  return createHash('sha256').update(canonicalSerialize(items)).digest('hex');
}
