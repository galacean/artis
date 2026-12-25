import type { WORKSPACE_PROTOCOL_VERSION } from './protocol-version.js';

/** Serializes the element describing the artwork projected onto the canvas, excluding Artis data during transmission. */
export type CanvasItem = {
  id: string;
  type: 'sprite' | 'video' | 'text' | 'group' | 'card';
  name?: string;
  parentId?: string;
  visible?: boolean;
  duration?: number;
  property: Record<string, unknown>;
  extension?: Record<string, unknown>;
};
/** The issue found in the work can be located by the work, file, and line number. */
export type Diagnostic = {
  code: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
  workId?: string;
  severity?: 'error' | 'warning';
  nodeId?: string;
};
/** The path, content hash, byte count, and media type of the referenced resources. */
export type Resource = {
  path: string;
  hash: string;
  size: number;
  mediaType: string;
};
/** The source file path, content hash, and byte count of the file that participates in the build process. */
export type SourceFile = {
  path: string;
  hash: string;
  size: number;
};
/** A candidate version for a single update or deletion, including the baseline, input fingerprint, and file list. */
export type Generation = {
  protocolVersion: typeof WORKSPACE_PROTOCOL_VERSION;
  id: string;
  workspaceId: string;
  workId: string;
  operation: 'upsert' | 'delete';
  baseHash: string | null;
  inputHash: string;
  createdAt: string;
  items: CanvasItem[];
  resources: Resource[];
  sources: SourceFile[];
};
/** The synchronization result after the candidate version is submitted, distinguishing between saved and conflicting versions. */
export type Synchronization = { generationId: string; status: 'saved' | 'conflict'; revision?: number; message?: string };
/** The current check status, candidate version, issue, and synchronization result for a single piece of work. */
export type WorkState = {
  workId: string;
  file: string;
  status: 'checking' | 'ready' | 'invalid' | 'missing';
  inputHash?: string;
  generation?: Generation;
  diagnostics: Diagnostic[];
  synchronization?: Synchronization;
};
/** Store the previous known content hash, deletion flag, and output path. */
export type WorkBaseline = { workId: string; hash: string; deleted: boolean; outputClaims?: string[] };
/** The file name of the command file used in the workspace, supporting AGENTS.md and CLAUDE.md. */
export type WorkspaceInstructionFormat = 'AGENTS.md' | 'CLAUDE.md';
/** The progress, status, and diagnostic results of the work area instance at a specific moment. */
export type RuntimeState = {
  protocolVersion: typeof WORKSPACE_PROTOCOL_VERSION;
  instanceId: string;
  workspaceId: string;
  status: 'starting' | 'checking' | 'ready' | 'invalid' | 'closed';
  validationId?: number;
  resourceToken?: string;
  works: WorkState[];
  diagnostics: Diagnostic[];
  storage?: WorkspaceStorageStats;
};
/** Collect statistics on candidate versions, cache usage, and the latest cleanup results. */
export type WorkspaceStorageStats = {
  checkedAt: string;
  generations: number;
  cacheObjects: number;
  cacheBytes: number;
  removedGenerations: number;
  removedCacheFiles: number;
};
/** Update the workspace status based on instance and order. */
export type WorkspaceEvent = {
  instanceId: string;
  seq: number;
  type: 'state';
  state: RuntimeState;
};
/** Write or delete requests with an expected file hash, content is null to delete the file. */
export type FileChange = {
  path: string;
  expectedHash: string | null;
  content: string | null;
  encoding?: 'base64';
};
/** When direct merging of local drafts with upstream files is not possible, the path and version information should be preserved. */
export type WorkspaceConflict = {
  path: string;
  acceptedHash: string | null;
  revision: number;
  upstreamPath?: string;
};
/** Record the accepted version hash and draft hash after handling file conflicts. */
export type WorkspaceResolution = {
  path: string;
  acceptedHash: string | null;
  draftHash: string | null;
};
/** Merge the draft and upstream content bound to the review, reusing the `reviewId` when submitting the merge. */
export type WorkspaceConflictReview = {
  reviewId: string;
  path: string;
  draft: string | null;
  upstream: string | null;
};
/** Limit the size of a single file to a byte budget of the entire workspace. */
export type WorkspaceConfig = {
  maxFileBytes?: number;
  maxTotalBytes?: number;
};
/** The extension key for storing metadata of the workspace artwork in the canvas element. */
export const WORKSPACE_EXTENSION = 'artisWorkspace';
/** Construct a reference that can be passed between works using a resource content hash. */
export function resourceReference(hash: string): string { return `artis-resource:${hash}`; }
/** Read content hash from project resource reference, returning `undefined` on format mismatch. */
export function referenceHash(reference: string): string | undefined {
  return /^artis-resource:([a-f0-9]{64})(?:\.[a-z0-9]+)?$/.exec(reference)?.[1];
}
/** Return the error when the workspace operation fails, including business code and response status. */
export class WorkspaceError extends Error {
  constructor(readonly code: string, message: string, readonly status = 422, options?: ErrorOptions) { super(message, options); }
}
