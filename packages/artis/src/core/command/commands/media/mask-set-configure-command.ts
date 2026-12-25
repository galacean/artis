import type { MaskConfig } from '../../../../shared';
import { deepClone } from '../../../../utils/common-utils';
import type { Command } from '../../types';

/** The open or closed state of the mask tool. */
export type MaskConfigureStatus = 'open' | 'close'
/** Drawing mode of the mask tool. */
export type MaskConfigureMode = 'paint' | 'erase' | 'box-paint' | 'box-erase'

/**
 * "Public parameters of the `mask.setConfigure` method."
 */
export type MaskSetConfigureCommandInput = {
  /** Whether to open or close the mask tool. */
  status?: MaskConfigureStatus;
  /** Set the mask tool configuration to cover the value. */
  config?: Partial<MaskConfig>;
  /** Drawing, erasing, or selecting mode. */
  mode?: MaskConfigureMode;
  /** Clear the pen strokes of the current drawn mask. */
  clear?: boolean;
}

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type MaskSetConfigureCommandArgs = MaskSetConfigureCommandInput & {
  /**
   * Update the configuration of the Gizmo mask.
   * @param config The configuration item for the applied mask.
   */
  applyConfig: (config: Partial<MaskConfig>) => void;
  /** Enter the mask editing mode. */
  openMask: () => void;
  /** Clear the pen strokes drawn on the current mask. */
  clearMask: () => void;
  /** Exit the mask editing mode. */
  closeMask: () => void;
  /**
   * Switch between drawing and erasing modes for the mask.
   * @param mode Target Mask Operation Mode.
   */
  setMode: (mode: MaskConfigureMode) => void;
}

const MASK_NUMERIC_KEYS = new Set<keyof MaskConfig>([
  'brushSize',
  'brushColor',
  'maskColor',
  'maskBackgroundColor',
  'boxLineWidth',
  'boxLineColor',
]);

/**
 * Configure and switch to non-history Mask tool in fixed order.
 */
export class MaskSetConfigureCommand implements Command {
  readonly id: string;
  readonly commandId = 'mask.setConfigure';
  readonly isHistorical = false;
  readonly params: Record<string, unknown>;

  private readonly status?: MaskConfigureStatus;
  private readonly config?: Partial<MaskConfig>;
  private readonly mode?: MaskConfigureMode;
  private readonly clear: boolean;
  private readonly applyConfig: (config: Partial<MaskConfig>) => void;
  private readonly openMask: () => void;
  private readonly clearMask: () => void;
  private readonly closeMask: () => void;
  private readonly setMode: (mode: MaskConfigureMode) => void;

  /**
   * Validate and save the mask configuration parameters, bind tool operation capabilities.
   * @param args Mask state, configuration, mode, and corresponding operation callbacks.
   * @internal
   */
  constructor (args: MaskSetConfigureCommandArgs) {
    this.id = `mask.setConfigure_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    validateInput(args);
    this.status = args.status;
    this.config = args.config === undefined ? undefined : deepClone(args.config);
    this.mode = args.mode;
    this.clear = args.clear ?? false;
    this.applyConfig = args.applyConfig;
    this.openMask = args.openMask;
    this.clearMask = args.clearMask;
    this.closeMask = args.closeMask;
    this.setMode = args.setMode;
    this.params = {
      status: this.status,
      config: this.config === undefined ? undefined : deepClone(this.config),
      mode: this.mode,
      clear: this.clear,
    };
  }

  /** Fixed execution order: config -> open -> clear -> close -> mode. */
  execute (): void {
    if (this.config) {
      this.applyConfig(deepClone(this.config));
    }
    if (this.status === 'open') {
      this.openMask();
    }
    if (this.clear) {
      this.clearMask();
    }
    if (this.status === 'close') {
      this.closeMask();
    }
    if (this.mode) {
      this.setMode(this.mode);
    }
  }

  /** The mask tool configuration does not enter history and does not require restoration. */
  undo (): void { /** Empty implementation */ }

  /** Explicitly re-running with the same configuration group. */
  redo (): void {
    this.execute();
  }

  /** The mask tool configuration is non-replayable and does not export runtime operation callbacks. */
  serializeReplay (): { args: Record<string, unknown>; replayable: false } {
    return { args: {}, replayable: false };
  }
}

/**
 * Validate the mask, pattern, and configuration fields to reject unsupported or illegal values.
 * @param input The command parameters for the validated mask configuration.
 */
function validateInput (input: MaskSetConfigureCommandInput): void {
  if (input.status !== undefined && input.status !== 'open' && input.status !== 'close') {
    throw new Error('[Artis] mask.setConfigure 参数 status 必须为 open 或 close');
  }
  if (input.mode !== undefined && !['paint', 'erase', 'box-paint', 'box-erase'].includes(input.mode)) {
    throw new Error('[Artis] mask.setConfigure 参数 mode 非法');
  }
  if (input.clear !== undefined && typeof input.clear !== 'boolean') {
    throw new Error('[Artis] mask.setConfigure 参数 clear 必须为 boolean');
  }
  if (input.config === undefined) {
    return;
  }
  if (typeof input.config !== 'object' || input.config === null || Array.isArray(input.config)) {
    throw new Error('[Artis] mask.setConfigure 参数 config 必须为对象');
  }
  for (const [rawKey, value] of Object.entries(input.config)) {
    const key = rawKey as keyof MaskConfig;

    if (key === 'maskImage') {
      if (typeof value !== 'string') {
        throw new Error('[Artis] mask.setConfigure 参数 config.maskImage 必须为 string');
      }
      continue;
    }
    if (!MASK_NUMERIC_KEYS.has(key)) {
      throw new Error(`[Artis] mask.setConfigure 不支持配置项: ${rawKey}`);
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`[Artis] mask.setConfigure 参数 config.${rawKey} 必须为有限数值`);
    }
    if (key === 'brushSize' && value <= 0) {
      throw new Error('[Artis] mask.setConfigure 参数 config.brushSize 必须大于 0');
    }
  }
}
