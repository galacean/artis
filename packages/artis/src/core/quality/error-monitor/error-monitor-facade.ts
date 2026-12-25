import { ErrorMonitor } from './error-monitor';
import { getContainerSize } from '../../../utils';
import type { Renderer } from '../../renderer';
import type { ErrorMonitorCallback, VariantErrorSnapshot, CommandSnapshotReader } from './types';
import type { HistoryManager } from '../../history';
import type { CommandService } from '../../command';
import type { ViewService } from '../../service';
import type { Editor2D } from '../../../shared';

/**
 * @internal
 * The minimum structure for a monitored instance: methods can be read or overridden by the name of the method (for high-order function wrapping).
 * BaseArtis instances conform to this structure and can be explicitly converted to this type.
 * @param args Pass-through parameters when calling a wrapped method.
 */
export type ErrorMonitorFacadeTarget = Record<string, ((...args: unknown[]) => unknown) | undefined>

/**
 * @internal
 * ErrorMonitorFacade requires the minimum context to function: core read-only services + monitored instances.
 */
export type ErrorMonitorContext = {
  readonly historyManager: HistoryManager;
  readonly commandService: CommandService;
  /** The command is read-only projection; the CommandSnapshotReader implementation is based on the diagnostic command trajectory buffer. */
  readonly commandTrace: CommandSnapshotReader;
  readonly viewService: ViewService;
  readonly container: HTMLElement;
  readonly renderer: Renderer;
  readonly editor2D: Editor2D;
  readonly target: ErrorMonitorFacadeTarget;
  /**
   * Retrieve a variant-specific error snapshot (variant tag + corresponding form snapshot), injected by Artis/SceneArtis context.
   * The base class is not injected. The ErrorMonitor should capture a complete snapshot containing the subclass-specific fields when merging by tag.
   * Return undefined on failure/omission; artisVariant defaults to 'Artis' and variant-specific fields are absent.
   */
  readonly getArtisErrorSnapshot?: () => VariantErrorSnapshot | undefined;
}

/** The public method set of the error monitoring facade. */
const WRAPPED_METHOD_NAMES = [
  'setBackground',
  'setGroupVisibleEnabled',
  'addFilterItemNames',
  'setStaticPreviewEnabled',
  'setStaticPreviewName',
  'setAsyncEnabled',
  'setSizeAdaptEnabled',
  'setScreenShotEnabled',
  'beginBatch',
  'endBatch',
  'cancelBatch',
] as const;

type WrappedMethodRecord = {
  readonly hadOwnProperty: boolean;
  readonly descriptor?: PropertyDescriptor;
}

/**
 * @internal
 * Facade for managing the lifecycle of error monitoring monitors on demand.
 */
export class ErrorMonitorFacade {
  private _monitor?: ErrorMonitor;
  private methodsWrapped = false;
  private readonly wrappedMethods = new Map<string, WrappedMethodRecord>();
  private rendererErrorOff?: () => void;
  private rendererPlayer?: object;

  /**
   * Create an error monitoring facade and save the necessary read-only context.
   * @param ctx History, command, rendering, and snapshot read access are dependencies.
   */
  constructor (private readonly ctx: ErrorMonitorContext) { }

  /** The ErrorMonitor is available for injection into the StabilityFacade before the throttling hook is applied; it defaults to undefined when not enabled. */
  get monitor (): ErrorMonitor | undefined {
    return this._monitor;
  }

  /**
   * Enable error monitoring: create ErrorMonitor -> inject CommandService/Editor2D ->
   * Bind rendering-error listeners, then wrap public facade methods. Repeated calls only update the callback.
   * @param callback Error reporting callback
   */
  enable (callback: ErrorMonitorCallback): void {
    if (this._monitor) {
      this._monitor.setCallback(callback);

      return;
    }

    // 1. Create a monitor and connect to all read-only snapshots.
    this._monitor = new ErrorMonitor({
      /**
       * Read the snapshot of the most recent command.
       * @param count "Read the number of commands to be executed."
       * @returns The command history is up to date.
       */
      getRecentCommands: (count: number) => this.ctx.commandTrace.getRecentCommands(count),
      /**
       * Read the dimensions of the current scene.
       * @returns Current scene content size
       */
      getSceneSize: () => ({
        width: this.ctx.viewService.size.x,
        height: this.ctx.viewService.size.y,
      }),
      /**
       * Read the viewport transformation and container dimensions.
       * @returns Current viewport state
       */
      getViewport: () => ({
        zoom: this.ctx.viewService.zoom,
        translation: [this.ctx.viewService.translation.x, this.ctx.viewService.translation.y],
        size: getContainerSize(this.ctx.container),
        contentRatio: this.ctx.viewService.contentRatio,
      }),
      // Variants snapshots are provided by each Artis implementation based on the discriminator tag. By default, only common fields are retained.
      getArtisErrorSnapshot: this.ctx.getArtisErrorSnapshot,
    });
    this._monitor.setCallback(callback);

    // 2. Inject commands, history, and gesture error boundaries into the same monitor.
    this.ctx.commandService.setErrorMonitor(this._monitor);
    this.ctx.historyManager.setErrorMonitor(this._monitor);
    this.ctx.editor2D.setErrorMonitor(this._monitor);

    // 3. The player is ready to render; otherwise, the entry point is bound after the `run` call.
    this.bindRendererErrorListenerIfReady();

    // 4. Wrap public facade methods, ensuring repeated enable calls do not wrap them again.
    if (!this.methodsWrapped) {
      this.wrapPublicMethods();
      this.methodsWrapped = true;
    }
  }

  /**
   * Attempt to bind the Player render error listener.
   * Call once during enable and once during run when renderer is ready, ensuring correct binding in either invocation order.
   */
  tryBindRendererErrorListener (): void {
    this.bindRendererErrorListenerIfReady();
  }

  /**
   * Destroy the monitor (clear throttling records and callback references).
   */
  dispose (): void {
    this.unbindRendererErrorListener();
    this.restorePublicMethods();
    const cleanups = [
      () => {
        this.ctx.commandService.setErrorMonitor(undefined);
      },
      () => {
        this.ctx.historyManager.setErrorMonitor(undefined);
      },
      () => {
        this.ctx.editor2D.setErrorMonitor(undefined);
      },
      () => this._monitor?.dispose(),
    ];

    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // Monitoring cleanup failures must not interrupt the host's main disposal chain.
      }
    }
    this._monitor = undefined;
  }

  /** Bind rendering-error listeners if both monitor and Player are ready; otherwise skip safely. */
  private bindRendererErrorListenerIfReady (): void {
    if (!this._monitor) {
      return;
    }
    const player = this.ctx.renderer.playerAdapter.player;

    if (player == null) {
      return;
    }
    if (this.rendererPlayer === player) {
      return;
    }
    this.unbindRendererErrorListener();
    const monitor = this._monitor;
    /**
     * Report Player rendering error.
     * @param error Player original exception
     */
    const listener = (error: unknown): void => {
      monitor.report(error, 'renderer');
    };

    try {
      const off = player.on('rendererror', listener);

      this.rendererPlayer = player;
      this.rendererErrorOff = typeof off === 'function'
        ? off
        : () => {
          player.off('rendererror', listener);
        };
    } catch {
      this.rendererPlayer = undefined;
      this.rendererErrorOff = undefined;
    }
  }

  /**
   * Wrap the public methods of the facade layer with higher-order functions, automatically reporting errors to ErrorMonitor when an error occurs.
   * Wrapped methods preserve behavior and continue propagating errors, adding only monitor.report calls.
   */
  private wrapPublicMethods (): void {
    if (!this._monitor) {
      return;
    }
    const target = this.ctx.target;

    for (const methodName of WRAPPED_METHOD_NAMES) {
      const original = target[methodName];

      if (typeof original === 'function') {
        const hadOwnProperty = Object.prototype.hasOwnProperty.call(target, methodName);

        this.wrappedMethods.set(methodName, {
          hadOwnProperty,
          descriptor: hadOwnProperty ? Object.getOwnPropertyDescriptor(target, methodName) : undefined,
        });
        target[methodName] = this.createMethodWrapper(methodName, original);
      }
    }
  }

  /**
   * Wrap a single public method to expose both synchronous and asynchronous exceptions, while preserving the return value and error handling behavior.
   * @param methodName The name of the method for error context.
   * @param fn The method to be wrapped
   * @returns Wrap the method to preserve the original call signature.
   */
  private createMethodWrapper<T extends (...args: unknown[]) => unknown> (methodName: string, fn: T): T {
    const report = this.reportMethodError.bind(this);

    return function (this: unknown, ...args: unknown[]) {
      try {
        const result = fn.apply(this, args);

        if (result != null && typeof (result as { then?: unknown }).then === 'function') {
          return Promise.resolve(result).catch((error: unknown) => {
            report(error, methodName);
            throw error;
          });
        }

        return result;
      } catch (error) {
        report(error, methodName);
        throw error;
      }
    } as T;
  }

  /**
   * Report an exception from an exposed method to the current monitor.
   * @param error Original exception
   * @param methodName public method name
   */
  private reportMethodError (error: unknown, methodName: string): void {
    this._monitor?.report(error, 'method', { methodName });
  }

  /** Remove the current Player's render error listener. */
  private unbindRendererErrorListener (): void {
    const off = this.rendererErrorOff;

    this.rendererErrorOff = undefined;
    this.rendererPlayer = undefined;
    try {
      off?.();
    } catch {
      // Error rendering listeners are bypassed, unbinding fails to prevent host release.
    }
  }

  /** Restore the original prototype inheritance or prototype lookup behavior of a wrapped method. */
  private restorePublicMethods (): void {
    for (const [methodName, record] of this.wrappedMethods) {
      try {
        if (record.hadOwnProperty && record.descriptor) {
          Object.defineProperty(this.ctx.target, methodName, record.descriptor);
        } else {
          Reflect.deleteProperty(this.ctx.target, methodName);
        }
      } catch {
        // Do not block the cleanup of other monitoring when a single method fails to recover.
      }
    }
    this.wrappedMethods.clear();
    this.methodsWrapped = false;
  }
}
