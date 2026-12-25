/** The protocol version used for generating or validating canvas messages. */
export const PROTOCOL_VERSION = 1 as const;

/** Scalar values that can be directly serialized, including null. */
export type JSONPrimitive = boolean | number | string | null
/** The protocol allows JSON values to be transmitted, supporting nested objects and arrays. */
export type JSONValue = JSONPrimitive | JSONValue[] | { [key: string]: JSONValue }
/** A JSON object that can be transmitted as a command parameter or an element attribute. */
export type JSONObject = Record<string, JSONValue>

/** The rectangular range of an element in the canvas or viewport coordinate system. */
export type CanvasBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Elements that can be passed to the Agent, including hierarchy, properties, and optional resources and runtime information. */
export type CanvasElement = {
  id: string;
  type: string;
  name?: string;
  parentId?: string;
  childrenIds?: string[];
  visible: boolean;
  locked: boolean;
  zIndex?: number;
  properties: JSONObject;
  bounds?: { canvas?: CanvasBounds; view?: CanvasBounds };
  assets?: { resourceUrls?: string[]; projectPaths?: string[] };
  creative?: { prompt?: string; model?: string; references?: string[]; duration?: number; ratio?: string; resolution?: string; layerCount?: number };
  runtime?: { source: 'store' | 'effects'; runtimeId?: string; effectRootId?: string; visible?: boolean; editable?: boolean; persistent: boolean };
  omitted?: string[];
}

/** The collection of elements extracted from the snapshot may be truncated due to quantity limitations. */
export type CanvasDocument = {
  elements: CanvasElement[];
  runtimeLayers?: CanvasElement[];
  /** True when some items were not returned due to collection limits or further pages; absence then does not imply deletion. */
  truncated?: boolean;
  totalElementCount?: number;
}

/** The selected element, the target reference, and the current editing range. */
export type CanvasSelection = {
  selectedIds: string[];
  referencedIds?: string[];
  preselectedId?: string;
  focusedGroupId?: string;
  effectsEditRootId?: string;
}

/** The zoom factor and viewport offset during snapshot collection. */
export type CanvasViewport = {
  zoom: number;
  x: number;
  y: number;
}

/** The current canvas allows for the execution of commands, the maximum number of single-occurrence proposals, and the access scope to resources. */
export type CanvasCapabilities = {
  commands: string[];
  /** The command ID that can be combined into a single atomic operation. */
  atomicCommands?: string[];
  readOnly: boolean;
  /** Maximum commands allowed in one proposal; zero means commands cannot currently execute. */
  maxCommands: number;
  resourceUrlPolicy?: {
    allowedDomains: string[];
  };
}

/** A single collection of documents, selection areas, viewports, and command capabilities. Use the canvas version when submitting modifications. */
export type CanvasSnapshot = {
  protocolVersion: typeof PROTOCOL_VERSION;
  canvasRevision: number;
  snapshotId: string;
  capturedAt: string;
  document: CanvasDocument;
  selection: CanvasSelection;
  viewport: CanvasViewport;
  canvas?: { readOnly: boolean; playing?: boolean; currentTime?: number; background?: { type: string; value?: JSONValue } };
  history?: { canUndo: boolean; canRedo: boolean };
  capabilities: CanvasCapabilities;
}

/** Canvas Change Notification. By kind, documents, selection, viewport, session, and availability changes are distinguished. */
export type CanvasDelta =
  | {
    kind: 'document.changed';
    canvasRevision: number;
    snapshotId: string;
    affectedElementIds: string[];
    summary: string;
    origin: 'user' | 'agent' | 'history' | 'system';
  }
  | {
    kind: 'selection.changed';
    canvasRevision: number;
    snapshotId: string;
    selection: CanvasSelection;
  }
  | {
    kind: 'viewport.changed';
    canvasRevision: number;
    snapshotId: string;
    viewport: CanvasViewport;
  }
  | {
    kind: 'session.changed';
    canvasRevision: number;
    snapshotId: string;
    affectedElementIds: string[];
  }
  | {
    kind: 'canvas.availability';
    available: boolean;
    reason?: string;
  }

/** A command invocation in the proposal, containing an instance identifier, parameters, and target element. */
export type CanvasCommand = {
  commandId: string;
  commandInstanceId: string;
  args: JSONObject;
  targetIds?: string[];
}

/** The agent is based on a specific canvas version for a set of pending review commands. */
export type CanvasCommandProposal = {
  /** When retrying the same proposal, keep the unchanged, and generate a new ID after modifying the content. */
  proposalId: string;
  runId: string;
  /** Generate a snapshot version based on the proposal. The canvas needs to be re-read after changes. */
  baseCanvasRevision: number;
  intent: string;
  risk: 'low' | 'medium' | 'high';
  requiresConfirmation: boolean;
  commands: CanvasCommand[];
}

/** The proposal or the execution status of a single command. Please read and generate a new proposal after receiving a stale snapshot. */
export type CanvasCommandStatus = 'applied' | 'rejected' | 'stale' | 'failed' | 'unsupported'

/** Log the associated execution result for the command instance identifier, and read the error code upon failure. */
export type CanvasCommandItemResult = {
  commandInstanceId: string;
  status: CanvasCommandStatus;
  affectedElementIds?: string[];
  details?: JSONObject;
  errorCode?: string;
}

/** Compare the IDs of added, deleted, and modified elements obtained from two snapshots. The results may be incomplete after snapshot truncation. */
export type CanvasDocumentDiff = {
  createdIds: string[];
  deletedIds: string[];
  changedIds: string[];
  incomplete: boolean;
  includesLaterChanges?: boolean;
}

/** Execute the proposed canvas version, command results, and document changes. */
export type CanvasCommandResult = {
  proposalId: string;
  status: CanvasCommandStatus;
  previousCanvasRevision: number;
  canvasRevision: number;
  persistent?: boolean;
  commands: CanvasCommandItemResult[];
  affectedElementIds: string[];
  beforeSnapshot?: CanvasSnapshot;
  snapshot: CanvasSnapshot;
  documentDiff?: CanvasDocumentDiff;
  recovery?: { status: 'rolled-back' | 'incomplete' };
  errorCode?: string;
}

/** Send the canvas context to the specified session and task, carrying snapshots or increments by kind. */
export type CanvasContextUpdate = {
  protocolVersion: typeof PROTOCOL_VERSION;
  runId: string;
  conversationId: string;
  canvasRevision: number;
  sequence?: number;
  kind: 'delta' | 'snapshot';
  delta?: CanvasDelta;
  snapshot?: CanvasSnapshot;
}
