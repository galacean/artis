import type { ArtisLifecycleControllerHost } from './types';
/** Manage initialization mutual exclusion, asynchronous invalidation checks, and resource disposal in dependency order. @internal */
export class ArtisLifecycleController {
  /** Inject data and variant hooks.
   * @param host Host port
   */
  constructor (private readonly host: ArtisLifecycleControllerHost) {}
  /**
   * Start the initial attempt once, returning the generation of the lifecycle for validating the asynchronous continuation.
   * @param operation Initial entry name
   */
  beginRun (operation: 'run' | 'reproduce'): number {
    if (this.host.state._disposed) {
      throw new Error(`[Artis] 实例已销毁，无法 ${operation}`);
    }
    if (this.host.state.rebuilding) {
      throw new Error(`[Artis] 重建进行中，${operation} 被冷冻态拦截`);
    }
    if (this.host.state.contextLost) {
      throw new Error(`[Artis] context 已丢失，恢复中，${operation} 被拦截`);
    }
    if (this.host.state.runInProgress) {
      throw new Error(`[Artis] ${operation} 进行中，禁止重入`);
    }
    if (this.host.state.runAttempted) {
      throw new Error(`[Artis] 同一实例只能初始化一次，无法再次 ${operation}`);
    }
    this.host.state.runAttempted = true;
    this.host.state.runInProgress = true;

    return this.host.state.lifecycleGeneration;
  }

  /** Return the plugin and extension initialization tasks for the current instance. */
  waitForPluginSetup (): Promise<void> {
    return this.host.state.pluginSetupCompletion;
  }

  /**
   * Verification of asynchronous initialization remains applicable to the current live instance.
   * @param generation The generation number returned by beginRun.
   */
  assertRunActive (generation: number): void {
    if (this.host.state._disposed || generation !== this.host.state.lifecycleGeneration) {
      throw new Error('[Artis] 初始化已被 dispose 取消');
    }
  }

  /** End the current initialization mutex zone. */
  endRun (): void {
    this.host.state.runInProgress = false;
  }

  /**
   * Start destroying the transaction. Synchronize the instance of the marker instance, release it asynchronously, and log any errors to the console; use `disposeAsync` to wait for the result.
   */
  dispose (): void {
    void this.disposeAsync().catch((error: unknown) => {
      console.error('[Artis] dispose 未完整成功', error);
    });
  }

  /**
   * Wait for the complete destruction; all steps are executed best-effort, and failures are aggregated and thrown after the process.
   * @returns Release the transaction for the current instance, ensuring uniqueness.
   */
  disposeAsync (): Promise<void> {
    if (this.host.state.disposalPromise) {
      return this.host.state.disposalPromise;
    }
    this.host.state._disposed = true;
    this.host.state.lifecycleGeneration++;
    let resolveDisposal!: () => void;
    let rejectDisposal!: (error: unknown) => void;

    this.host.state.disposalPromise = new Promise<void>((resolve, reject) => {
      resolveDisposal = resolve;
      rejectDisposal = reject;
    });
    void this.performDispose().then(resolveDisposal, rejectDisposal);

    return this.host.state.disposalPromise;
  }

  /** Execute the full release in the order of dependencies, isolating the exceptions of each cleaner. */
  async performDispose (): Promise<void> {
    const errors: Error[] = [];
    /**
     * Execute a synchronous cleanup step and collect exceptions.
     * @param label Clean Step Name
     * @param action Cleaning action
     */
    const run = (label: string, action: () => void): void => {
      try {
        action();
      } catch (error) {
        errors.push(new Error(`[Artis] ${label} 释放失败`, { cause: error }));
      }
    };
    /**
     * Execute an asynchronous cleanup step and collect exceptions.
     * @param label Clean Step Name
     * @param action Cleaning action
     */
    const runAsync = async (label: string, action: () => void | Promise<void>): Promise<void> => {
      try {
        await action();
      } catch (error) {
        errors.push(new Error(`[Artis] ${label} 释放失败`, { cause: error }));
      }
    };

    // Prevent image writes before any async release to ensure that Store and renderer can safely use them.
    run('取消资源加载', () => this.host.instance.assets.beginDispose());
    run('Loading 提示', () => this.host.instance.loadingTips.dispose());

    // 1. First, block input, notify the host, and remove all cross-service observations.
    run('快捷键', () => this.host.resources.keybinding?.dispose());
    run('dispose 事件', () => {
      this.host.emitBase('artis.dispose');
    });
    run('截图服务', () => {
      this.host.instance.screenshot.dispose();
    });
    run('HTML 卡片服务', () => {
      this.host.instance.htmlCard.dispose();
    });
    run('Selection 监听', () => this.host.resources.selectionBindingsOff?.());
    this.host.resources.selectionBindingsOff = undefined;
    run('核心事件监听', () => this.host.resources.coreEventBindingsOff?.());
    this.host.resources.coreEventBindingsOff = undefined;
    run('状态运行时监听', () => this.host.resources.stateRuntimeOff?.());
    this.host.resources.stateRuntimeOff = undefined;
    await runAsync('变体资源', () => this.host.disposeVariantResources());

    // 2. Disable monitoring injection, then wait for the plugin to fully exit. The plugin can still safely access the host resources that have not been released.
    run('FPS 现场快照', () => this.host.resources.statsReportService?.dispose());
    this.host.resources.statsReportService = undefined;
    run('稳定性监控', () => this.host.resources.stabilityFacade?.dispose());
    this.host.resources.stabilityFacade = undefined;
    run('错误监控', () => this.host.resources.errorFacade?.dispose());
    this.host.resources.errorFacade = undefined;
    run('资源性能监控注入', () => {
      this.host.instance.item.setPerfMonitor(undefined);
    });
    run('性能监控', () => this.host.resources.perfFacade?.dispose());
    this.host.resources.perfFacade = undefined;
    await runAsync('插件系统', () => this.host.instance.plugins.dispose());

    // 3. After the plugin exits, release its dependent business services and states.
    run('资源导入服务', () => {
      this.host.instance.assetImport.dispose();
    });
    run('自定义元素资源', () => this.host.instance.item.releaseCustomItems());
    run('资源管理器', () => {
      this.host.instance.assets.dispose();
    });
    await runAsync('适配器资源', () => this.host.instance.assets.waitForCleanup());
    run('历史记录', () => {
      this.host.instance.history.clear();
    });
    run('命令守卫', () => {
      this.host.instance.command.setCommandGuard(undefined);
    });
    run('mutation 记录器', () => {
      this.host.instance.item.setMutationRecorder(undefined);
    });
    run('历史错误出口', () => {
      this.host.instance.history.setErrorEventHandler(undefined);
    });
    run('命令服务', () => {
      this.host.instance.command.dispose();
    });
    run('历史记录资源', () => {
      this.host.instance.history.dispose();
    });
    run('命令轨迹缓冲', () => {
      this.host.resources.commandTraceBuffer?.dispose();
    });
    this.host.resources.commandTraceBuffer = undefined;
    run('Store', () => {
      this.host.instance.store.unbind();
    });

    // 4. The pipeline is released from top to bottom; failure in any step does not halt subsequent steps.
    run('Gizmo 装配资源', () => this.host.resources.gizmoBootstrap?.dispose());
    this.host.resources.gizmoBootstrap = undefined;
    run('交互合成', () => this.host.resources.gizmoComposition?.dispose());
    this.host.resources.gizmoComposition = undefined;
    run('状态管理器', () => {
      this.host.instance.states.dispose();
    });
    run('视口服务', () => {
      this.host.instance.view.dispose();
    });
    run('渲染器', () => {
      this.host.instance.renderer.dispose();
    });
    this.host.resources.operations = undefined;

    run('公开事件', () => {
      this.host.resources.publicEventsOff?.();
    });
    if (errors.length > 0) {
      throw new AggregateError(errors, `[Artis] dispose 共 ${errors.length} 项失败`);
    }
  }
}
