/**
 * Environment-driven timeout/poll helpers used by the media providers.
 * Operators get out-of-band tunables without code changes: probe a positive
 * integer from `process.env[name]`, fall back to a built-in default if it is
 * missing, blank, or non-positive. Construct-time options still beat the env
 * (tests pass `pollIntervalMs: 0` directly so they stay deterministic). All
 * Artis Agent knobs are prefixed `AA_`.
 */

export function positiveIntegerFromEnv (name: string, fallback: number): number {
  const parsed = Number(process.env[name]);

  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

/** @hidden */
export function resolveBudgetMS (name: string, optionsValue: number | undefined, defaultMs: number): number {
  return typeof optionsValue === 'number' ? optionsValue : positiveIntegerFromEnv(name, defaultMs);
}

/**
 * Compose an inner abort signal with a per-call timeout. Used to give an
 * upstream HTTP fetch its own short budget independent of the overall task's
 * budget: a single stuck poll never silently eats the whole generation.
 */
export function commandTimeoutSignal (inner: AbortSignal, timeoutMs: number | undefined): AbortSignal {
  if (inner.aborted) {
    return inner;
  }
  if (timeoutMs === undefined || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return inner;
  }

  return AbortSignal.any([inner, AbortSignal.timeout(Math.floor(timeoutMs))]);
}

/** Adaptive defaults for the custom-gateway video poll loop. */
export const DEFAULT_VIDEO_POLL_INTERVAL_INITIAL_MS = 3_000;
export const DEFAULT_VIDEO_POLL_INTERVAL_MAX_MS = 30_000;
export const DEFAULT_VIDEO_POLL_INTERVAL_BACKOFF = 1.6;

/** @hidden */
export const DEFAULT_REPOLL_POLL_INTERVAL_INITIAL_MS = 5_000;
/** @hidden */
export const DEFAULT_REPOLL_POLL_INTERVAL_MAX_MS = 30_000;
/** @hidden */
export const DEFAULT_REPOLL_POLL_INTERVAL_BACKOFF = 2;

/** Either a fixed poll cadence (used when an explicit `pollIntervalMs` or env knob
 * pins one), or an adaptive schedule that starts short and resets after every
 * upstream status transition. */
export type VideoPollSchedule =
  | { mode: 'fixed'; intervalMs: number }
  | { mode: 'adaptive'; initialMs: number; maxMs: number; factor: number }

/** @hidden */
export function resolvePollSchedule (
  options: { fixedMs?: number; initialMs?: number; maxMs?: number; factor?: number },
  envPrefix: string,
  defaults: { initialMs: number; maxMs: number; factor: number },
): VideoPollSchedule {
  if (typeof options.fixedMs === 'number') {
    return { mode: 'fixed', intervalMs: options.fixedMs };
  }
  const envFixed = Number(process.env[`${envPrefix}_MS`]);

  if (Number.isFinite(envFixed) && envFixed >= 0) {
    return { mode: 'fixed', intervalMs: Math.floor(envFixed) };
  }
  const initialMs = resolveBudgetMS(`${envPrefix}_INITIAL_MS`, options.initialMs, defaults.initialMs);
  const maxMs = resolveBudgetMS(`${envPrefix}_MAX_MS`, options.maxMs, defaults.maxMs);
  const envFactor = Number(process.env[`${envPrefix}_BACKOFF`]);
  const factor = Number.isFinite(envFactor) && envFactor > 1 ? envFactor : (options.factor ?? defaults.factor);

  return { mode: 'adaptive', initialMs, maxMs: Math.max(maxMs, initialMs), factor };
}
