import { afterEach, describe, expect, it, vi } from 'vitest';
import { createArtisCanvasBridge as createBridge } from '../../src/bridge';
import type { ArtisCanvasAdapter, CommandAgentMetadata } from '../../src/bridge';
import { parseCanvasCommandResult } from '../../src/protocol';
import type { CanvasCommand } from '../../src/protocol';

const resolveReference = (value: string): string | undefined => /^artis-resource:[a-f0-9]{64}(?:\.[a-z0-9]+)?$/.test(value) ? `https://resources.example/${value.slice('artis-resource:'.length)}` : undefined;
const createArtisCanvasBridge = (artis: Parameters<typeof createBridge>[0], options: Parameters<typeof createBridge>[1] = {}) => createBridge(artis, { resolveProjectAssetURL: resolveReference, ...options });

type EventName = Parameters<ArtisCanvasAdapter['on']>[0]
type Listener = (...args: unknown[]) => void

function createFakeArtis (): { artis: ArtisCanvasAdapter; emit: (event: EventName, ...args: unknown[]) => void; setRegisteredCommands: (commands: string[]) => void } {
  const listeners = new Map<EventName, Set<Listener>>();
  const schemas = [{
    id: 'title',
    type: 'text',
    name: 'Title',
    property: {
      text: 'Hello',
      color: [1, 1, 1, 1],
      internalToken: 'must-not-leak',
      fontUrl: 'https://assets.example.test/title.png',
    },
  }, {
    id: 'duck',
    type: 'sprite',
    name: 'Duck',
    property: {
      position: [120, 120],
      width: 320,
      height: 320,
      image: 'artis-resource:845f5e6e9fdc537e796c7f8358b04a80874e79eb2a2c43f944cf7c742dbc2160.png',
    },
  }];
  let registeredCommands = ['item.updateProperty', 'item.duplicate', 'selection.set', 'viewport.fitToItems'];
  const artis = {
    operations: {
      getItemSchemas: () => schemas,
      getActiveItemIds: () => ['title'],
      canUndo: true,
      canRedo: false,
    },
    command: { execute: vi.fn(), getRegisteredCommands: () => registeredCommands },
    view: {
      zoom: 1,
      translation: [10, 20],
    },
    renderer: { playing: true, time: 2.5, background: { currentConfig: { type: 'color', color: '#ffffff' } } },
    on: (event: EventName, listener: Listener) => {
      const eventListeners = listeners.get(event) ?? new Set<Listener>();

      eventListeners.add(listener);
      listeners.set(event, eventListeners);
    },
    off: (event: EventName, listener: Listener) => {
      listeners.get(event)?.delete(listener);
    },
  } as unknown as ArtisCanvasAdapter;

  return {
    artis,
    setRegisteredCommands: commands => { registeredCommands = commands; },
    emit: (event, ...args) => {
      for (const listener of listeners.get(event) ?? []) {
        listener(...args);
      }
    },
  };
}

describe('createArtisCanvasBridge', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes commands and plan limits when Agent permissions change', async () => {
    const { artis, setRegisteredCommands } = createFakeArtis();
    const agentCommandMetadata: Record<string, CommandAgentMetadata> = {};

    setRegisteredCommands([]);
    const bridge = createArtisCanvasBridge(artis, { agentCommandMetadata });

    artis.command.getAtomicPlanCommands = () => ['custom.update'];
    artis.command.executePlan = vi.fn(() => ({ children: [] }));
    expect((await bridge.getSnapshot()).capabilities).toMatchObject({ commands: [], atomicCommands: [], maxCommands: 0 });
    setRegisteredCommands(['custom.update']);
    agentCommandMetadata['custom.update'] = {
      agentCallable: true, risk: 'low', changesDocument: true, requiresConfirmation: false,
      argsSchema: { type: 'object', additionalProperties: false, properties: {}, required: [] }, resolveTargetIds: () => [],
    };
    expect((await bridge.getSnapshot()).capabilities).toMatchObject({ commands: ['custom.update'], atomicCommands: ['custom.update'], maxCommands: 4 });
    delete agentCommandMetadata['custom.update'];
    expect((await bridge.getSnapshot()).capabilities).toMatchObject({ commands: [], atomicCommands: [], maxCommands: 0 });
    bridge.dispose();
  });

  it('revalidates revoked metadata before executing an already validated proposal', async () => {
    const { artis, setRegisteredCommands } = createFakeArtis();
    const agentCommandMetadata = {
      'custom.update': {
        agentCallable: true as const, risk: 'low' as const, changesDocument: true, requiresConfirmation: false,
        argsSchema: { type: 'object', additionalProperties: false, required: ['itemId', 'property'], properties: { itemId: { type: 'string' }, property: { type: 'object' } } },
        resolveTargetIds: (args: Record<string, unknown>) => [args.itemId as string],
      },
    };

    setRegisteredCommands(['custom.update']);
    const bridge = createArtisCanvasBridge(artis, { agentCommandMetadata });
    const input = {
      proposalId: 'revoked', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Update title.', risk: 'low' as const, requiresConfirmation: false,
      commands: [{ commandId: 'custom.update', commandInstanceId: 'update', args: { itemId: 'title', property: { text: 'Updated' } } }],
    };

    expect((await bridge.validate(input)).status).toBe('valid');
    Reflect.deleteProperty(agentCommandMetadata, 'custom.update');
    expect((await bridge.execute(input)).status).not.toBe('applied');
    expect(artis.command.execute).not.toHaveBeenCalled();
    bridge.dispose();
  });

  it('builds a stable, bounded snapshot without sensitive properties', async () => {
    const { artis } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis, {
      allowedResourceDomains: ['assets.example.test'],
      now: () => new Date('2026-08-27T00:00:00.000Z'),
    });

    const first = await bridge.getSnapshot();
    const second = await bridge.getSnapshot();

    expect(first.snapshotId).toBe(second.snapshotId);
    expect(first.canvas).toEqual({ readOnly: false, playing: true, currentTime: 2.5, background: { type: 'color', value: '#ffffff' } });
    expect(first.history).toEqual({ canUndo: true, canRedo: false });
    expect(first.document.elements[0]).toMatchObject({
      id: 'title',
      assets: { resourceUrls: ['https://assets.example.test/title.png'] },
      visible: true,
      locked: false,
      properties: { text: 'Hello' },
    });
    expect(first.document.elements[0].properties).not.toHaveProperty('internalToken');
  });

  it('surfaces host resource references for image elements', async () => {
    const { artis } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis, {
      allowedResourceDomains: ['assets.example.test'],
      resolveProjectAssetURL: resolveReference,
      now: () => new Date('2026-08-27T00:00:00.000Z'),
    });

    const snapshot = await bridge.getSnapshot();
    const duck = snapshot.document.elements.find(element => element.id === 'duck');

    expect(duck).toMatchObject({ id: 'duck', type: 'sprite' });
    expect(duck?.assets?.projectPaths).toEqual(['artis-resource:845f5e6e9fdc537e796c7f8358b04a80874e79eb2a2c43f944cf7c742dbc2160.png']);
    expect(duck?.properties).not.toHaveProperty('image');
    expect(duck?.assets?.resourceUrls).toBeUndefined();
  });

  it('keeps a failed crop placeholder in an applied receipt with its resource failure state', async () => {
    const { artis, emit, setRegisteredCommands } = createFakeArtis();
    const schemas = [...artis.operations.getItemSchemas()];

    artis.operations.getItemSchemas = ids => schemas.filter(schema => !ids || ids.includes((schema as { id: string }).id));
    setRegisteredCommands(['sprite.createFromCut']);
    artis.command.execute = vi.fn(() => {
      schemas.push({ id: 'cut-placeholder', type: 'sprite', property: { image: '', width: 160, height: 160, position: [500, 120] } });
      emit('scene.datachange', {});

      return { createdIds: ['cut-placeholder'], completion: Promise.resolve(), error: new Error('private upload details') };
    });
    const bridge = createArtisCanvasBridge(artis);
    const receipt = await bridge.execute({
      proposalId: 'crop-1', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Crop the image.', risk: 'low', requiresConfirmation: false,
      commands: [{ commandId: 'sprite.createFromCut', commandInstanceId: 'crop-command', args: {
        sourceItemId: 'duck', cropBox: { x: 0, y: 0, width: 0.5, height: 0.5 },
      } }],
    });

    expect(receipt).toMatchObject({
      status: 'applied', persistent: true,
      commands: [{ details: { createdIds: ['cut-placeholder'], resourceStatus: 'failed' } }],
    });
    expect(receipt.affectedElementIds).toContain('cut-placeholder');
    expect(receipt.snapshot.document.elements.some(element => element.id === 'cut-placeholder')).toBe(true);
    expect(JSON.stringify(receipt)).not.toContain('private upload details');
    bridge.dispose();
  });

  it('includes unreported creations, changes and deletions in receipt order without unchanged elements', async () => {
    const { artis, emit } = createFakeArtis();
    const schemas = [...artis.operations.getItemSchemas()];

    schemas.push({ id: 'unchanged', type: 'text', property: { text: 'Keep' } });
    artis.operations.getItemSchemas = () => schemas;
    artis.command.execute = vi.fn(() => {
      schemas.splice(0, 2,
        { id: 'new', type: 'text', property: { text: 'New' } },
        { id: 'title', type: 'text', property: { text: 'Updated' } },
      );
      emit('scene.datachange', {});
    });
    const bridge = createArtisCanvasBridge(artis);
    const receipt = await bridge.execute({
      proposalId: 'mixed-changes', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Update title.', risk: 'low', requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', commandInstanceId: 'update', args: { itemId: 'title', property: { text: 'Updated' } } }],
    });

    expect(receipt.status).toBe('applied');
    expect(receipt.affectedElementIds).toEqual(['title', 'new', 'duck']);
    expect(receipt.commands[0].affectedElementIds).toEqual(receipt.affectedElementIds);
    bridge.dispose();
  });

  it('keeps opaque resource references in stored schemas', async () => {
    const listeners = new Map<EventName, Set<Listener>>();
    const artis = {
      operations: {
        getItemSchemas: () => [{
          id: 'sprite-1',
          type: 'sprite',
          property: { image: 'artis-resource:ed42dfc2f0379854285de36aafc848de18242dfb49dcab5ead9108b181680871.png' },
        }],
        getActiveItemIds: () => ['sprite-1'],
      },
      command: { execute: vi.fn(), getRegisteredCommands: () => ['item.updateProperty'] },
      view: { zoom: 1, translation: [0, 0] },
      on: (event: EventName, listener: Listener) => {
        const set = listeners.get(event) ?? new Set<Listener>();

        set.add(listener);
        listeners.set(event, set);
      },
      off: (event: EventName, listener: Listener) => {
        listeners.get(event)?.delete(listener);
      },
    } as unknown as ArtisCanvasAdapter;
    const bridge = createArtisCanvasBridge(artis, {
      now: () => new Date('2026-08-27T00:00:00.000Z'),
    });

    const snapshot = await bridge.getSnapshot();

    expect(snapshot.document.elements[0]).toMatchObject({
      id: 'sprite-1',
      assets: { projectPaths: ['artis-resource:ed42dfc2f0379854285de36aafc848de18242dfb49dcab5ead9108b181680871.png'] },
    });
  });

  it('captures geometry, creative metadata, focus, and session-only Effects layers', async () => {
    const { artis } = createFakeArtis();
    const schema = {
      id: 'effect-root', type: 'effects', visible: false, isLocked: true,
      extension: { creative: { extInfo: { customOutput: { prompt: 'Bright title', model: 'model-a', layers: [{ id: 1 }] } } }, references: ['https://private.example.test/image.png'] },
      property: { children: ['title'], effects: 'artis-resource:5a8cd814b7c90026301f2657892f533f541e3ea313a560147d05f8f8775d30d3.json' },
    };

    artis.operations.getItemSchemas = () => [schema];
    artis.operations.getFocusedGroupId = () => 'effect-root';
    artis.operations.getEffectsEditRootId = () => 'effect-root';
    artis.operations.getPixelBox = () => ({ min: { x: 10, y: 20 }, max: { x: 110, y: 70 } });
    artis.operations.getViewBox = () => ({ min: { x: 30, y: 40 }, max: { x: 130, y: 90 } });
    let runtimeVisible = true;
    const bridge = createArtisCanvasBridge(artis, {
      readRuntimeLayers: rootId => [{ id: 'runtime-1', type: 'effects', parentId: rootId, visible: runtimeVisible, locked: true, properties: {}, runtime: { source: 'effects', runtimeId: 'runtime-1', effectRootId: rootId, editable: false, persistent: false } }],
    });
    const snapshot = await bridge.getSnapshot();

    expect(snapshot.selection.focusedGroupId).toBe('effect-root');
    expect(snapshot.selection.effectsEditRootId).toBe('effect-root');
    expect(snapshot.viewport).toEqual({ zoom: 1, x: 10, y: 20 });
    expect(snapshot.document.elements[0]).toMatchObject({
      visible: false, locked: true, childrenIds: ['title'], runtime: { editable: false, persistent: true },
      bounds: { canvas: { x: 10, y: 20, width: 100, height: 50 }, view: { x: 30, y: 40, width: 100, height: 50 } },
      creative: { prompt: 'Bright title', model: 'model-a', layerCount: 1 },
      assets: { projectPaths: ['artis-resource:5a8cd814b7c90026301f2657892f533f541e3ea313a560147d05f8f8775d30d3.json'] },
    });
    expect(snapshot.document.elements[0].creative?.references).toEqual([]);
    expect(snapshot.document.runtimeLayers?.[0].runtime).toMatchObject({ source: 'effects', editable: false, persistent: false });

    const listener = vi.fn();

    bridge.subscribe(listener);
    runtimeVisible = false;
    bridge.notifySessionChange?.(['runtime-1']);
    const updated = await bridge.getSnapshot();

    expect(updated.document.runtimeLayers?.[0].visible).toBe(false);
    expect(updated.document.elements[0].visible).toBe(false);
    expect(updated.canvasRevision).toBe(snapshot.canvasRevision);
    expect(updated.snapshotId).not.toBe(snapshot.snapshotId);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ kind: 'session.changed', canvasRevision: 0, snapshotId: updated.snapshotId, affectedElementIds: ['runtime-1'] }));
    expect(listener.mock.calls.some(([delta]) => delta.kind === 'document.changed')).toBe(false);
    expect(artis.command.execute).not.toHaveBeenCalled();
  });

  it('executes an atomic two-command plan with one document revision and child receipts', async () => {
    vi.useFakeTimers();
    const { artis, emit, setRegisteredCommands } = createFakeArtis();
    const schemas = artis.operations.getItemSchemas() as { id: string; property: Record<string, unknown> }[];

    artis.operations.getItemSchemas = () => schemas;
    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn((steps: readonly { commandId: string; args: Record<string, unknown> }[]) => {
      schemas[1].property.position = [140, 120];
      emit('scene.datachange', {});
      emit('history.change', { type: 'push', command: { commandId: 'commandPlan' } });
      queueMicrotask(() => emit('item.propertychange', { id: 'duck', propertyKeys: ['position'] }));

      return { children: steps.map(step => ({ commandId: step.commandId })) };
    });
    const bridge = createArtisCanvasBridge(artis);
    const before = await bridge.getSnapshot();

    expect(before.capabilities).toMatchObject({ maxCommands: 4, atomicCommands: ['transform.move', 'item.reorder'] });
    const receipt = await bridge.execute({
      proposalId: 'plan-1', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Move and reorder.', risk: 'low', requiresConfirmation: false,
      commands: [
        { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
        { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
      ],
    });

    expect(artis.command.executePlan).toHaveBeenCalledTimes(1);
    expect(receipt).toMatchObject({
      status: 'applied', persistent: true, previousCanvasRevision: 0, canvasRevision: 1,
      beforeSnapshot: { canvasRevision: 0 },
      documentDiff: { createdIds: [], deletedIds: [], changedIds: ['duck'], incomplete: true },
      commands: [
        { commandInstanceId: 'move-1', status: 'applied', affectedElementIds: ['duck'] },
        { commandInstanceId: 'reorder-1', status: 'applied', affectedElementIds: ['duck'] },
      ],
    });
    expect(parseCanvasCommandResult(receipt).documentDiff).toEqual(receipt.documentDiff);
    await vi.advanceTimersByTimeAsync(200);
    expect((await bridge.getSnapshot()).canvasRevision).toBe(1);
    bridge.dispose();
  });

  it('reports a rolled-back plan as failed without advancing the document', async () => {
    vi.useFakeTimers();
    const { artis, emit, setRegisteredCommands } = createFakeArtis();

    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn(() => {
      emit('scene.datachange', {});
      emit('item.propertychange', { id: 'duck', propertyKeys: ['position'] });
      throw new Error('second step failed after rollback');
    });
    const bridge = createArtisCanvasBridge(artis);
    const listener = vi.fn();

    bridge.subscribe(listener);
    const before = await bridge.getSnapshot();
    const receipt = await bridge.execute({
      proposalId: 'plan-failed', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Move and reorder.', risk: 'low', requiresConfirmation: false,
      commands: [
        { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
        { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
      ],
    });

    expect(receipt).toMatchObject({
      status: 'failed', canvasRevision: 0, snapshot: { snapshotId: before.snapshotId },
      beforeSnapshot: { snapshotId: before.snapshotId },
      documentDiff: { createdIds: [], deletedIds: [], changedIds: [], incomplete: true },
      recovery: { status: 'rolled-back' },
      commands: [
        { commandInstanceId: 'move-1', status: 'failed', errorCode: 'COMMAND_EXECUTION_FAILED' },
        { commandInstanceId: 'reorder-1', status: 'failed', errorCode: 'COMMAND_EXECUTION_FAILED' },
      ],
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(listener.mock.calls.some(([delta]) => delta.kind === 'document.changed')).toBe(false);
    bridge.dispose();
  });

  it('marks a failed rollback as a persistent document change', async () => {
    const { artis, setRegisteredCommands } = createFakeArtis();

    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn(() => {
      throw new AggregateError([new Error('step failed'), new Error('undo failed')], 'rollback failed');
    });
    const bridge = createArtisCanvasBridge(artis);
    const receipt = await bridge.execute({
      proposalId: 'plan-rollback-failed', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Move and reorder.', risk: 'low', requiresConfirmation: false,
      commands: [
        { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
        { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
      ],
    });

    expect(receipt).toMatchObject({
      status: 'failed', errorCode: 'COMMAND_ROLLBACK_FAILED', persistent: true,
      previousCanvasRevision: 0, canvasRevision: 1, affectedElementIds: ['duck'],
      recovery: { status: 'incomplete' },
    });
    bridge.dispose();
  });

  it('keeps a pending user edit separate from the plan revision', async () => {
    vi.useFakeTimers();
    const { artis, emit, setRegisteredCommands } = createFakeArtis();

    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn((steps: readonly { commandId: string; args: Record<string, unknown> }[]) => ({
      children: steps.map(step => ({ commandId: step.commandId })),
    }));
    const bridge = createArtisCanvasBridge(artis);
    const listener = vi.fn();

    bridge.subscribe(listener);
    emit('item.propertychange', { id: 'title', propertyKeys: ['text'] });
    const receipt = await bridge.execute({
      proposalId: 'plan-after-user-edit', runId: 'run-1', baseCanvasRevision: 1,
      intent: 'Move and reorder.', risk: 'low', requiresConfirmation: false,
      commands: [
        { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
        { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
      ],
    });

    expect(receipt).toMatchObject({ status: 'applied', previousCanvasRevision: 1, canvasRevision: 2 });
    expect(listener.mock.calls.map(([delta]) => ({ revision: delta.canvasRevision, origin: delta.origin })))
      .toEqual([{ revision: 1, origin: 'user' }, { revision: 2, origin: 'agent' }]);
    bridge.dispose();
  });

  it('does not report a committed plan as rolled back when receipt construction fails', async () => {
    const { artis, setRegisteredCommands } = createFakeArtis();
    const schemas = artis.operations.getItemSchemas();
    let failNextRead = false;

    artis.operations.getItemSchemas = () => {
      if (failNextRead) {
        failNextRead = false;
        throw new Error('snapshot read failed');
      }

      return schemas;
    };
    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn((steps: readonly { commandId: string; args: Record<string, unknown> }[]) => {
      failNextRead = true;

      return { children: steps.map(step => ({ commandId: step.commandId })) };
    });
    const bridge = createArtisCanvasBridge(artis);
    const receipt = await bridge.execute({
      proposalId: 'plan-receipt-failed', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Move and reorder.', risk: 'low', requiresConfirmation: false,
      commands: [
        { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
        { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
      ],
    });

    expect(receipt).toMatchObject({
      status: 'failed', errorCode: 'COMMAND_RECEIPT_FAILED', persistent: true,
      previousCanvasRevision: 0, canvasRevision: 1, recovery: { status: 'incomplete' },
    });
    bridge.dispose();
  });

  it('serializes concurrent proposals and rejects the second against the new revision', async () => {
    const { artis, emit, setRegisteredCommands } = createFakeArtis();

    setRegisteredCommands(['transform.move', 'item.reorder']);
    artis.command.getAtomicPlanCommands = () => ['transform.move', 'item.reorder'];
    artis.command.executePlan = vi.fn((steps: readonly { commandId: string; args: Record<string, unknown> }[]) => {
      emit('scene.datachange', {});

      return { children: steps.map(step => ({ commandId: step.commandId })) };
    });
    const bridge = createArtisCanvasBridge(artis);
    const commands: CanvasCommand[] = [
      { commandId: 'transform.move', commandInstanceId: 'move-1', args: { itemIds: ['duck'], deltaPosition: [20, 0] } },
      { commandId: 'item.reorder', commandInstanceId: 'reorder-1', args: { itemId: 'duck', reorderType: 'bringToFront' } },
    ];
    const first = { proposalId: 'plan-first', runId: 'run-1', baseCanvasRevision: 0, intent: 'Move.', risk: 'low' as const, requiresConfirmation: false, commands };
    const second = { ...first, proposalId: 'plan-second' };
    const [firstReceipt, secondReceipt] = await Promise.all([bridge.execute(first), bridge.execute(second)]);

    expect(firstReceipt).toMatchObject({ status: 'applied', canvasRevision: 1 });
    expect(secondReceipt).toMatchObject({ status: 'stale', previousCanvasRevision: 1, canvasRevision: 1 });
    expect(artis.command.executePlan).toHaveBeenCalledTimes(1);
    bridge.dispose();
  });

  it('coalesces document and history signals into one revisioned delta', async () => {
    vi.useFakeTimers();
    const { artis, emit } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis, { documentChangeDebounceMs: 200 });
    const listener = vi.fn();

    bridge.subscribe(listener);

    emit('item.propertychange', { id: 'title', propertyKeys: ['text'] });
    emit('scene.datachange', {});
    emit('history.change', { type: 'push' });
    await vi.advanceTimersByTimeAsync(200);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'document.changed',
      canvasRevision: 1,
      affectedElementIds: ['title'],
    }));
  });

  it('emits selection deltas without incrementing the document revision and detaches on dispose', async () => {
    const { artis, emit } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis);
    const listener = vi.fn();

    bridge.subscribe(listener);

    emit('selection.change', ['title']);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ kind: 'selection.changed', canvasRevision: 0 }));

    bridge.dispose();
    listener.mockClear();
    emit('selection.change', ['title']);
    expect(listener).not.toHaveBeenCalled();
  });

  it('emits the final viewport after a burst of transforms', async () => {
    vi.useFakeTimers();
    const { artis, emit } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis);
    const listener = vi.fn();

    bridge.subscribe(listener);
    emit('view.transform', { zoom: 1, translation: [10, 20] });
    await vi.advanceTimersByTimeAsync(50);
    const view = artis.view as { translation: number[] };

    view.translation = [40, 50];
    emit('view.transform', { zoom: 1, translation: [40, 50] });
    expect(listener).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(150);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'viewport.changed', canvasRevision: 0, viewport: { zoom: 1, x: 40, y: 50 } }));
    bridge.dispose();
  });

  it('executes one validated proposal once and returns its receipt for duplicates', async () => {
    const { artis } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis);
    const proposal = {
      proposalId: 'proposal-1',
      runId: 'run-1',
      baseCanvasRevision: 0,
      intent: 'Update title color.',
      risk: 'low' as const,
      requiresConfirmation: false,
      commands: [{
        commandId: 'item.updateProperty',
        commandInstanceId: 'command-1',
        args: { itemId: 'title', property: { color: '#1677ff' } },
      }],
    };

    const first = await bridge.execute(proposal);
    const duplicate = await bridge.execute(proposal);

    expect(artis.command.execute).toHaveBeenCalledWith('item.updateProperty', {
      itemId: 'title',
      property: { color: '#1677ff' },
    });
    expect(artis.command.execute).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({ status: 'applied', canvasRevision: 1 });
    expect(duplicate).toBe(first);
  });

  it('does not execute a pending proposal twice or emit a second document change after flush', async () => {
    vi.useFakeTimers();
    const { artis, emit } = createFakeArtis();
    let finish!: () => void;

    artis.command.execute = vi.fn(() => ({ completion: new Promise<void>(resolve => {
      finish = resolve;
    }) }));
    const bridge = createArtisCanvasBridge(artis);
    const listener = vi.fn();

    bridge.subscribe(listener);
    const proposal = {
      proposalId: 'proposal-pending', runId: 'run-1', baseCanvasRevision: 0,
      intent: 'Change title.', risk: 'low' as const, requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', commandInstanceId: 'command-pending', args: { itemId: 'title', property: { text: 'Updated' } } }],
    };
    const first = bridge.execute(proposal);
    const second = bridge.execute(proposal);
    const reused = await bridge.execute({ ...proposal, commands: [{ ...proposal.commands[0], args: { itemId: 'title', property: { text: 'Different' } } }] });

    expect(reused).toMatchObject({ status: 'rejected', errorCode: 'PROPOSAL_ID_REUSED' });
    emit('scene.datachange', {});
    finish();
    expect(await first).toBe(await second);
    await vi.advanceTimersByTimeAsync(250);
    expect(artis.command.execute).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('rejects multi-command proposals and stale proposals without executing the canvas command', async () => {
    const { artis, emit } = createFakeArtis();
    const bridge = createArtisCanvasBridge(artis);

    emit('scene.datachange', {});
    const stale = await bridge.execute({
      proposalId: 'proposal-stale',
      runId: 'run-1',
      baseCanvasRevision: 0,
      intent: 'Update title.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [{ commandId: 'item.updateProperty', commandInstanceId: 'command-1', args: { itemId: 'title', property: { color: '#1677ff' } } }],
    });
    const multi = await bridge.execute({
      proposalId: 'proposal-multi',
      runId: 'run-1',
      baseCanvasRevision: 1,
      intent: 'Update title and select it.',
      risk: 'low',
      requiresConfirmation: false,
      commands: [
        { commandId: 'item.updateProperty', commandInstanceId: 'command-1', args: { itemId: 'title', property: { color: '#1677ff' } } },
        { commandId: 'selection.set', commandInstanceId: 'command-2', args: { newSelectedIds: ['title'] } },
      ],
    });

    expect(stale.status).toBe('stale');
    expect(multi).toMatchObject({ status: 'rejected', errorCode: 'COMMAND_LIMIT_EXCEEDED' });
    expect(artis.command.execute).not.toHaveBeenCalled();
  });
});
