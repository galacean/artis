import type { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { RunSSEEvent } from './events';
import type { RunStatus } from './api';
import type { AssetAttachment } from './media';
import type { TitleInput, TitleSource } from './title';

/** Session list identifier, title, and update time information. */
export type ConversationSummary = {
  id: string;
  projectId: string;
  title: string;
  titleSource: TitleSource;
  messageCount: number;
  runStatus?: RunStatus;
  createdAt: string;
  updatedAt: string;
}

/** List the summary collection returned by the project session. */
export type ConversationListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversations: ConversationSummary[];
}

/** Data required to establish a session within the project. */
export type CreateConversationRequest = TitleInput & {
  protocolVersion: typeof PROTOCOL_VERSION;
}

/** Retrieve session information returned by a single session. */
export type ConversationResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  conversation: ConversationSummary;
}

/** Modify fields submitted for the existing conversation. */
export type UpdateConversationRequest = {
  protocolVersion: typeof PROTOCOL_VERSION;
  title: string;
}

export type AnnotationPoint = [number, number];
export type AnnotationMetadataValue = string | number | boolean | null;
export type AnnotationMetadata = Record<string, AnnotationMetadataValue>;
export type AnnotationControlValue = string | boolean | number;
/** Viewer object identity is scoped to the real canvas item in elementIds. */
export type AnnotationSubject = {
  surfaceId: string;
  id: string;
  label?: string;
  role?: string;
  metadata?: AnnotationMetadata;
  version?: string;
  /** Left, top, width and height in fractions of the owning card. */
  rect?: [number, number, number, number];
};
export type AnnotationControlChange = {
  id: string;
  label: string;
  reference?: string;
  previous: AnnotationControlValue;
  value: AnnotationControlValue;
};
export type CanvasAnnotation = {
  id: string;
  text: string;
  space: 'element' | 'canvas';
  elementIds: string[];
  /** One point or the four corners in clockwise order. Element coordinates are normalized. */
  points: AnnotationPoint[];
  label?: string;
  workId?: string;
  generationId?: string;
  subject?: AnnotationSubject;
  controls?: AnnotationControlChange[];
};

export type CanvasAnnotations = {
  notes: CanvasAnnotation[];
  schematic?: boolean;
};

/** Persistent and replayable message records in session history. */
export type ChatMessageRecord = {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  events: RunSSEEvent[];
  runId?: string;
  runStatus?: RunStatus;
  lastRunEventId?: number;
  runtimeId?: string;
  providerProfileId?: string;
  clientRequestId?: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  endedAt?: string;
  attachments?: AssetAttachment[];
  canvasElementIds?: string[];
  annotations?: CanvasAnnotations & { hasPreview?: boolean };
}

/** Retrieve the collection of message records from the session message history. */
export type MessageListResponse = {
  protocolVersion: typeof PROTOCOL_VERSION;
  messages: ChatMessageRecord[];
  nextBeforePosition?: number;
}
