import { it, vi, expect, describe } from 'vitest';
import { GeneratorCreateCommand } from '../../../../../src/core/command';
import type {
  ItemCreatePlacedCommand,
  ItemCreatePlacedCommandInput,
  StateItemCreateSessionCommand,
  StateItemCreateSessionCommandInput,
} from '../../../../../src/core/command';
import { ArtisItemType } from '../../../../../src/core/item';
import { GeneratorType } from '../../../../../src/core/types';
import { ItemCreateType } from '../../../../../src/shared';

function directDelegate (createdId = 'generator-1') {
  return {
    execute: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    completion: Promise.resolve(),
    createdId,
    schema: {
      type: ArtisItemType.GENERATOR,
      id: 'stable-id',
      name: '图片生成器',
      property: {
        generatorType: GeneratorType.IMAGE,
        width: 1024,
        height: 1024,
        position: [12, 34],
      },
    },
  } as unknown as ItemCreatePlacedCommand;
}

function interactiveDelegate () {
  let resolve!: (value: { status: 'created'; itemId: string }) => void;
  const result = new Promise<{ status: 'created'; itemId: string }>(_resolve => {
    resolve = _resolve;
  });

  return {
    command: {
      execute: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      cancel: vi.fn(),
      result,
      completion: result.then(() => undefined),
    } as unknown as StateItemCreateSessionCommand,
    resolve,
  };
}

describe('GeneratorCreateCommand', () => {
  it('direct image 注入强制类型、默认尺寸、自动落位和默认选区', async () => {
    const delegate = directDelegate();
    const createPlaced = vi.fn((_input: ItemCreatePlacedCommandInput) => delegate);
    const command = new GeneratorCreateCommand({
      mode: 'direct',
      generatorType: GeneratorType.IMAGE,
      createPlaced,
      createSession: vi.fn(),
    });

    command.execute();

    expect(createPlaced).toHaveBeenCalledWith({
      schema: {
        type: ArtisItemType.GENERATOR,
        name: '图片生成器',
        property: {
          generatorType: GeneratorType.IMAGE,
          width: 1024,
          height: 1024,
        },
      },
      placement: undefined,
      select: true,
    });
    await expect(command.result).resolves.toEqual({ status: 'created', itemId: 'generator-1' });
    expect(command.createdIds).toEqual(['generator-1']);
    expect(command.isHistorical).toBe(true);
  });

  it('direct video 使用 1280x720，并保留允许的 schema 覆盖', () => {
    const delegate = directDelegate('video-generator');
    const createPlaced = vi.fn(() => delegate);
    const command = new GeneratorCreateCommand({
      mode: 'direct',
      generatorType: GeneratorType.VIDEO,
      schema: {
        id: 'custom-id',
        name: '自定义视频生成器',
        extension: { source: 'agent' },
        property: { width: 640, position: [8, 9] },
      },
      placement: { mode: 'preserve' },
      select: false,
      createPlaced,
      createSession: vi.fn(),
    });

    command.execute();
    command.undo();
    command.redo();

    expect(createPlaced).toHaveBeenCalledWith(expect.objectContaining({
      schema: {
        type: ArtisItemType.GENERATOR,
        id: 'custom-id',
        name: '自定义视频生成器',
        extension: { source: 'agent' },
        property: {
          generatorType: GeneratorType.VIDEO,
          width: 640,
          height: 720,
          position: [8, 9],
        },
      },
      placement: { mode: 'preserve' },
      select: false,
    }));
    expect(delegate.execute).toHaveBeenCalledOnce();
    expect(delegate.undo).toHaveBeenCalledOnce();
    expect(delegate.redo).toHaveBeenCalledOnce();
  });

  it('interactive 映射 createType、保持非历史，并透出统一异步结果', async () => {
    const delegate = interactiveDelegate();
    const createSession = vi.fn((_input: StateItemCreateSessionCommandInput) => delegate.command);
    const command = new GeneratorCreateCommand({
      mode: 'interactive',
      generatorType: GeneratorType.VIDEO,
      createPlaced: vi.fn(),
      createSession,
    });

    command.execute();
    delegate.resolve({ status: 'created', itemId: 'interactive-video' });

    await expect(command.result).resolves.toEqual({ status: 'created', itemId: 'interactive-video' });
    await command.completion;
    expect(createSession).toHaveBeenCalledWith({ createType: ItemCreateType.VIDEO_GENERATOR });
    expect(command.createdId).toBe('interactive-video');
    expect(command.isHistorical).toBe(false);
    expect(command.serializeReplay()).toEqual({ args: {}, replayable: false });
  });

  it('拒绝覆盖 schema.type/property.generatorType 和 interactive 专属外参数', () => {
    const base = {
      createPlaced: vi.fn(() => directDelegate()),
      createSession: vi.fn(() => interactiveDelegate().command),
    };

    expect(() => new GeneratorCreateCommand({
      mode: 'direct',
      generatorType: GeneratorType.IMAGE,
      schema: { type: ArtisItemType.SPRITE } as never,
      ...base,
    })).toThrow('schema.type');
    expect(() => new GeneratorCreateCommand({
      mode: 'direct',
      generatorType: GeneratorType.IMAGE,
      schema: { property: { generatorType: GeneratorType.VIDEO } } as never,
      ...base,
    })).toThrow('property.generatorType');
    expect(() => new GeneratorCreateCommand({
      mode: 'interactive',
      generatorType: GeneratorType.IMAGE,
      select: false,
      ...base,
    } as never)).toThrow('select');
  });

  it('direct replay 使用 delegate 固化后的 position 且不携带强制字段覆盖', () => {
    const command = new GeneratorCreateCommand({
      mode: 'direct',
      generatorType: GeneratorType.IMAGE,
      createPlaced: vi.fn(() => directDelegate()),
      createSession: vi.fn(),
    });

    expect(command.serializeReplay()).toEqual({
      args: {
        mode: 'direct',
        generatorType: GeneratorType.IMAGE,
        schema: {
          id: 'stable-id',
          name: '图片生成器',
          property: { width: 1024, height: 1024, position: [12, 34] },
        },
        placement: { mode: 'preserve' },
        select: true,
      },
      replayable: true,
    });
  });
});
