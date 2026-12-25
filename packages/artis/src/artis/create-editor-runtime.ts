import { createLoadingImageLoader } from '../core/asset/load-sprite-texture';
import type { CommandErrorEventHandler } from '../core/command/command-service';
import type { ElementIdentityStrategy } from '../core/element-registry/element-identity-strategy';
import {
  AssetImportService,
  GizmoRegistry,
  ItemService,
  StateManager,
} from '../core';
import type { Renderer } from '../core';
import { LoadingTipController } from '../core/gizmo/loading-tip-controller';
import { StateGizmoController } from '../core/gizmo/internal';
import { Composition, Editor, effectsEditModeConfig } from '../shared';
import type { Editor2D, Engine } from '../shared';
import type { ArtisOptions, CreateEditorServicesHooks, CreateEditorServicesHost, CreateEditorStateHooks } from './types';

/**
 * @internal
 * Assemble the shared `Store` elements with the resource import service, and connect mutations, errors, and performance export.
 * @param editor The created foundational services
 * @param identityStrategy Variant Identity Mapping Policy
 * @param options Instance configuration
 * @param hooks Monitoring and Event Export for Delayed Read Access
 * @returns Element and Resource Import Service
 */
export function createEditorServices (
  editor: CreateEditorServicesHost,
  identityStrategy: ElementIdentityStrategy,
  options: ArtisOptions,
  hooks: CreateEditorServicesHooks,
) {
  const loadingTips = new LoadingTipController(
    editor.editor2D.getLoadingManager(),
    createLoadingImageLoader(editor.renderer.player.engine),
    id => identityStrategy.vfxItemIdOf(id) ?? id,
  );
  const itemService = new ItemService({
    store: editor.store,
    renderer: editor.renderer,
    viewService: editor.view,
    assetManager: editor.assets,
    userPreferences: editor.preferences,
    interactionService: editor.interaction,
    identityStrategy,
    frameManager: editor.frameManager,
    loadingTips,
    fallbackSize: options.fallbackSize,
    fontLoadMaxAttempts: options.fontLoadMaxAttempts,
    previewResourceResolver: options.previewResourceResolver,
  });

  // When constructing a switch assembly with perf enabled, inject the monitor into the ItemService (for resource loading time monitoring).
  itemService.setPerfMonitor(hooks.perfMonitor);
  itemService.setMutationRecorder({
    /** Store the committed changes in the current command transaction. @param mutation The committed changes. */
    record: mutation => {
      editor.command.recordMutation(mutation);
    },
    /** Capture the mutation export associated with the asynchronous task.  */
    capture: () => editor.command.captureMutationSink(),
  });
  // Inert snapshot error monitor to capture a complete snapshot even after runtime monitoring is enabled.
  itemService.setEventEmitter(
    (event, ...args) => {
      hooks.emitBase(event, ...args);
    },
    (error, phase, ctx) => hooks.captureErrorSnapshot(error, phase, ctx),
  );
  // Command/History: Throw an exception and enter artis.error; ItemService returns the same payload, which will continue to supply.
  // Use ErrorMonitor callback to avoid re-capturing snapshots of historical/scene snapshots for each event.
  /**
     * Pass the command and the historical exception to the ItemService for unified generation of an error payload.
     * @param error Original exception
     * @param phase The command lifecycle stage where an exception occurs.
     * @param ctx Exception corresponding command context
     */
  const emitCommandError: CommandErrorEventHandler = (error, phase, ctx) =>
    itemService.emitError(error, phase, ctx);

  editor.command.setErrorEventHandler(emitCommandError);
  editor.history.setErrorEventHandler(emitCommandError);

  const assetImportService = new AssetImportService({
    provider: options.assetImportProvider,
    resolveResource: reference => editor.assets.resolveResource(reference),
    /** By reporting through a unified event export, issues can be mitigated. @param info Event payload */
    emitWarning: info => {
      hooks.emitBase('artis.warning', info);
    },
  });

  return { itemService, assetImportService, loadingTips };
}

/**
 * @internal
 * Create a sticky interaction synthesis. Attach the Editor to the scene and obtain the Editor2D interaction entry. Release the synthesis by the host.
 * @param engine A runtime engine for creating synthesis and control nodes.
 */
export function createEditor2DLayer (engine: Engine): {
  editor2D: Editor2D;
  gizmoComposition: Composition;
} {
  const composition = new Composition(engine);

  composition.setIndex(Number.MAX_SAFE_INTEGER);
  const editor = new Editor(engine);

  editor.rootItem.setParent(composition.sceneRoot);
  const editor2D = editor.editor2D;

  composition.play();

  return { editor2D, gizmoComposition: composition };
}

/**
 * @internal
 * Create a unified state replay and isolated history session management for a two-dimensional editor and runtime state.
 * @param renderer Renderer
 * @param hooks Status Error and Historical Conversation Exit
 */
export function createEditorStateRuntime (renderer: Renderer, hooks: CreateEditorStateHooks) {
  const { editor2D, gizmoComposition } = createEditor2DLayer(renderer.playerAdapter.player.engine);

  editor2D.getConfigManager().set(effectsEditModeConfig, { allowTransform: false });
  const gizmos = new GizmoRegistry({
    /** The activated Gizmo factory will be replaced and replayed with the current state. @param id Element ID */
    onReplace: id => {
      if (states.activeState.gizmos.includes(id)) {
        states.reapply();
      }
    },
  });
  const stateGizmos = new StateGizmoController(editor2D, gizmos, hooks.createGeometryHost, hooks.resolveTextItem);
  const states = new StateManager({
    runtime: stateGizmos,
    gizmos,
    /** When registering the state, isolate the historical data. When unregistering, unsubscribe from the historical data. @param state The pending registration state. */
    prepareState: state => {
      if (!state.isolated) { return; }
      const enterOff = state.on('enter', () => {
        hooks.commandService.flush();
        hooks.historyManager.pushSession();
      });
      const exitOff = state.on('exit', () => hooks.historyManager.popSession());

      return () => { enterOff(); exitOff(); };
    },
  });
  const errorOff = states.on('transitionError', hooks.onTransitionError);
  const modeOff = stateGizmos.bindEditMode(states);
  const stateRuntimeOff = (): void => {
    modeOff();
    errorOff();
  };

  return { gizmoComposition, editor2D, gizmos, stateGizmos, states, stateRuntimeOff };
}
