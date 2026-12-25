import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Validator } from '@cfworker/json-schema';
import type { Schema } from '@cfworker/json-schema';
import { CommandDispatcher, getBuiltInAgentCommandMetadata } from '../../src/bridge';
import type { ArtisCanvasAdapter, CommandAgentMetadata } from '../../src/bridge';
import { PROTOCOL_VERSION } from '../../src/protocol';
import type { CanvasCommandProposal, CanvasSnapshot } from '../../src/protocol';

const snapshot: CanvasSnapshot = {
  protocolVersion: PROTOCOL_VERSION,
  canvasRevision: 4,
  snapshotId: 'snapshot-4',
  capturedAt: '2026-08-27T00:00:00.000Z',
  document: { elements: [{ id: 'title', type: 'text', visible: true, locked: false, properties: {} }] },
  selection: { selectedIds: ['title'] },
  viewport: { zoom: 1, x: 0, y: 0 },
  capabilities: { commands: [], readOnly: false, maxCommands: 1 },
};

function proposal (commandId = 'item.duplicate', args: Record<string, unknown> = { itemIds: ['title'] }): CanvasCommandProposal {
  return {
    proposalId: 'proposal-1', runId: 'run-1', baseCanvasRevision: 4,
    intent: 'Edit the canvas.', risk: 'low', requiresConfirmation: false,
    commands: [{ commandId, commandInstanceId: 'command-1', args: args as CanvasCommandProposal['commands'][number]['args'] }],
  };
}

function adapter (commands: string[], locked = false): ArtisCanvasAdapter {
  return {
    operations: {
      getItemSchemas: ids => [{ id: 'title', type: 'text', property: {} }].filter(schema => !ids || ids.includes(schema.id)),
      getActiveItemIds: () => ['title'],
      getItemLockState: () => locked,
    },
    command: { execute: vi.fn(), getRegisteredCommands: () => commands },
    view: { zoom: 1, translation: [0, 0] },
    on: vi.fn(), off: vi.fn(),
  };
}

describe('CommandDispatcher', () => {
  it('validates JSON args against the live Registry metadata', () => {
    const artis = adapter(['item.duplicate']);
    const result = new CommandDispatcher().validate(proposal(), { snapshot, artis });

    expect(result.validation.status).toBe('valid');
    expect(result.commands[0].args).toEqual({ itemIds: ['title'] });
  });

  it('returns unsupported for an unregistered or internal command', () => {
    const artis = adapter(['item.duplicate', 'state.move']);

    expect(new CommandDispatcher().validate(proposal('item.reorder', { itemId: 'title' }), { snapshot, artis }).validation.status).toBe('unsupported');
    expect(new CommandDispatcher().validate(proposal('state.move', {}), { snapshot, artis }).validation.status).toBe('unsupported');
  });

  it('does not grant access through registration or the snapshot without explicit callable metadata', () => {
    const artis = adapter(['custom.command']);
    const dispatcher = new CommandDispatcher();
    const input = proposal('custom.command', {});
    const advertised = { ...snapshot, capabilities: { ...snapshot.capabilities, commands: ['custom.command'] } };

    expect(dispatcher.validate(input, { snapshot, artis }).validation.status).toBe('unsupported');
    expect(dispatcher.validate(input, { snapshot: advertised, artis }).validation.status).toBe('unsupported');
    const deniedMetadata: Record<string, CommandAgentMetadata> = {
      'custom.command': { agentCallable: false, risk: 'low', changesDocument: true, requiresConfirmation: false,
        argsSchema: { type: 'object', additionalProperties: false, properties: {} }, resolveTargetIds: () => [] },
    };

    expect(new CommandDispatcher({ agentCommandMetadata: deniedMetadata }).validate(input, { snapshot, artis }).validation.status).toBe('unsupported');
  });

  it('uses custom metadata for schemas, nested targets, risk and document mutation rather than command prefixes', () => {
    const artis = adapter(['viewport.customMutation']);
    const metadata: CommandAgentMetadata = {
      agentCallable: true, risk: 'high', changesDocument: true, requiresConfirmation: false,
      argsSchema: {
        type: 'object', additionalProperties: false, required: ['payload'],
        properties: { payload: { type: 'object', additionalProperties: false, required: ['target'], properties: { target: { type: 'string' } } } },
      },
      resolveTargetIds: args => [(args.payload as { target: string }).target],
    };
    const dispatcher = new CommandDispatcher({ agentCommandMetadata: { 'viewport.customMutation': metadata } });
    const input = proposal('viewport.customMutation', { payload: { target: 'title' } });

    expect(dispatcher.validate(input, { snapshot, artis })).toMatchObject({
      validation: { status: 'valid', requiresConfirmation: true },
      commands: [{ affectedElementIds: ['title'], changesDocument: true }],
    });
    expect(dispatcher.validate(proposal('viewport.customMutation', { target: 'title' }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
    expect(dispatcher.validate(proposal('viewport.customMutation', { payload: { target: 'missing' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_NOT_FOUND');
    artis.operations.getItemLockState = () => true;
    expect(dispatcher.validate(input, { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    const readOnly = { ...snapshot, capabilities: { ...snapshot.capabilities, readOnly: true } };

    expect(dispatcher.validate(input, { snapshot: readOnly, artis }).validation.commands[0].errorCode).toBe('CANVAS_READ_ONLY');
    metadata.changesDocument = false;
    expect(dispatcher.validate(input, { snapshot: readOnly, artis }).validation.status).toBe('valid');
  });

  it('fails closed for invalid target resolvers and unresolved schema references', () => {
    const artis = adapter(['custom.command']);
    const metadata: CommandAgentMetadata = {
      agentCallable: true, risk: 'low', changesDocument: true, requiresConfirmation: false,
      argsSchema: { type: 'object', additionalProperties: false, properties: { itemId: { type: 'string' } } },
      resolveTargetIds: () => [],
    };
    const dispatcher = new CommandDispatcher({ agentCommandMetadata: { 'custom.command': metadata } });
    const input = proposal('custom.command', { itemId: 'title' });

    metadata.resolveTargetIds = () => [''];
    expect(dispatcher.validate(input, { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_TARGET_METADATA');
    metadata.resolveTargetIds = () => { throw new Error('invalid resolver'); };
    expect(dispatcher.validate(input, { snapshot, artis }).validation.status).toBe('rejected');
    metadata.argsSchema = { $ref: '#/definitions/missing' };
    expect(dispatcher.validate(input, { snapshot, artis }).validation.status).toBe('rejected');
  });

  it.each([
    ['item.updateProperty', { itemId: 'title', property: {} }],
    ['item.updateProperty', { id: 'title', property: { text: 'Updated' } }],
    ['item.updateProperty', { itemId: 'title', property: { position: [177, 195], rotation: [0, 0, 45] } }],
    ['item.updateProperty', { itemId: 'title', property: { position: [177, 195, 0] } }],
    ['item.updateProperty', { itemId: 'title', property: { scale: [1, 1, 1] } }],
    ['item.transform', { itemId: 'title', newTransform: { position: [1, 2, 3] } }],
    ['item.transform', { itemId: 'title', newTransform: { rotation: [0, 0, 1] } }],
    ['page.autoLayout', { param: { mode: 'adaptive' } }],
  ])('rejects arguments outside the current %s schema', (commandId, args) => {
    const artis = adapter([commandId]);

    expect(new CommandDispatcher().validate(proposal(commandId, args), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
  });

  it('enforces locks for nested page layout targets', () => {
    const artis = adapter(['page.autoLayout'], true);
    const input = proposal('page.autoLayout', { param: { mode: 'adaptive', ids: ['title'] } });

    expect(new CommandDispatcher().validate(input, { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
  });

  it('checks referenced child IDs and layout-map keys rather than only top-level targets', () => {
    const artis = adapter(['item.updateProperty', 'frame.autoLayout']);
    const dispatcher = new CommandDispatcher();

    artis.operations.getItemSchemas = ids => [
      { id: 'frame', type: 'frame', property: {} }, { id: 'title', type: 'text', property: {} },
    ].filter(schema => !ids || ids.includes(schema.id));
    artis.operations.getItemLockState = id => id === 'title';
    expect(dispatcher.validate(proposal('item.updateProperty', { itemId: 'frame', property: { children: ['title'] } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    expect(dispatcher.validate(proposal('frame.autoLayout', { frameId: 'frame', newLayoutInfos: { title: {} } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    expect(dispatcher.validate(proposal('item.updateProperty', { itemId: 'frame', property: { children: ['missing'] } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_NOT_FOUND');
  });

  it('can create named elements on HTTP origins without randomUUID', () => {
    const artis = adapter(['item.create']);
    const getRandomValues = globalThis.crypto.getRandomValues.bind(globalThis.crypto);

    vi.stubGlobal('crypto', { getRandomValues });
    try {
      const create = proposal('item.create', { schemas: { type: 'richtext', name: 'Title', property: { text: '<b>Art</b>' } } });
      const result = new CommandDispatcher().validate(create, { snapshot, artis });

      expect(result.validation.status).toBe('valid');
      expect(result.commands[0].args.schemas).toMatchObject({ id: expect.any(String) });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps every Skill command example valid under the current built-in Registry schema', () => {
    const catalog = JSON.parse(readFileSync(new URL('../../../../skills/artis-canvas/references/commands.json', import.meta.url), 'utf8')) as {
      commands: { id: string; example: Record<string, unknown> }[];
    };

    for (const command of catalog.commands) {
      const metadata = getBuiltInAgentCommandMetadata(command.id);

      expect(metadata, command.id).toBeDefined();
      expect(new Validator(metadata!.argsSchema as Schema, '7', true).validate(command.example).valid, command.id).toBe(true);
    }
  });

  it('keeps the host confirmation policy even when the proposal declares low risk', () => {
    const artis = adapter(['item.updateProperty', 'item.delete']);
    const dispatcher = new CommandDispatcher();

    for (const property of [{ html: '<p>Updated</p>' }, { visible: false }]) {
      expect(dispatcher.validate(proposal('item.updateProperty', { itemId: 'title', property }), { snapshot, artis }).validation.requiresConfirmation).toBe(true);
    }
    expect(dispatcher.validate(proposal('item.updateProperty', { itemId: 'title', property: { text: 'Updated' } }), { snapshot, artis }).validation.requiresConfirmation).toBe(false);
    expect(dispatcher.validate(proposal('item.delete', { itemIds: ['title'] }), { snapshot, artis }).validation.requiresConfirmation).toBe(true);
  });

  it('remaps references within a create batch but still validates external children', () => {
    const artis = adapter(['item.create']);
    let sequence = 0;
    const dispatcher = new CommandDispatcher({ createId: () => `created-${++sequence}` });
    const schemas = [
      { id: 'group', type: 'group', name: 'Heading', property: { children: ['child', 'title'] } },
      { id: 'child', type: 'text', parentId: 'group', property: { text: 'Child' } },
    ];
    const result = dispatcher.validate(proposal('item.create', { schemas }), { snapshot, artis });

    expect(result.validation.status).toBe('valid');
    expect(result.commands[0]).toMatchObject({ affectedElementIds: ['title'], args: { schemas: [
      { id: 'created-1', property: { children: ['created-2', 'title'] } },
      { id: 'created-2', parentId: 'created-1' },
    ] } });
    artis.operations.getItemLockState = () => true;
    expect(dispatcher.validate(proposal('item.create', { schemas }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
  });

  it('rejects stale revisions, locked targets, and private resource URLs', () => {
    const artis = adapter(['item.duplicate', 'sprite.setSource']);

    expect(new CommandDispatcher().validate({ ...proposal(), baseCanvasRevision: 3 }, { snapshot, artis }).validation.status).toBe('stale');
    expect(new CommandDispatcher().validate(proposal(), { snapshot, artis: adapter(['item.duplicate'], true) }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    expect(new CommandDispatcher().validate(proposal('sprite.setSource', { itemId: 'title', newImageUrl: 'http://127.0.0.1/private.png' }), { snapshot, artis }).validation.commands[0].errorCode).toBe('RESOURCE_URL_NOT_ALLOWED');
  });

  it('resolves project assets and allocates host-owned IDs for created schemas', () => {
    const artis = adapter(['item.create']);
    const dispatcher = new CommandDispatcher({
      createId: () => 'host-created',
      resolveProjectAssetURL: path => path === 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' ? 'http://127.0.0.1:4000/v1/projects/project-1/resources/2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89' : undefined,
    });
    const result = dispatcher.validate(proposal('item.create', { schemas: { id: 'model-id', type: 'sprite', name: 'Forest morning mist', property: { image: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' } } }), { snapshot, artis });

    expect(result.validation.status).toBe('valid');
    expect(result.commands[0].args).toMatchObject({ schemas: { id: 'host-created', name: 'Forest morning mist', property: { image: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' } } });
  });

  it('requires names for every new non-text element without rewriting them', () => {
    const artis = adapter(['item.create', 'item.group', 'asset.import']);
    const dispatcher = new CommandDispatcher();

    for (const type of ['sprite', 'video', 'frame', 'group', 'card', 'generator', 'effects']) {
      for (const name of [undefined, '', ' \n', 42]) {
        const schemas = { type, property: {}, ...(name === undefined ? {} : { name }) };

        expect(dispatcher.validate(proposal('item.create', { schemas }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
      }
      const schemas = { type, name: 'User specified title', property: {} };

      expect(dispatcher.validate(proposal('item.create', { schemas }), { snapshot, artis }).commands[0].args).toMatchObject({ schemas });
    }
    expect(dispatcher.validate(proposal('item.create', { schemas: { type: 'text', property: { text: 'Hello' } } }), { snapshot, artis }).validation.status).toBe('valid');
    expect(dispatcher.validate(proposal('item.create', { schemas: [{ type: 'text', property: {} }, { type: 'frame', property: {} }] }), { snapshot, artis }).validation.status).toBe('rejected');
    expect(dispatcher.validate(proposal('item.group', { childrenIds: ['title'] }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
    expect(dispatcher.validate(proposal('asset.import', { kind: 'image', source: { type: 'url', url: 'https://example.com/photo.png' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
  });

  it('validates rich-text creation and whole-item style updates', () => {
    const artis = adapter(['item.create', 'item.updateProperty']);
    const dispatcher = new CommandDispatcher();
    const created = dispatcher.validate(proposal('item.create', {
      schemas: {
        type: 'richtext', name: 'Page heading',
        property: { text: '<b>Welcome</b>', fontFamily: 'sans-serif', fontSize: 40, color: [0, 0, 0, 1], wrapEnabled: true, autoResize: 'autoHeight' },
      },
    }), { snapshot, artis });

    expect(created.validation.status).toBe('valid');
    expect(created.commands[0].args).toMatchObject({ schemas: { type: 'richtext', property: { text: '<b>Welcome</b>' } } });

    const updated = dispatcher.validate(proposal('item.updateProperty', {
      itemId: 'title', property: { text: '<u>Updated</u>', underline: true, underlineStyle: { style: 'solid' } },
    }), { snapshot, artis });

    expect(updated.validation.status).toBe('valid');
  });

  it('validates item.create parent targets, including read-only Effects roots', () => {
    const artis = adapter(['item.create']);

    artis.operations.getItemSchemas = ids => [
      { id: 'effect-root', type: 'effects', property: {} },
      { id: 'locked-group', type: 'group', property: {} },
      { id: 'group', type: 'group', property: {} },
    ].filter(schema => !ids || ids.includes(schema.id));
    artis.operations.getItemLockState = id => id === 'locked-group';

    const child = { type: 'text', property: { text: 'child' } };

    expect(new CommandDispatcher().validate(proposal('item.create', { schemas: { ...child, parentId: 'effect-root' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('EFFECTS_READ_ONLY');
    expect(new CommandDispatcher().validate(proposal('item.create', { schemas: { ...child, parentId: 'locked-group' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    expect(new CommandDispatcher().validate(proposal('item.create', { schemas: { ...child, parentId: 'group' } }), { snapshot, artis }).validation.status).toBe('valid');
  });

  it('checks the crop source as a locked or missing target', () => {
    const artis = adapter(['sprite.createFromCut']);
    const crop = proposal('sprite.createFromCut', { sourceItemId: 'photo', cropBox: { x: 0, y: 0, width: 0.5, height: 0.5 } });

    expect(new CommandDispatcher().validate(crop, { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_NOT_FOUND');
    artis.operations.getItemSchemas = ids => [{ id: 'photo', type: 'sprite', property: {} }].filter(schema => !ids || ids.includes(schema.id));
    artis.operations.getItemLockState = () => true;
    expect(new CommandDispatcher().validate(crop, { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_LOCKED');
    artis.operations.getItemLockState = () => false;
    expect(new CommandDispatcher().validate(crop, { snapshot, artis }).commands[0].affectedElementIds).toEqual(['photo']);
    artis.operations.getItemSchemas = ids => [{ id: 'photo', type: 'text', property: {} }].filter(schema => !ids || ids.includes(schema.id));
    expect(new CommandDispatcher().validate(crop, { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_TYPE_MISMATCH');
    expect(new CommandDispatcher().validate(proposal('sprite.createFromCut', {
      sourceItemId: 'photo', cropBox: { x: 2, y: 0, width: 0.5, height: 0.5 },
    }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
  });

  it('resolves an asset import source and validates its parent target', () => {
    const artis = adapter(['asset.import']);
    const dispatcher = new CommandDispatcher({
      resolveProjectAssetURL: path => path === 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' ? 'http://127.0.0.1:4000/project/image.png' : undefined,
    });
    const input = proposal('asset.import', { kind: 'image', source: { type: 'url', url: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' }, schema: { name: 'Product photo' } });

    expect(dispatcher.validate(input, { snapshot, artis }).commands[0].args).toMatchObject({
      source: { type: 'url', url: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' },
      schema: { name: 'Product photo' },
    });
    expect(dispatcher.validate(proposal('asset.import', { kind: 'image', source: { type: 'url', url: 'http://127.0.0.1/private.png' }, schema: { name: 'Product photo' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('RESOURCE_URL_NOT_ALLOWED');
    expect(dispatcher.validate(proposal('asset.import', { kind: 'image', source: { type: 'file', file: {} } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('INVALID_ARGUMENTS');
    expect(dispatcher.validate(proposal('asset.import', { kind: 'image', source: { type: 'url', url: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' }, schema: { name: 'Product photo', parentId: 'missing' } }), { snapshot, artis }).validation.commands[0].errorCode).toBe('TARGET_NOT_FOUND');
  });

  it('keeps the single-command limit until batch rollback exists', () => {
    const artis = adapter(['item.duplicate']);
    const input = proposal();

    input.commands.push({ ...input.commands[0], commandInstanceId: 'command-2' });
    expect(new CommandDispatcher().validate(input, { snapshot, artis }).validation.commands[0].errorCode).toBe('COMMAND_LIMIT_EXCEEDED');
  });

  it('accepts only advertised atomic commands in a multi-command proposal', () => {
    const artis = adapter(['transform.move', 'item.reorder', 'asset.import']);

    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn(() => ({ children: [] }));
    const planSnapshot = { ...snapshot, capabilities: { ...snapshot.capabilities, maxCommands: 4, atomicCommands: ['transform.move', 'item.reorder'] } };
    const input = proposal('transform.move', { itemIds: ['title'], deltaPosition: [10, 0] });

    input.commands.push({ commandId: 'item.reorder', commandInstanceId: 'command-2', args: { itemId: 'title', reorderType: 'bringToFront' } });
    expect(new CommandDispatcher().validate(input, { snapshot: planSnapshot, artis }).validation.status).toBe('valid');
    input.commands[1] = { commandId: 'asset.import', commandInstanceId: 'command-2', args: { kind: 'image', source: { type: 'url', url: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' } } };
    expect(new CommandDispatcher().validate(input, { snapshot: planSnapshot, artis }).validation.commands[0].errorCode).toBe('COMMAND_PLAN_UNSUPPORTED');
  });

  it('accepts the synchronous structural commands advertised by the live atomic registry', () => {
    const artis = adapter(['item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode']);

    artis.operations.getItemSchemas = ids => [{ id: 'title', type: 'text', property: {} }, { id: 'subtitle', type: 'text', property: {} }].filter(schema => !ids || ids.includes(schema.id));
    artis.command.getAtomicPlanCommands = () => ['item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode'];
    artis.command.executePlan = vi.fn(() => ({ children: [] }));
    const planSnapshot = { ...snapshot, capabilities: { ...snapshot.capabilities, maxCommands: 4, atomicCommands: ['item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode'] } };
    const input = proposal('item.group', { childrenIds: ['title', 'subtitle'], name: 'Page heading' });

    input.commands.push({ commandId: 'frame.moveOut', commandInstanceId: 'command-2', args: { itemIds: ['title'] } });
    expect(new CommandDispatcher().validate(input, { snapshot: planSnapshot, artis }).validation.status).toBe('valid');
  });

  it('keeps Effects read-only and does not expose a runtime visibility command', () => {
    const artis = adapter(['item.updateProperty']);
    const runtimeSnapshot: CanvasSnapshot = {
      ...snapshot,
      document: {
        elements: [{ id: 'effect-root', type: 'effects', visible: true, locked: false, properties: {} }],
        runtimeLayers: [{ id: 'layer-a', type: 'effects', visible: true, locked: true, properties: {}, runtime: { source: 'effects', effectRootId: 'effect-root', runtimeId: 'layer-a', persistent: false } }],
      },
    };

    expect(new CommandDispatcher().validate(proposal('effects.setRuntimeVisibility', { effectRootId: 'effect-root', runtimeId: 'layer-a', visible: false }), { snapshot: runtimeSnapshot, artis }).validation.status).toBe('unsupported');
    artis.operations.getItemSchemas = ids => [{ id: 'effect-root', type: 'effects', property: {} }].filter(schema => !ids || ids.includes(schema.id));
    expect(new CommandDispatcher().validate(proposal('item.updateProperty', { itemId: 'effect-root', property: { position: [10, 20] } }), { snapshot: runtimeSnapshot, artis }).validation.commands[0].errorCode).toBe('EFFECTS_READ_ONLY');
  });
});
