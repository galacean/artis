import * as v from 'valibot';
import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import { uiHTMLQualityReportSchema } from './protocol.js';
import type { UIArtifactRef, UIArtifactSummary } from './protocol.js';

const boundedString = v.pipe(v.string(), v.minLength(1), v.maxLength(200));
const finiteNumber = v.pipe(v.number(), v.finite());
const positiveInteger = v.pipe(finiteNumber, v.integer(), v.minValue(1));
const nonNegativeInteger = v.pipe(finiteNumber, v.integer(), v.minValue(0));

export type UIEvent =
  | {
    type: 'ui_workflow';
    workflowId: string;
    status: 'running' | 'paused' | 'completed' | 'failed' | 'canceled';
    stage: string;
    progress: number;
  }
  | {
    type: 'ui_draft';
    workflowId: string;
    draftRevision: number;
    lastChunkIndex: number;
    phase: 'streaming' | 'paused' | 'complete' | 'error';
  }
  | {
    type: 'ui_artifact';
    workflowId: string;
    artifact: UIArtifactSummary;
    artifactRef: UIArtifactRef;
    logicalViewport?: { width: number; height: number };
    status: 'planned' | 'attached' | 'attach-failed';
  };

export const designEventSchema = v.union([
  v.strictObject({
    type: v.literal('ui_workflow'),
    workflowId: boundedString,
    status: v.picklist(['running', 'paused', 'completed', 'failed', 'canceled']),
    stage: boundedString,
    progress: v.pipe(finiteNumber, v.minValue(0), v.maxValue(1)),
  }),
  v.strictObject({
    type: v.literal('ui_draft'),
    workflowId: boundedString,
    draftRevision: nonNegativeInteger,
    lastChunkIndex: v.pipe(finiteNumber, v.integer(), v.minValue(-1)),
    phase: v.picklist(['streaming', 'paused', 'complete', 'error']),
  }),
  v.pipe(v.strictObject({
    type: v.literal('ui_artifact'),
    workflowId: boundedString,
    artifact: v.strictObject({
      id: boundedString,
      revision: positiveInteger,
      contentHash: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
      kind: v.picklist(['html', 'image', 'design-system']),
      renderer: v.picklist(['html', 'image', 'design-system']),
      title: boundedString,
      quality: v.optional(uiHTMLQualityReportSchema),
    }),
    artifactRef: v.strictObject({
      id: boundedString,
      revision: positiveInteger,
      contentHash: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
    }),
    logicalViewport: v.optional(v.strictObject({
      width: v.pipe(finiteNumber, v.integer(), v.minValue(1), v.maxValue(8192)),
      height: v.pipe(finiteNumber, v.integer(), v.minValue(1), v.maxValue(8192)),
    })),
    status: v.picklist(['planned', 'attached', 'attach-failed']),
  }), v.check(event => event.artifact.quality === undefined || event.artifact.kind === 'html', 'Only HTML artifacts may carry an HTML quality report.')),
]);

/** Package the design flow message into a plugin event that can be carried by a host that lacks a corresponding decoder. */
export function designEvent(event: UIEvent): Extract<AgentRunEventPayload, { type: 'plugin' }> {
  const { type, ...data } = v.parse(designEventSchema, event);
  const summary = event.type === 'ui_artifact' ? event.artifact.title : event.type === 'ui_draft' ? event.phase : event.stage;

  return { type: 'plugin', pluginId: 'ui-design', version: 1, name: type, summary, data };
}

/** Convert plugin events to interface design workflow messages. */
export function decodeDesignEvent(event: AgentRunEventPayload): Exclude<AgentRunEventPayload, { type: 'plugin' }> | UIEvent {
  if (event.type !== 'plugin') { return event; }
  if (event.pluginId === 'ui-design' && event.version === 1) {
    const result = v.safeParse(designEventSchema, { ...event.data, type: event.name });

    if (result.success) { return result.output; }
  }

  return { type: 'status', status: event.pluginId, message: event.summary };
}
