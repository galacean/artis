import { Vector2 } from '../shared';
import { deepClone } from '../utils';
import type { BaseArtis } from './base-artis';
import type { ArtisRecoveryControllerHost, ContextRecoveryOptions } from './types';
/** Capture current data snapshots, rebuild the entire instance, and restore WebGL context. @internal */
export class ArtisRecoveryController {
  /** Inject data and variant hooks.
   * @param host Host port
   */
  constructor (private readonly host: ArtisRecoveryControllerHost) {}
  // context-lost Reconstructing the instance manually (fallback mechanism)

  /**
   * Capture the current edited data and recreate an instance of the same type, attempting to restore the viewport and selection.
   * @returns The rebuilt instance
   */
  async recreate (): Promise<BaseArtis> {
    if (this.host.state._disposed) {
      throw new Error('[Artis] 实例已销毁，无法重建');
    }
    if (this.host.state.rebuilding) {
      throw new Error('[Artis] 重建进行中，禁止重入');
    }
    if (this.host.state.runInProgress) {
      throw new Error('[Artis] 初始化进行中，无法重建');
    }
    this.host.state.rebuilding = true;
    try {
      this.host.emitBase('recovery.rebuilding', { attempt: 1 });
      // Destroy the old instance only after a successful data snapshot; retain usable current data if snapshotting fails.
      await this.host.instance.waitForPendingWrites();
      if (this.host.state._disposed) { throw new Error('[Artis] 重建已被 dispose 取消'); }
      const initialize = await this.host.captureRecreationInitializer();
      const container = this.host.instance.container;
      const opts = { ...this.host.optionsSnapshot, preferences: deepClone(this.host.instance.preferences.getPreferences()) };
      const cardTypes = this.host.instance.htmlCard.registry.getAll().map(config => ({
        ...config,
        htmlInteractionSelectors: config.htmlInteractionSelectors ? [...config.htmlInteractionSelectors] : undefined,
      }));

      // 1. Before destroying the old instance, save the viewport and selection that can be restored across instances.
      let vp: { zoom: number; translation: [number, number] } | undefined;
      let sel: string[] | undefined;

      try {
        vp = {
          zoom: this.host.instance.view.zoom,
          translation: [this.host.instance.view.translation.x, this.host.instance.view.translation.y],
        };
      } catch (e) {
        console.warn('[Artis] recreate 前快照视口失败', e);
        vp = undefined;
      }
      try {
        sel = this.host.instance.selection.getSelectedIds().map(id => this.host.instance.item.toElementId(id));
      } catch (e) {
        console.warn('[Artis] recreate 前快照选区失败', e);
        sel = undefined;
      }

      // 2. New instances restore data using the current data and registration configuration without replaying the initial import data.
      await this.host.instance.disposeAsync();
      const next = this.host.createInstance(container, opts);

      try {
        next.htmlCard.registry.registerMany(cardTypes);
        await initialize(next);
      } catch (error) {
        try {
          await next.disposeAsync();
        } catch (cleanupError) {
          console.warn('[Artis] 重建失败后清理新实例失败', cleanupError);
        }
        throw error;
      }

      // 3. Effort to restore the viewport and selection; partial failure through recovery.failed; but not abandoning the new instance.
      let restoreFailed = false;

      if (vp) {
        try {
          next.view.setZoom(vp.zoom);
          next.view.setTranslation(new Vector2(vp.translation[0], vp.translation[1]));
        } catch (e) {
          restoreFailed = true;
          console.warn('[Artis] recreate 后还原视口失败', e);
        }
      }
      if (sel && sel.length > 0) {
        try {
          // sel has been translated to stable. elementId (schemaId). New instance registry is a new mapping. To revert to instanceId, restore to the original state.
          next.selection.setSelectedItems(sel.map(id => next.item.toVfxItemId(id)));
        } catch (e) {
          restoreFailed = true;
          console.warn('[Artis] recreate 后还原选区失败', e);
        }
      }
      if (restoreFailed) {
        next.emit('recovery.failed', { reason: 'viewport/selection restore failed after recreate' });
      }

      return next;
    } finally {
      this.host.state.rebuilding = false;
    }
  }

  // context-lost Light synchronization (recovery on the spot upon effect Player failure)
  /**
   * After restoring the WebGL context, synchronize data, camera, and Gizmo.
   * @param onRecovered Ready callback for recovery
   */
  onContextRestored (
    onRecovered?: (self: BaseArtis) => void,
  ): void {
    // 1. Do not re-enter the lower context during the same round of synchronization.
    if (this.host.state.restoring) {
      return;
    }
    this.host.state.restoring = true;
    const syncFailures: string[] = [];

    try {
      // 2. Synchronize data, camera, and current Gizmo state within the isolated failure boundary.
      try {
        this.host.instance.item.syncAllItemsFromPlayer();
      } catch {
        // Fail synchronization without blocking recovery (data layer is still available); log the failure steps for accurate external delivery to the host.
        syncFailures.push('syncAllItemsFromPlayer');
      }
      try {
        this.host.instance.interaction.refreshCamera();
      } catch {
        // Camera refresh failure is ignored (the plane itself is not in GL state)
        syncFailures.push('refreshCamera');
      }
      try {
        this.host.instance.states.reapply();
      } catch {
        syncFailures.push('reapplyGizmoTool');
      }
      // 3. Summarize the failed synchronization, release the frozen state, and then publish a unique recovery notification to the host.
      this.host.state.contextLost = false;
      this.host.emitBase('renderer.contextrestored', { syncFailures });
      onRecovered?.(this.host.instance);
    } finally {
      this.host.state.restoring = false;
    }
  }

  /**
   * Save context and restore callback to minimize the cost of the wiring's lost and recovered event.
   * @param options When the context is lost and recovered, the callback to the same instance is completed.
   */
  configureContextRecovery (options: ContextRecoveryOptions): void {
    this.host.state.contextRecoveryOptions = options;
  }

  /**
   * When the rendering context is lost, the write is frozen, and the subscriber is notified to restore.
   * @internal
   */
  handleRendererContextLost (): void {
    if (this.host.state.contextRecoveryOptions) {
      this.host.state.contextLost = true;
      this.host.state.contextRecoveryOptions.onLost?.(this.host.instance);
    }
    this.host.emitBase('renderer.contextlost');
  }

  /**
   * Receive the context restoration signal from the renderer, execute lightweight synchronization as per configuration, or directly publish the restoration event.
   * @internal
   */
  handleRendererContextRestored (): void {
    if (this.host.state.contextRecoveryOptions) {
      this.onContextRestored(this.host.state.contextRecoveryOptions.onRecovered);

      return;
    }
    this.host.emitBase('renderer.contextrestored', { syncFailures: [] });
  }
}
