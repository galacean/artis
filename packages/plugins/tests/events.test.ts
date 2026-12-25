import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import * as v from 'valibot';
import { isUIHTMLQualityReport, parseUIDesignRequest } from '../src/ui-design/protocol.js';
import type { UIHTMLQualityReport } from '../src/ui-design/protocol.js';
import { designEventSchema } from '../src/ui-design/events.js';

const parse = (input: { payload: unknown; [key: string]: unknown }) => v.safeParse(designEventSchema, input.payload);

const report: UIHTMLQualityReport = {
  schemaVersion: 1, rulesetVersion: '1', sourceHash: 'a'.repeat(64),
  designSystem: { id: 'builtin:artis-standard', revision: 1, contentHash: 'b'.repeat(64) },
  findings: [{ ruleId: 'image-alt', severity: 'warning', message: 'Missing alternative text.', suggestion: 'Add an alt attribute.', evidence: { file: 'index.html', snippet: '<img>' } }],
};

describe('HTML quality report protocol', () => {
  it('accepts selected report findings only for an HTML revision', () => {
    const request = {
      output: 'html', device: 'desktop', targetArtifact: { id: 'artifact-1', revision: 2 }, revisionMode: 'replace-selected',
      qualityRevision: { sourceHash: report.sourceHash, findingIndexes: [0, 2] },
    };

    expect(parseUIDesignRequest(request)).toEqual(request);
    for (const invalid of [
      { ...request, output: 'image' },
      { ...request, targetArtifact: undefined },
      { ...request, revisionMode: 'new-variant' },
      { ...request, qualityRevision: { sourceHash: 'stale', findingIndexes: [0] } },
      ...[[], [-1], [27], [0.5], [0, 0]].map(findingIndexes => ({ ...request, qualityRevision: { sourceHash: report.sourceHash, findingIndexes } })),
    ]) {
      expect(() => parseUIDesignRequest(invalid)).toThrow();
    }
  });

  it('preserves bounded advisory findings in persisted SSE artifact events', () => {
    const result = parse({
      type: 'agent', protocolVersion: PROTOCOL_VERSION, eventId: 1, runId: 'run-1', occurredAt: new Date().toISOString(),
      payload: { type: 'ui_artifact', workflowId: 'workflow-1', status: 'planned',
        artifact: { id: 'artifact-1', revision: 1, contentHash: 'c'.repeat(64), kind: 'html', renderer: 'html', title: 'Page', quality: report },
        artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'c'.repeat(64) },
      },
    });

    expect(result.success).toBe(true);
    if (result.success && result.output.type === 'ui_artifact') {
      expect(result.output.artifact.quality).toEqual(report);
    }
  });

  it.each([
    { ...report, sourceHash: 'stale' },
    { ...report, designSystem: { ...report.designSystem, id: 'invalid-id' } },
    { ...report, findings: Array(28).fill(report.findings[0]) },
    { ...report, findings: [{ ...report.findings[0], severity: 'P0' }] },
    { ...report, findings: [{ ...report.findings[0], ruleId: 'purple-forbidden' }] },
    { ...report, findings: [{ ...report.findings[0], evidence: { file: 'index.html', snippet: 'x'.repeat(241) } }] },
  ])('rejects invalid or unbounded reports', value => {
    expect(isUIHTMLQualityReport(value)).toBe(false);
  });

  it('rejects quality reports attached to non-HTML artifact SSE events', () => {
    const result = parse({
      type: 'agent', protocolVersion: PROTOCOL_VERSION, eventId: 1, runId: 'run-1', occurredAt: new Date().toISOString(),
      payload: { type: 'ui_artifact', workflowId: 'workflow-1', status: 'planned',
        artifact: { id: 'artifact-1', revision: 1, contentHash: 'c'.repeat(64), kind: 'image', renderer: 'image', title: 'Banner', quality: report },
        artifactRef: { id: 'artifact-1', revision: 1, contentHash: 'c'.repeat(64) },
      },
    });

    expect(result.success).toBe(false);
  });
  it('validates UI workflow, draft, and artifact events', () => {
    const common = {
      protocolVersion: PROTOCOL_VERSION,
      eventId: 4,
      occurredAt: '2026-09-10T00:00:00.000Z',
      runId: 'run-1',
      type: 'agent',
    } as const;
    const artifact = {
      id: 'artifact-1',
      revision: 1,
      contentHash: 'c'.repeat(64),
      kind: 'html',
      renderer: 'html',
      title: 'Task board',
    };

    expect(parse({
      ...common,
      payload: { type: 'ui_workflow', workflowId: 'workflow-1', status: 'running', stage: 'planning', progress: 0.25 },
    }).success).toBe(true);
    expect(parse({
      ...common,
      payload: { type: 'ui_workflow', workflowId: 'workflow-1', status: 'paused', stage: 'write_html_chunk', progress: 0.4 },
    }).success).toBe(true);
    expect(parse({
      ...common,
      payload: { type: 'ui_draft', workflowId: 'workflow-1', draftRevision: 0, lastChunkIndex: 2, phase: 'streaming' },
    }).success).toBe(true);
    expect(parse({
      ...common,
      payload: { type: 'ui_draft', workflowId: 'workflow-1', draftRevision: 0, lastChunkIndex: -1, phase: 'streaming' },
    }).success).toBe(true);
    expect(parse({
      ...common,
      payload: { type: 'ui_draft', workflowId: 'workflow-1', draftRevision: 0, lastChunkIndex: -2, phase: 'streaming' },
    }).success).toBe(false);
    expect(parse({
      ...common,
      payload: {
        type: 'ui_artifact',
        workflowId: 'workflow-1',
        artifact,
        artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
        logicalViewport: { width: 390, height: 844 },
        status: 'planned',
      },
    }).success).toBe(true);
    expect(parse({
      ...common,
      payload: {
        type: 'ui_artifact',
        workflowId: 'workflow-1',
        artifact,
        artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
        logicalViewport: { width: 0, height: 844 },
        status: 'planned',
      },
    }).success).toBe(false);
    expect(parse({
      ...common,
      payload: { type: 'ui_workflow', workflowId: 'workflow-1', status: 'running', stage: 'planning', progress: 1.1 },
    }).success).toBe(false);
  });

});
