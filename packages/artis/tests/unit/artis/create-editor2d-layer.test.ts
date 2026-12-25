// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { BaseState, TextEditState } from '../../../src/core';
import type { Renderer, CommandService, HistoryManager } from '../../../src/core';
import { effectsEditModeConfig } from '../../../src/shared';
import type { Control, Engine } from '../../../src/shared';
import type * as SharedModule from '../../../src/shared';
import { createEditorStateRuntime, createEditor2DLayer } from '../../../src/artis/create-editor-runtime';

const effectsMocks = vi.hoisted(() => ({
  items: [] as {
    engine: unknown;
    parent?: object;
    component?: {
      control?: Control;
    };
  }[],
}));

vi.mock('../../../src/shared', async importOriginal => {
  const actual = await importOriginal<typeof SharedModule>();

  class Composition {
    readonly sceneRoot = {};
    renderIndex?: number;
    playCount = 0;
    disposed = false;

    constructor (readonly engine: { sceneServer: { compositions: Composition[] } }) {
      engine.sceneServer.compositions.push(this);
    }

    setIndex (index: number): void {
      this.renderIndex = index;
    }

    play (): void {
      this.playCount++;
    }

    dispose (): void {
      this.disposed = true;
      effectsMocks.items.filter(item => item.parent === this.sceneRoot).forEach(item => item.component?.control?.dispose());
      const compositions = this.engine.sceneServer.compositions;
      const index = compositions.indexOf(this);

      if (index >= 0) {
        compositions.splice(index, 1);
      }
    }
  }

  class EditorRootItem {
    parent?: object;
    component?: {
      control?: Control;
    };

    constructor (readonly engine: unknown) {
      effectsMocks.items.push(this);
    }

    setParent (parent: object): void {
      this.parent = parent;
    }

  }

  // Replace only WebGL-dependent Editor scene nodes, retaining real Editor2D, selection, and control lifecycles.
  class Editor {
    readonly rootItem: EditorRootItem;
    readonly selection: InstanceType<typeof actual.Selection>;
    readonly editor2D: InstanceType<typeof actual.Editor2D>;

    constructor (readonly engine: Engine) {
      this.rootItem = new EditorRootItem(engine);
      this.selection = new actual.Selection(engine);
      const control = new actual.Control(engine);

      this.rootItem.component = { control };
      this.editor2D = control.addChild(new actual.Editor2D(this as unknown as InstanceType<typeof actual.Editor>));
    }
  }

  return {
    ...actual,
    Composition,
    Editor,
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  effectsMocks.items.length = 0;
});

function createEngine () {
  vi.stubGlobal('fetch', vi.fn(async () => ({ text: async () => '' })));
  const canvas = document.createElement('canvas');
  const compositions: { renderIndex?: number; playCount: number; sceneRoot: object; disposed: boolean }[] = [];

  document.createElement('div').appendChild(canvas);
  const engine = { canvas, sceneServer: { compositions } } as unknown as Engine;

  return { engine, compositions };
}

it('装配层挂载 Editor2D 并独立释放置顶合成', () => {
  const { engine, compositions } = createEngine();
  const layer = createEditor2DLayer(engine);
  const [composition] = compositions;
  const item = effectsMocks.items[0];

  expect(composition.renderIndex).toBe(Number.MAX_SAFE_INTEGER);
  expect(composition.playCount).toBe(1);
  expect(item.parent).toBe(composition.sceneRoot);
  expect(item.component?.control?.children).toContain(layer.editor2D);
  const viewport = layer.editor2D.children[0];

  expect(layer.gizmoComposition).toBe(composition);
  layer.gizmoComposition.dispose();
  expect(compositions).toHaveLength(0);
  expect(composition.disposed).toBe(true);
  expect(layer.editor2D.isDisposed).toBe(true);
  expect(viewport.isDisposed).toBe(true);
});

it('Artis 状态运行时默认关闭动效内部变换，并允许配置覆盖', () => {
  const { engine } = createEngine();
  const renderer = { playerAdapter: { player: { engine } } } as unknown as Renderer;
  const commandService = { flush: vi.fn() };
  const historyManager = { pushSession: vi.fn(), popSession: vi.fn() };
  const runtime = createEditorStateRuntime(renderer, {
    commandService: commandService as unknown as CommandService,
    historyManager: historyManager as unknown as HistoryManager,
    onTransitionError: () => {},
  });
  const configs = runtime.editor2D.getConfigManager();

  expect(configs.get(effectsEditModeConfig).allowTransform).toBe(false);
  configs.set(effectsEditModeConfig, { allowTransform: true });
  expect(configs.get(effectsEditModeConfig).allowTransform).toBe(true);

  const isolated = new BaseState('isolated', 'Isolated');

  isolated.isolated = true;
  runtime.states.register(isolated);
  isolated.enter();
  isolated.exit();
  expect(commandService.flush).toHaveBeenCalledOnce();
  expect(commandService.flush.mock.invocationCallOrder[0]).toBeLessThan(historyManager.pushSession.mock.invocationCallOrder[0]);
  expect(historyManager.popSession).toHaveBeenCalledOnce();
  runtime.states.unregister('isolated');
  isolated.enter();
  isolated.exit();
  const text = new TextEditState();

  runtime.states.register(text);
  text.enter();
  text.exit();
  expect(historyManager.pushSession).toHaveBeenCalledOnce();
  expect(historyManager.popSession).toHaveBeenCalledOnce();
  runtime.states.dispose();
  runtime.stateRuntimeOff();
  runtime.gizmoComposition.dispose();
});
