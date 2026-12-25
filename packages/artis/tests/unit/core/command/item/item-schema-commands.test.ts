/**
 * Command unit tests for the Schema, Font, and Generator resources series.
 *
 * Coverage:
 * 1. ItemUpdatePropertyBySchemaCommand: Update property by ItemSchema + undo/redo
 * 2. ItemSetFontFamilyCommand: fontFamily / fontUrl setting + undo/redo
 * 3. ItemSetGeneratorResourceCommand: generates + undoes + redoes
 *
 * Implement a substitute for the required subsets of ItemService to verify the snapshot / call / restore logic of Command.
 */
import { it, vi, expect, describe } from 'vitest';
import { ItemSetFontFamilyCommand, ItemSetGeneratorResourceCommand, ItemUpdatePropertyBySchemaCommand } from '../../../../../src/core/command';
import type { ItemService } from '../../../../../src/core/service';
import type { ItemSchema, SpriteItemSchema } from '../../../../../src/core/types';
import { ArtisItemType } from '../../../../../src/core/item';

describe('ItemUpdatePropertyBySchemaCommand', () => {
  /**
   * Construct a substitute: maintain an id → property memory table; getItemSchema returns the current snapshot.
   * changeItemPropertyBySchema - This function merges the provided property back into the in-memory table.
   * @param initial Initial attribute table.
   */
  function createService (initial: Record<string, Record<string, unknown>>) {
    const store: Record<string, Record<string, unknown>> = JSON.parse(JSON.stringify(initial));

    const service = {
      /**
       * Return the properties of elements in the shared memory table.
       * @param id Element ID.
       */
      getArtisItem (id: string) {
        return store[id] ? { property: store[id] } : undefined;
      },
      /**
       * Snapshots of the schema required for the command to be undone from the current attribute.
       * @param id Element ID.
       */
      getItemSchema (id: string): ItemSchema | undefined {
        if (!store[id]) {
          return undefined;
        }

        const property = JSON.parse(JSON.stringify(store[id])) as SpriteItemSchema['property'];

        return { type: ArtisItemType.SPRITE, id, property };
      },
      /**
       * Merge properties from one or more schemas into the in-memory table.
       * @param schema the schema or list of schemas to apply
       */
      async changeItemPropertyBySchema (schema: ItemSchema | ItemSchema[]): Promise<string[]> {
        const schemas = Array.isArray(schema) ? schema : [schema];
        const updated: string[] = [];

        for (const info of schemas) {
          const id = info.id;

          if (!id || !store[id]) {
            continue;
          }
          Object.assign(store[id], (info as { property: Record<string, unknown> }).property);
          updated.push(id);
        }

        return updated;
      },
      emitError: vi.fn(),
    };

    return { service: service as unknown as ItemService, store };
  }

  it('execute 应用新属性，undo 还原旧属性', async () => {
    const { service, store } = createService({ a: { width: 100, height: 100 } });
    const command = new ItemUpdatePropertyBySchemaCommand({
      schema: { type: ArtisItemType.SPRITE, id: 'a', property: { width: 200 } } as unknown as ItemSchema,
      itemService: service,
    });

    command.execute();
    await Promise.resolve();
    expect(store.a.width).toBe(200);

    command.undo();
    await Promise.resolve();
    expect(store.a.width).toBe(100);

    command.redo();
    await Promise.resolve();
    expect(store.a.width).toBe(200);
  });

  it('元素不存在时不抛错', () => {
    const { service } = createService({});
    const command = new ItemUpdatePropertyBySchemaCommand({
      schema: { type: ArtisItemType.SPRITE, id: 'missing', property: { width: 10 } } as unknown as ItemSchema,
      itemService: service,
    });

    expect(() => command.execute()).not.toThrow();
  });

  it('异步属性应用失败会回流 command error 事件', async () => {
    const original = new Error('apply schema failed');
    const emitError = vi.fn();
    const service = {
      getItemSchema: vi.fn(() => ({
        type: ArtisItemType.SPRITE,
        id: 'a',
        property: { width: 100 },
      } as unknown as ItemSchema)),
      changeItemPropertyBySchema: vi.fn(() => Promise.reject(original)),
      emitError,
    } as unknown as ItemService;
    const command = new ItemUpdatePropertyBySchemaCommand({
      schema: { type: ArtisItemType.SPRITE, id: 'a', property: { width: 200 } } as unknown as ItemSchema,
      itemService: service,
    });

    command.execute();
    await command.completion;

    expect(emitError).toHaveBeenCalledWith(original, 'command-execute', { commandId: 'item.updatePropertyBySchema' });
  });
});

describe('ItemSetFontFamilyCommand', () => {
  /**
   * Construct a service replacement that records font properties and calls Player synchronously.
   * @param initial Initial font attributes.
   */
  function createService (initial: { fontFamily?: string; fontUrl?: string }) {
    const property: { fontFamily?: string; fontUrl?: string } = { ...initial };
    const updateTextContent = vi.fn((_id: string, content: { fontFamily?: string; fontUrl?: string }) => {
      if (content.fontFamily !== undefined) {
        property.fontFamily = content.fontFamily;
      }
      property.fontUrl = content.fontUrl;

      return Promise.resolve();
    });

    const service = {
      getArtisItem () {
        // type: 'text',  to satisfy the text type guard for apply (added in concurrent refactor)
        return { type: ArtisItemType.TEXT, property };
      },
      updateTextContent,
    };

    return { service: service as unknown as ItemService, property, updateTextContent };
  }

  it('execute 设置新字体与 fontUrl，undo 还原', () => {
    const { service, property } = createService({ fontFamily: 'Arial', fontUrl: 'old.woff' });
    const command = new ItemSetFontFamilyCommand({
      itemId: 't',
      fontFamily: 'SimSun',
      fontUrl: 'new.woff',
      itemService: service,
    });

    command.execute();
    expect(property.fontFamily).toBe('SimSun');
    expect(property.fontUrl).toBe('new.woff');

    command.undo();
    expect(property.fontFamily).toBe('Arial');
    expect(property.fontUrl).toBe('old.woff');

    command.redo();
    expect(property.fontFamily).toBe('SimSun');
    expect(property.fontUrl).toBe('new.woff');
  });

  it('fontFamily 通过 updateTextContent 同步到 Player', () => {
    const { service, updateTextContent } = createService({ fontFamily: 'Arial' });

    new ItemSetFontFamilyCommand({ itemId: 't', fontFamily: 'Kai', itemService: service }).execute();

    // Send fontFamily and fontUrl together; without a URL, treat it as a system font.
    expect(updateTextContent).toHaveBeenCalledWith('t', { fontFamily: 'Kai', fontUrl: undefined });
  });
});

describe('ItemSetGeneratorResourceCommand', () => {
  /** Create a service replacement that converts observable generators, deletes, and reconstructs snapshots. */
  function createService () {
    const generatorSnapshot = { type: ArtisItemType.GENERATOR, id: 'g', property: { generatorType: 'image' } } as unknown as ItemSchema;
    const setGeneratorResourceCoreConversion = vi.fn(() => ({ id: 'g' }));
    const removeItem = vi.fn();
    const createItemCore = vi.fn((schema: ItemSchema) => ({ id: schema.id ?? 'g' }));

    const service = {
      /**
       * Returns the schema snapshot required to revoke the generator.
       * @param id Element ID.
       */
      getItemSchema (id: string): ItemSchema | undefined {
        return id === 'g' ? generatorSnapshot : undefined;
      },
      setGeneratorResourceCoreConversion,
      removeItem,
      createItemCore,
    };

    return { service: service as unknown as ItemService, setGeneratorResourceCore: setGeneratorResourceCoreConversion, removeItem, createItemCore };
  }

  it('execute 快照 generator 并调用 setGeneratorResourceCore', () => {
    const { service, setGeneratorResourceCore } = createService();
    const command = new ItemSetGeneratorResourceCommand({ itemId: 'g', resourceUrl: 'img.png', itemService: service });

    command.execute();
    expect(setGeneratorResourceCore).toHaveBeenCalledWith('g', 'img.png');
  });

  it('undo 删除转换后元素并用快照重建 generator', () => {
    const { service, removeItem, createItemCore } = createService();
    const command = new ItemSetGeneratorResourceCommand({ itemId: 'g', resourceUrl: 'img.png', itemService: service });

    command.execute();
    command.undo();
    expect(removeItem).toHaveBeenCalledWith('g');
    expect(createItemCore).toHaveBeenCalledTimes(1);
  });

  it('redo 重新调用 setGeneratorResourceCore', () => {
    const { service, setGeneratorResourceCore } = createService();
    const command = new ItemSetGeneratorResourceCommand({ itemId: 'g', resourceUrl: 'img.png', itemService: service });

    command.execute();
    command.redo();
    expect(setGeneratorResourceCore).toHaveBeenCalledTimes(2);
  });
});
