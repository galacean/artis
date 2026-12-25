/**
 * "Perform unit tests on the SceneBuilder component."
 *
 * Verify scene construction (with origin scene + resolveScene/assemble injection + contentSize extraction).
 * The SizeAdapt adapted branch depends on the real Player/document (SizeAdapt constructor is `new Player`).
 * The code cannot be executed in the Node.js test environment.
 */
import { it, expect, describe } from 'vitest';
import { SceneBuilder } from '../../../../src/features/scene-runtime';
import type { ArtisItem } from '../../../../src/core/item';
import { normalizeRulerData } from '../../../../src/core/types/page';
import { spec } from '../../../../src/shared';
import { createExportableScene } from '../../../../src/core/scene-io/protocol';

/**
 * Create a valid scenario that provides design dimensions.
 * @param compositionId "Composition and Component Element IDs"
 * @param size "Set the composition content size."
 */
function makeJsonScene (compositionId = 'comp1', size: [number, number] = [1080, 1920]): spec.JSONScene {
  const scene = createExportableScene(compositionId, compositionId, size, {
    fov: 60, far: 40, near: 0.1, clipMode: 1, position: [0, 0, 8], rotation: [0, 0, 0],
  });

  scene.items.push({ id: compositionId, dataType: spec.DataType.CompositionComponent } as spec.VFXItemData);

  return scene;
}

describe('SceneBuilder - origin 场景构建', () => {
  it('标尺由各场景输入独立配置，不写入播放 JSON 或原始备份', async () => {
    const json = makeJsonScene('ruler');
    const ruler = normalizeRulerData({ guides: { horizontal: [10], vertical: [20] } });
    const viewRuler = normalizeRulerData({ origin: { x: 30, y: 40 } });
    const builder = new SceneBuilder({ resolveScene: async source => source as spec.JSONScene });
    const entries = await builder.build([
      { url: json, ruler, views: [{ viewSize: [400, 300], ruler: viewRuler }, { viewSize: [200, 300] }] },
    ], false);

    expect(entries.map(entry => entry.ruler)).toEqual([ruler, viewRuler, normalizeRulerData()]);
    ruler.guides.horizontal.push(999);
    viewRuler.origin.x = 999;
    expect(entries[0].ruler!.guides.horizontal).toEqual([10]);
    expect(entries[1].ruler!.origin.x).toBe(30);
    for (const entry of entries) {
      expect(entry.scene).not.toHaveProperty('ruler');
      expect(entry.originScene).not.toHaveProperty('ruler');
    }
  });

  it('应为每个 JSON 源构建一个 origin SceneEntry', async () => {
    const jsonA = makeJsonScene('compA');
    const jsonB = makeJsonScene('compB');
    const builder = new SceneBuilder({
      resolveScene: async src => src as spec.JSONScene,
    });

    const entries = await builder.build([
      { url: jsonA },
      { url: jsonB },
    ]);

    expect(entries).toHaveLength(2);
    expect(entries[0].id).toBe('compA');
    expect(entries[0].source).toBe('origin');
    expect(entries[0].scene).toEqual(jsonA);
    expect(entries[0].originScene).toEqual(jsonA);
    expect(entries[1].id).toBe('compB');
  });

  it('resolveScene 应能解析 URL 字符串', async () => {
    const fetched = makeJsonScene('remote');
    const builder = new SceneBuilder({
      resolveScene: async src => {
        expect(typeof src).toBe('string');

        return fetched;
      },
    });
    const entries = await builder.build([{ url: 'https://example.com/scene.json' }]);

    expect(entries[0].id).toBe('remote');
  });

  it('应从主合成提取 contentSize', async () => {
    const json = makeJsonScene('c1', [800, 600]);
    const builder = new SceneBuilder({ resolveScene: async s => s as spec.JSONScene });
    const entries = await builder.build([{ url: json }]);

    expect(entries[0].contentSize).toEqual([800, 600]);
  });

  it('多个输入解析出重复 origin scene id 时 fail-fast', async () => {
    const builder = new SceneBuilder({ resolveScene: async s => s as spec.JSONScene });

    await expect(builder.build([
      { url: makeJsonScene('duplicate') },
      { url: makeJsonScene('duplicate') },
    ])).rejects.toThrow('Duplicate origin scene id \'duplicate\' at input index 1');
  });

  it('adapted 场景的 contentSize 取 viewSize（覆盖 origin 提取值），sizeAdapt 关闭时不重排', async () => {
    const json = makeJsonScene('c1', [800, 600]);
    const builder = new SceneBuilder({ resolveScene: async s => s as spec.JSONScene });
    // When adaptation is disabled, update viewport metadata only, without constructing the browser-only SizeAdapt player.
    const entries = await builder.build(
      [{ url: json, views: [{ viewSize: [400, 300] }] }],
      false,
    );

    expect(entries[0].source).toBe('origin');
    expect(entries[0].contentSize).toEqual([800, 600]);
    expect(entries[1].source).toBe('adapted');
    expect(entries[1].contentSize).toEqual([400, 300]);
  });
});

describe('SceneBuilder - assemble 注入', () => {
  it('注入的 assemble 应被调用并写入 entry.items', async () => {
    const json = makeJsonScene('c1');
    const stubItems = [{ id: 'fake', type: 'sprite' }] as unknown as ArtisItem[];
    const builder = new SceneBuilder({
      resolveScene: async s => s as spec.JSONScene,
      assemble: async () => stubItems,
    });
    const entries = await builder.build([{ url: json }]);

    expect(entries[0].items).toBe(stubItems);
  });

  it('未注入 assemble 且无 assembler 时 items 为空数组', async () => {
    const json = makeJsonScene('c1');
    const builder = new SceneBuilder({ resolveScene: async s => s as spec.JSONScene });
    const entries = await builder.build([{ url: json }]);

    expect(entries[0].items).toEqual([]);
  });
});
