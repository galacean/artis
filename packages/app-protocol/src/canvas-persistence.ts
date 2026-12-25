import type { CanvasDocument, PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';

/** The serialization data of canvas elements, which the server can read and write without loading the browser engine. */
export type CanvasItemData = {
  id?: string;
  name?: string;
  type: string;
  property: object;
  extension?: Record<string, unknown>;
};

/** The server reads the canvas document and version information, allowing for specifying the element type. */
export type CanvasDocumentResponse<Item = CanvasItemData> = {
  protocolVersion: typeof PROTOCOL_VERSION;
  projectId: string;
  exists: boolean;
  items: Item[];
  version: number;
  contentHash: string | null;
  savedAt?: string;
}

/** The request to write the current canvas content into the project. */
export type PutCanvasRequest<Item = CanvasItemData> = {
  protocolVersion: typeof PROTOCOL_VERSION;
  /** The unique identifier written this time remains unchanged even when the same request is retried. */
  mutationId: string;
  /** This modification is based on the current server version, used for detecting concurrent modifications. */
  expectedVersion: number;
  /** The corresponding content hash of the baseline version, initially saved with the null value from the read result. */
  expectedHash: string | null;
  items: Item[];
}

/** The version information of the canvas saved after the canvas is saved. */
export type PutCanvasResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  status: 'unchanged' | 'saved';
  version: number;
  contentHash: string;
  savedAt?: string;
  /** Incremental updates to be merged by collaborative client after submission. */
  collaborationUpdate?: string;
}

/** Check the canvas elements based on the target, type, or pagination conditions. */
export type CanvasInspectRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  elementIds?: string[];
  types?: string[];
  offset?: number;
  limit?: number;
}

/** The canvas check obtained elements description and corresponding version. */
export type CanvasInspectResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  projectId: string;
  canvasVersion: number;
  canvasContentHash: string;
  document: CanvasDocument;
}
