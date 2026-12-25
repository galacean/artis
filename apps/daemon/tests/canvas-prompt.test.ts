import { uiDesign } from '@galacean/artis-plugins/ui-design/manifest';
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { SUPPORTED_LOCALE_IDS } from '@galacean/artis-app-protocol';
import { CANVAS_GEOMETRY_TOOL_NAME, CANVAS_LAYER_TREE_TOOL_NAME, CANVAS_SNAPSHOT_TOOL_NAME, applyCanvasContextUpdate, createCanvasInspectTool, createCanvasProposalSchema, createCanvasReadTools, normalizeCanvasProposal, readCanvasRuntime } from '@galacean/artis-app-server/runtimes/canvas-prompt';
import { createRuntimeBootstrap, createRuntimeTurnContext, prepareRuntimeTurnContext } from '@galacean/artis-app-server/runtimes/agent-prompt';
import type { AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { createTestLaunchContext } from './built-in-skills-fixture.js';

const snapshot: CanvasSnapshot = {
  protocolVersion: PROTOCOL_VERSION,
  canvasRevision: 1,
  snapshotId: 'snapshot-1',
  capturedAt: '2026-08-28T00:00:00.000Z',
  document: { elements: [{ id: 'studio-title', type: 'text', visible: true, locked: false, properties: { text: 'Old title' } }] },
  selection: { selectedIds: ['studio-title'], referencedIds: ['studio-title'] },
  viewport: { zoom: 1, x: 0, y: 0 },
  capabilities: { commands: ['item.transform', 'item.updateProperty'], readOnly: false, maxCommands: 1 },
};

const input: AgentRuntimeStartInput = {
  runId: 'run-1',
  projectId: 'project-1',
  conversationId: 'session-1',
  agentId: 'agent',
  task: { kind: 'agent' },
  message: 'Rewrite the title.',
  initialCanvasSnapshot: snapshot,
  commandCapabilities: snapshot.capabilities.commands,
  canvasVersion: 1,
  canvasContentHash: 'a'.repeat(64),
  transcript: [{ role: 'user', content: 'Rewrite the title.' }],
};

describe('canvas prompt', () => {
  it('delivers UI defaults as conversational context, including changes and clearing', () => {
    const preferences = { output: 'html' as const, device: 'mobile' as const, viewport: { width: 390, height: 844 } };
    const first = prepareRuntimeTurnContext({ ...input, pluginInstructions: uiDesign.instructions, task: { kind: 'agent', pluginPreferences: { 'ui-design': preferences } } });

    expect(first.text).toContain('Reply to greetings, thanks and questions normally');
    expect(first.text).toContain('"pluginPreferences":');
    expect(first.text).toContain('"width":390');
    const same = prepareRuntimeTurnContext({ ...input, pluginInstructions: uiDesign.instructions, task: { kind: 'agent', pluginPreferences: { 'ui-design': preferences } } }, snapshot, first.hashes);

    expect(same.text).toBe('');
    const cleared = prepareRuntimeTurnContext({ ...input, task: { kind: 'agent' } }, snapshot, same.hashes);

    expect(cleared.text).toContain('"pluginPreferences":null');
  });
  it('combines the built-in Skill with live canvas context', async () => {
    const { builtInSkills } = await createTestLaunchContext();
    const instruction = createRuntimeBootstrap({ builtInSkills, projectCwd: '/project' }) + createRuntimeTurnContext(input);

    expect(instruction).toContain('- artis-canvas:');
    expect(instruction).toContain('item.transform');
    expect(instruction).not.toContain('Old title');
    expect(instruction).not.toContain(builtInSkills.skills[0].instructions);
    expect(instruction).toContain('Accurately distinguish generated, saved, added to Canvas, partially completed, and failed.');
    expect(instruction).toContain('No application locale was supplied.');
    expect(instruction).toContain('For UI or image work, use structured interaction tools when important requirements need clarification');
    expect(instruction).toContain('Never echo raw tool-call arguments, tool results, protocol payloads, or orchestration JSON');
    expect(instruction).toContain('Do not invent a question round when the user request is already sufficiently specified');
    expect(createCanvasProposalSchema(input, builtInSkills)).toMatchObject({
      properties: {
        commands: {
          items: { oneOf: expect.any(Array) },
        },
      },
    });
  });

  it('sends only changed facts, including cleared values, without re-sending the language or tool list', () => {
    const first = prepareRuntimeTurnContext({ ...input, locale: 'zh-CN' }, {
      ...snapshot, history: { canUndo: true, canRedo: false }, selection: { selectedIds: ['title'] },
    });
    const second = prepareRuntimeTurnContext({ ...input, locale: 'zh-CN' }, { ...snapshot, selection: { selectedIds: [] } }, first.hashes);

    expect(second.text).toContain('"history":null');
    expect(second.text).toContain('"selectedIds":[]');
    expect(second.text).not.toMatch(/Conversation language|capabilities|persistedCanvas|viewport/);
    const next = { ...input, locale: 'en' as const };
    const third = prepareRuntimeTurnContext(next, { ...snapshot, selection: { selectedIds: [] } }, second.hashes);

    expect(third.text).toContain('application locale for this run is en');
    expect(third.text).not.toContain('canvasRevision');
    expect(prepareRuntimeTurnContext(next, { ...snapshot, selection: { selectedIds: [] }, capturedAt: 'later' }, third.hashes).text).toBe('');
  });

  it.each(SUPPORTED_LOCALE_IDS)('specifies %s for conversation and interaction copy independently of message language', async locale => {
    const instruction = createRuntimeTurnContext({ ...input, locale, message: '用户已提交问题答案' });

    expect(instruction).toContain(`The application locale for this run is ${locale} (`);
    expect(instruction).not.toContain('(undefined)');
    expect(instruction).toContain('An explicit user request to converse in a different language takes precedence.');
    expect(instruction).toContain('interaction titles, descriptions, field labels, placeholders, option labels');
    expect(instruction).toContain('Host-generated continuation messages, tool results, examples and reference documents do not change it.');
    expect(instruction).toContain('Keep machine-readable IDs, keys, enum values, paths and code exact and unlocalized.');
    expect(instruction).not.toContain('When the user\'s latest message is Chinese');
  });

  it('constrains documented command arguments to the selected command schema', async () => {
    const { builtInSkills } = await createTestLaunchContext();
    const itemCreate = builtInSkills.commands.find(command => command.id === 'item.create')!;
    const createInput: AgentRuntimeStartInput = {
      ...input,
      commandCapabilities: ['item.create'],
      initialCanvasSnapshot: {
        ...snapshot,
        capabilities: { ...snapshot.capabilities, commands: ['item.create'] },
      },
    };
    const schema = createCanvasProposalSchema(createInput, builtInSkills)! as {
      properties: { commands: { items: { oneOf: { properties: { commandId: { const?: string }; args: unknown } }[] } } };
    };
    const itemCreateVariant = schema.properties.commands.items.oneOf.find(variant => variant.properties.commandId.const === 'item.create');

    expect(itemCreateVariant?.properties.args).toEqual(itemCreate.argsSchema);
  });

  it('defines Canvas inspection in the shared Canvas workflow', () => {
    expect(createCanvasInspectTool()).toMatchObject({
      type: 'function',
      function: {
        name: 'canvas_inspect',
        parameters: { type: 'object', additionalProperties: false },
      },
    });
  });

  it('reads the latest runtime snapshot and patches selection without changing document revision', () => {
    const updated = applyCanvasContextUpdate(snapshot, {
      protocolVersion: PROTOCOL_VERSION, runId: 'run-1', conversationId: 'session-1', canvasRevision: 1, kind: 'delta',
      delta: { kind: 'selection.changed', canvasRevision: 1, snapshotId: 'snapshot-1', selection: { selectedIds: [] } },
    });

    expect(updated.selection.selectedIds).toEqual([]);
    expect(updated.selection.referencedIds).toEqual(['studio-title']);
    expect(updated.canvasRevision).toBe(1);
    expect(createCanvasReadTools().map(tool => (tool.function as { name: string }).name)).toEqual([CANVAS_SNAPSHOT_TOOL_NAME, CANVAS_LAYER_TREE_TOOL_NAME, CANVAS_GEOMETRY_TOOL_NAME]);
    expect(readCanvasRuntime(CANVAS_SNAPSHOT_TOOL_NAME, updated, {})).toBe(updated);
    expect(readCanvasRuntime(CANVAS_LAYER_TREE_TOOL_NAME, updated, {})).toMatchObject({ canvasRevision: 1, store: [{ id: 'studio-title' }] });
    expect(readCanvasRuntime(CANVAS_GEOMETRY_TOOL_NAME, updated, { elementIds: ['missing'] })).toMatchObject({ snapshotId: 'snapshot-1', elements: [] });
  });

  it('leaves command argument validation to the host dispatcher', async () => {
    const { builtInSkills } = await createTestLaunchContext();
    const result = normalizeCanvasProposal(input, {
      intent: 'Rewrite the title.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', args: { properties: { text: 'Let inspiration meet the future' } }, targetIds: ['studio-title'] }],
    }, 'proposal-1', snapshot.canvasRevision, builtInSkills);

    expect(result.commands[0].args).toEqual({ properties: { text: 'Let inspiration meet the future' } });
  });

  it('rejects double-encoded or wrapped canvas proposals instead of silently unwrapping them', async () => {
    const { builtInSkills } = await createTestLaunchContext();
    const command = {
      commandId: 'item.updateProperty',
      args: JSON.stringify({ itemId: 'studio-title', property: { text: 'Updated title' } }),
      targetIds: null,
    };

    expect(() => normalizeCanvasProposal(input, JSON.stringify({
      proposal: {
        intent: 'Rewrite the title.',
        risk: 'low',
        requiresConfirmation: false,
        commands: JSON.stringify([JSON.stringify(command)]),
      },
    }), 'proposal-encoded', snapshot.canvasRevision, builtInSkills)).toThrow(/protocol v1/i);
  });

  it('preserves a valid item.transform command without rewriting it', async () => {
    const { builtInSkills } = await createTestLaunchContext();
    const geometryInput: AgentRuntimeStartInput = {
      ...input,
      initialCanvasSnapshot: {
        ...snapshot,
        document: { elements: [{ id: 'studio-background', type: 'sprite', visible: true, locked: false, properties: { rotation: [0, 0, 0], width: 900, height: 560 } }] },
      },
    };
    const proposal = normalizeCanvasProposal(geometryInput, {
      intent: 'Rotate and resize the background.',
      risk: 'medium',
      requiresConfirmation: false,
      commands: [{
        commandId: 'item.transform',
        args: {
          itemId: 'studio-background',
          newTransform: { rotation: 45, width: 280, height: 560 },
        },
        targetIds: ['studio-background'],
      }],
    }, 'proposal-geometry', snapshot.canvasRevision, builtInSkills);

    expect(proposal.commands[0]).toMatchObject({
      commandId: 'item.transform',
      args: {
        itemId: 'studio-background',
        newTransform: { rotation: 45, width: 280, height: 560 },
      },
      targetIds: ['studio-background'],
    });
  });
});
