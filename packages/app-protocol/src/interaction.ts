import type { PROTOCOL_VERSION, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { SupportedLocale } from './locale';

/** Get the current handling state of the interaction request. */
export type InteractionState = 'pending' | 'answered' | 'superseded' | 'canceled'

/** Options to be referenced by ID when submitting an answer. */
export type InteractionOption = {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
  value?: Record<string, unknown>;
}

/** Fields requiring user input or selection, along with input constraints. */
export type InteractionField = {
  fieldId: string;
  factKey: string;
  label: string;
  description?: string;
  required: boolean;
} & (
  | { type: 'single-select'; options: InteractionOption[]; allowCustom?: boolean }
  | { type: 'multi-select'; options: InteractionOption[]; allowCustom?: boolean; minSelected?: number; maxSelected?: number }
  | { type: 'text' | 'textarea'; minLength?: number; maxLength?: number }
  | { type: 'number'; min?: number; max?: number; step?: number }
  | { type: 'boolean' }
  | { type: 'content-review'; maxLength?: number }
)

/** A question page consisting of a set of interactive fields. */
export type QuestionPage = { pageId: string; fields: InteractionField[] }

/** Shared session identifier, source task, and version information for interactive requests. */
export type InteractionBase = {
  protocol: 'artis-interaction';
  version: 1;
  interactionId: string;
  interactionVersion: number;
  sessionId: string;
  projectId: string;
  conversationId: string;
  sourceRunId: string;
  briefVersion: number;
  title: string;
  description?: string;
}

/** Tasks require users to respond to versioned interaction requests. */
export type InteractionRequest = InteractionBase & { kind: 'collect'; pages: QuestionPage[] }

/** Interactions without host allocation of identifiers, sessions, and versions. */
export type InteractionRequestDraft = Omit<InteractionRequest, 'protocol' | 'version' | 'interactionId' | 'interactionVersion' | 'sessionId' | 'projectId' | 'conversationId' | 'sourceRunId' | 'briefVersion'>

/** The value of a single answer is categorized by kind, option, text, number, and boolean value. */
export type InteractionAnswerValue =
  | { kind: 'option'; optionId: string }
  | { kind: 'options'; optionIds: string[] }
  | { kind: 'custom' | 'text'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }

/** Update records that associate the field ID from the interactive form with the user's answer. */
export type FieldAnswer = { fieldId: string; value: InteractionAnswerValue }

/** The user's response to a specific interaction request. */
export type InteractionResponse = {
  protocol: 'artis-interaction';
  version: 1;
  interactionId: string;
  expectedInteractionVersion: number;
  expectedBriefVersion: number;
  clientRequestId: string;
} & (
  | { action: 'submit'; answers: FieldAnswer[] }
  | { action: 'revise'; message: string }
  | { action: 'cancel' }
)

/** Data used when submitting interaction responses to the service. */
export type InteractionResponseSubmission = {
  protocolVersion: typeof PROTOCOL_VERSION;
  response: InteractionResponse;
  locale?: SupportedLocale;
  canvasCapture?: {
    canvasRevision: number;
    canvasVersion: number;
    canvasContentHash: string;
    canvasSnapshot: CanvasSnapshot;
  };
}
