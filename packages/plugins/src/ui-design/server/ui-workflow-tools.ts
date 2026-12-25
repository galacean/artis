import { workflowTools } from '../manifest.js';
import { createUIDesignRequestJSONSchema } from '../protocol.js';

export function createUIWorkflowTools (): Record<string, unknown>[] {
  const workflowId = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' };

  return [
    {
      type: 'function',
      function: {
        name: workflowTools.start.name,
        description: 'Start a UI design workflow when the user requests a UI prototype, visual concept, design system, or changes to a UI page. For a revision, first call ui_workflow_read without workflowId and use the exact recentArtifacts values inside request.targetArtifact={id,revision} and, only if present, request.sourceWorkflowId=<workflowId>. Imported designs have no source workflow. Canvas item IDs are not artifact or workflow IDs. Resuming an unfinished workflow must use ui_workflow_resume, not start.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['request', 'message'],
          properties: {
            request: createUIDesignRequestJSONSchema(),
            message: { type: 'string', minLength: 1, maxLength: 16_000 },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: workflowTools.resume.name,
        description: 'Resume a non-terminal UI workflow in the current conversation. Pass only the exact workflowId from a workflow result; completed workflows cannot be resumed.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['workflowId'],
          properties: { workflowId },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: workflowTools.agent_response.name,
        description: 'Submit a response to the exact pending UI workflow action.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['workflowId', 'actionId', 'stateVersion', 'response'],
          properties: {
            workflowId,
            actionId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' },
            stateVersion: { type: 'integer', minimum: 0 },
            response: { type: 'object' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: workflowTools.read.name,
        description: 'Without workflowId, read project options and recent published UI artifacts in this project, including each owner workflowId for revisions. With artifactId and revision, read a published entry and get its workspacePath when available. With workflowId, read current UI workflow state and bounded draft context. IDs must come from tool results, never Canvas items or draft cards.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            workflowId,
            artifactId: workflowId,
            revision: { type: 'integer', minimum: 1 },
            after: { type: 'integer', minimum: -1 },
            limit: { type: 'integer', enum: [1] },
          },
        },
      },
    },
  ];
}
