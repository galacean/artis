import { spec, Vector2, rulerConfig } from '../../shared';
import type { Composition } from '../../shared';
import type { WiringContext } from './wiring-context';
import type { ViewportState, StateChangeEvent } from '../../core';

/**
 * Isolate internal event steps to avoid single listener exceptions from interrupting subsequent synchronization of the same business event.
 * @param label Name of the failed step
 * @param operation Pending Steps
 */
function runIsolated (label: string, operation: () => void): void {
  try {
    operation();
  } catch (error) {
    console.error(`[Artis] ${label} 失败`, error);
  }
}

/**
 * Create an idempotent reverse unbind function.
 * @param offs Symmetric unbinding function
 * @returns A reusable unified unbinding function.
 */
function createDisposer (offs: (() => void)[]): () => void {
  let disposed = false;

  return () => {
    if (disposed) {
      return;
    }
    disposed = true;
    for (const off of offs.reverse()) {
      runIsolated('事件监听解绑', off);
    }
  };
}

/**
 * @internal
 * Forward events from core services (preferences, viewport, rendering, selection, state).
 * @param ctx Wiring context after core services have been assembled
 * @returns All core event unbinding functions are idempotent.
 */
export function setupCoreEventBindings (ctx: WiringContext): () => void {
  const offs: (() => void)[] = [];
  let pendingViewState: ViewportState | undefined;
  let cancelScheduledFrame: (() => void) | undefined;

  /**
   * In the next frame; revert to the timer in non-browser testing environments.
   * @param callback The task to be executed in the next frame.
   * @returns Function cancelling tasks that have not yet executed
   */
  const scheduleFrame = (callback: () => void): (() => void) => {
    if (typeof globalThis.requestAnimationFrame === 'function') {
      const frameId = globalThis.requestAnimationFrame(callback);

      return () => {
        globalThis.cancelAnimationFrame(frameId);
      };
    }
    const timerId = globalThis.setTimeout(callback, 0);

    return () => {
      globalThis.clearTimeout(timerId);
    };
  };

  /**
   * Submit the last viewport transformation for this frame to avoid redundant matrix refreshes due to consecutive pan/zoom gestures.
   */
  const flushViewChange = (): void => {
    cancelScheduledFrame = undefined;
    const state = pendingViewState;

    pendingViewState = undefined;
    if (!state) {
      return;
    }
    if (state.source !== 'gizmo') {
      runIsolated('view.change applyViewportToPlayer', () => {
        ctx.renderer.applyViewportToPlayer(state, ctx.view.size);
      });
    }
    // resize will first retain the old drawing buffer; then write to the camera in the latest viewport before submitting.
    // Resize the physical canvas to ensure a full render using the latest values.
    runIsolated('view.change flushPlayerResize', () => {
      ctx.renderer.playerAdapter.flushResize();
    });
    runIsolated('view.change refreshViewport', () => {
      ctx.interaction.refreshViewport();
    });
    runIsolated('view.change refreshCamera', () => {
      ctx.interaction.refreshCamera();
    });
    runIsolated('view.change initInteractionPlane', () => {
      ctx.interaction.initInteractionPlane();
    });
    runIsolated('view.transform emit', () => {
      ctx.emit('view.transform', state);
    });
  };

  /**
   * Merge viewport transformations within the same frame.
   * @param state Latest viewport state
   */
  const viewChange = (state: ViewportState): void => {
    pendingViewState = state;
    cancelScheduledFrame ??= scheduleFrame(flushViewChange);
  };

  /**
   * The size change is handled by the Player canvas resize event; the subsequent change event handles merging the refresh matrix.
   * @param size "Latest container dimensions"
   */
  const viewResize = (size: [number, number]): void => {
    runIsolated('view.resize renderer.resize', () => {
      ctx.renderer.resize(new Vector2(size[0], size[1]));
    });
  };
  /**
   * Synchronize the new scene's camera and interaction plane.
   * @param composition The code has been loaded.
   */
  const sceneLoaded = (composition: Composition): void => {
    runIsolated('sceneLoaded setClipMode', () => {
      ctx.view.setClipMode(composition?.camera?.clipMode ?? spec.CameraClipMode.portrait);
    });
    runIsolated('sceneLoaded refreshViewport', () => {
      ctx.interaction.refreshViewport();
    });
    runIsolated('sceneLoaded refreshCamera', () => {
      ctx.interaction.refreshCamera();
    });
    runIsolated('sceneLoaded initInteractionPlane', () => {
      ctx.interaction.initInteractionPlane();
    });
    runIsolated('scene.loaded emit', () => {
      ctx.emit('scene.loaded');
    });
  };
  /** Forward WebGL context loss. */
  const contextLost = (): void => {
    runIsolated('renderer contextLost', () => {
      ctx.handleRendererContextLost();
    });
  };
  /** Forward the WebGL context restoration. */
  const contextRestored = (): void => {
    runIsolated('renderer contextRestored', () => {
      ctx.handleRendererContextRestored();
    });
  };
  /**
   * Pass the state change.
   * @param event Event for state changes
   */
  const stateChange = (event: StateChangeEvent): void => {
    runIsolated('stateChange', () => {
      ctx.handleStateChange(event);
    });
  };

  try {
    const configs = ctx.editor2D.getConfigManager();

    // The user preference determines the visibility of the ruler; the Gizmo automatically displays a reference line upon new creation, which also writes to the preference.
    configs.set(rulerConfig, ctx.preferences.ruler);
    offs.push(ctx.preferences.on('rulerChange', ruler => configs.set(rulerConfig, ruler)));
    offs.push(configs.onChange(rulerConfig, ({ current: { enabled, linesVisible } }) => {
      ctx.preferences.setRuler({ enabled, linesVisible });
    }));
    offs.push(() => {
      cancelScheduledFrame?.();
      cancelScheduledFrame = undefined;
      pendingViewState = undefined;
    });
    ctx.view.on('change', viewChange);
    offs.push(() => {
      ctx.view.off('change', viewChange);
    });
    ctx.view.on('resize', viewResize);
    offs.push(() => {
      ctx.view.off('resize', viewResize);
    });
    ctx.renderer.playerAdapter.on('sceneLoaded', sceneLoaded);
    offs.push(() => {
      ctx.renderer.playerAdapter.off('sceneLoaded', sceneLoaded);
    });
    ctx.renderer.playerAdapter.on('contextLost', contextLost);
    offs.push(() => {
      ctx.renderer.playerAdapter.off('contextLost', contextLost);
    });
    ctx.renderer.playerAdapter.on('contextRestored', contextRestored);
    offs.push(() => {
      ctx.renderer.playerAdapter.off('contextRestored', contextRestored);
    });
    ctx.states.on('stateChange', stateChange);
    offs.push(() => {
      ctx.states.off('stateChange', stateChange);
    });
  } catch (error) {
    createDisposer(offs)();
    throw error;
  }

  return createDisposer(offs);
}

/** Exclude locked layers by runtime ID. The plugin may also temporarily disable elements, but this code removes the ID added here. */
function bindLockedItems (ctx: WiringContext): () => void {
  const selection = ctx.editor2D.getSelection();
  const owned = new Set<string>();
  const sync = (): void => {
    const locked = new Set<string>();

    for (const item of ctx.store.items) {
      if (item.isLocked) { locked.add(item.vfxItemId); }
    }
    for (const id of owned) {
      if (!locked.has(id)) {
        selection.deleteIgnoreIds([id]);
        owned.delete(id);
      }
    }
    if (locked.size === 0) { return; }
    for (const id of locked) {
      if (!selection.ignoreIds.includes(id)) {
        selection.addIgnoreIds([id]);
        owned.add(id);
      }
    }
    const active = selection.getSelectedIds();

    if (active.some(id => locked.has(id))) {
      selection.setSelectedItems(active.filter(id => !locked.has(id)));
    }
  };
  const readyOff = ctx.on('artis.ready', sync);
  const changeOff = ctx.on('scene.datachange', sync);

  return () => {
    readyOff();
    changeOff();
    if (owned.size > 0) { selection.deleteIgnoreIds([...owned]); }
  };
}

/**
 * @internal
 * Bind and forward the Selection event.
 * @param ctx The wiring context after the completed zone assembly.
 * @returns The idempotent unbinding function for the selection event.
 */
export function setupSelectionBindings (ctx: WiringContext): () => void {
  /**
   * Convert and forward selection changes.
   * @param data Selection Item Payload
   */
  const selectionChange = (data: { newSelectedIds: string[] }): void => {
    runIsolated('selection.change emit', () => {
      ctx.emit('selection.change', data.newSelectedIds.map(id => ctx.item.toElementId(id)));
    });
  };
  /**
   * Forward and propagate option changes.
   * @param data Selection Preload Payload
   */
  const preselectChange = (data: { preSelectedId: string | undefined }): void => {
    runIsolated('selection.preselectchange emit', () => {
      ctx.emit(
        'selection.preselectchange',
        data.preSelectedId === undefined ? undefined : ctx.item.toElementId(data.preSelectedId),
      );
    });
  };
  const offs: (() => void)[] = [];

  try {
    offs.push(bindLockedItems(ctx));
    ctx.editor2D.getSelection().on('selectionchange', selectionChange);
    offs.push(() => {
      ctx.editor2D.getSelection().off('selectionchange', selectionChange);
    });
    ctx.editor2D.getSelection().on('preselectchange', preselectChange);
    offs.push(() => {
      ctx.editor2D.getSelection().off('preselectchange', preselectChange);
    });
    /** When the focus container changes, re-synchronize the selection state with Gizmo. */
    const focusChange = (): void => {
      selectionChange({ newSelectedIds: ctx.editor2D.getSelection().getSelectedIds() });
    };

    ctx.editor2D.getSelection().on('focuschange', focusChange);
    offs.push(() => {
      ctx.editor2D.getSelection().off('focuschange', focusChange);
    });
  } catch (error) {
    createDisposer(offs)();
    throw error;
  }

  return createDisposer(offs);
}
