import { describe, expect, it, vi } from 'vitest';
import type { ArtisCanvasAdapter, DispatchedCanvasCommand } from '../../src/bridge';
import { executeValidatedCommand } from '../../src/bridge/command-executor';

function dispatched (commandId: string): DispatchedCanvasCommand {
  return {
    command: { commandId, commandInstanceId: 'command-1', args: {} },
    args: {},
    affectedElementIds: ['source'],
    changesDocument: true,
    requiresConfirmation: false,
  };
}

function adapter (execute: () => unknown): ArtisCanvasAdapter {
  return { command: { execute: vi.fn(execute) } } as unknown as ArtisCanvasAdapter;
}

describe('executeValidatedCommand resource receipts', () => {
  it('waits for the crop upload and returns the created ID only when ready', async () => {
    let complete!: () => void;
    const completion = new Promise<void>(resolve => {
      complete = resolve;
    });
    const command = { createdIds: ['cut-1'], completion, finalUrl: undefined as string | undefined };
    const pending = executeValidatedCommand(adapter(() => command), dispatched('sprite.createFromCut'));

    command.finalUrl = 'https://assets.example.test/cut.png';
    complete();
    const result = await pending;

    expect(result.commands[0]).toMatchObject({
      status: 'applied',
      details: { createdIds: ['cut-1'], resourceStatus: 'ready' },
    });
    expect(result.commands[0].details).not.toHaveProperty('finalUrl');
  });

  it('reports an import failure placeholder without claiming its resource is ready', async () => {
    const result = await executeValidatedCommand(adapter(() => ({
      createdIds: ['placeholder-1'],
      completion: Promise.resolve(),
      error: new Error('private upstream URL'),
    })), dispatched('asset.import'));

    expect(result.commands[0]).toMatchObject({
      status: 'applied',
      details: { createdIds: ['placeholder-1'], resourceStatus: 'failed' },
    });
    expect(JSON.stringify(result)).not.toContain('private upstream URL');
  });
});
