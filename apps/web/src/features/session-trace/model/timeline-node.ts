import type { MediaTaskRecord, ModelRequestInfo, RunSSEEvent } from '@galacean/artis-app-protocol';

export type TimelineNodeKind =
  | 'user-input'
  | 'run-meta'
  | 'run-start'
  | 'thinking-stream'
  | 'text-stream'
  | 'tool-call'
  | 'tool-result'
  | 'canvas-proposal'
  | 'media-task'
  | 'ui-workflow'
  | 'ui-draft'
  | 'ui-artifact'
  | 'interaction-request'
  | 'interaction-result'
  | 'creative-session'
  | 'canvas-render'
  | 'canvas-export'
  | 'status'
  | 'usage'
  | 'diagnostic'
  | 'error'
  | 'run-end'
  | 'model-request'
  | 'unclassified'

export type TimelineTone = 'default' | 'info' | 'success' | 'warning' | 'danger' | 'muted'

export type TimelineNode = {
  id: string;
  kind: TimelineNodeKind;
  runId?: string;
  messagePosition: number;
  firstEventId?: number;
  lastEventId?: number;
  occurredAt: string;
  endedAt?: string;
  title: string;
  summary?: string;
  detail?: string;
  streamText?: string;
  eventCount: number;
  tone: TimelineTone;
  mediaTask?: MediaTaskRecord;
  modelRequest?: ModelRequestInfo;
  raw: RunSSEEvent[];
}
