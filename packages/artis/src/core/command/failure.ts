import { CommandFailureCode, CommandResourceStage } from './types';
import type { CommandFailureInfo, CommandFailureContext, CommandFailureRecorder } from './types';
import type { ItemService } from '../service/item/item-service';
import type { AnyArtisErrorInfo } from '../quality/error-monitor/types';
import { getResourceErrorDetails, normalizeResourceError } from '../asset/resource-error';

// History commands retain failure long-term; deduplication strongly retains only the marker to avoid also retaining full scene snapshots.
const reportedFailures = new WeakMap<CommandFailureInfo, WeakRef<AnyArtisErrorInfo> | true>();
const originalFailureReasons = new WeakMap<CommandFailureInfo, unknown>();
const completionFailures = new WeakMap<Promise<void>, Pick<CommandFailureRecorder, 'failures'>>();

// Ensure that `Promise.all` returns a rejected promise if the first one fails, and synchronize the completion of the remaining child tasks.
const commandSettlements = new WeakMap<Promise<void>, Promise<void>>();

/** @internal Record a complete set of parallel writes and return the original completion. */
export function trackCommandWrites (completion: Promise<void>, writes: readonly Promise<void>[]): Promise<void> {
  if (writes.length > 1 || writes.some(write => commandSettlements.has(write))) {
    const tasks = [completion, ...writes.map(write => commandSettlements.get(write) ?? write)];

    commandSettlements.set(completion, Promise.allSettled(tasks).then(() => undefined));
  }

  return completion;
}

/** @internal Tasks should wait for all writes to be registered, even if they are prematurely rejected. */
export function getCommandSettlement (completion: Promise<void>): Promise<void> {
  return commandSettlements.get(completion) ?? completion;
}

/** Save reporting markers; when WeakRef is supported, observers may reuse snapshots not yet collected. @param failure Failure details @param reported Published snapshot or marker */
function markFailureReported (failure: CommandFailureInfo, reported: AnyArtisErrorInfo | true): void {
  reportedFailures.set(failure, reported === true || typeof WeakRef !== 'function' ? true : new WeakRef(reported));
}

/** Match the original rejection value or normalized Error from the same operation. @param failure Failure details @param error Rejection value */
function matchesFailure (failure: CommandFailureInfo, error: unknown): boolean {
  return failure.error === error || (originalFailureReasons.has(failure) && Object.is(originalFailureReasons.get(failure), error));
}

/**
 * Normalize any exception to provide a readable failure detail that can be consumed by the Command caller.
 *
 * The resource layer already attaches code/itemId/resourceUrl to the Error object; field precedence applies.
 * Fill in missing fields based on the command context, while preserving the original Error identity.
 * @param error Original exception
 * @param context Command side context for additional resources.
 * @internal
 */
export function createCommandFailure (error: unknown, context: CommandFailureContext = {}): CommandFailureInfo {
  const normalized = normalizeResourceError(error);
  const source = (error != null && typeof error === 'object' ? error : normalized) as {
    code?: unknown;
    itemId?: unknown;
    assetType?: unknown;
  };
  const errorDetails = getResourceErrorDetails(normalized);
  const code = typeof source.code === 'string'
    ? source.code
    : context.code ?? (context.stage === CommandResourceStage.LOAD
      ? CommandFailureCode.RESOURCE_LOAD_FAILED
      : context.stage === CommandResourceStage.REPLACE
        ? CommandFailureCode.RESOURCE_REPLACE_FAILED
        : context.stage === CommandResourceStage.IMPORT ? CommandFailureCode.ASSET_IMPORT_FAILED : undefined);
  const itemId = (typeof source.itemId === 'string' ? source.itemId : undefined) ?? context.itemId;
  const resourceUrl = errorDetails.resourceUrl ?? context.resourceUrl;
  const requestUrl = errorDetails.requestUrl ?? context.requestUrl;
  const status = errorDetails.status ?? getResourceErrorDetails(context).status;
  const statusText = errorDetails.statusText ?? context.statusText;
  const assetType = (typeof source.assetType === 'string' ? source.assetType : undefined) ?? context.assetType;

  return {
    error: normalized,
    ...(code === undefined ? {} : { code }),
    ...(context.stage === undefined ? {} : { stage: context.stage }),
    ...(itemId === undefined ? {} : { itemId }),
    ...(resourceUrl === undefined ? {} : { resourceUrl }),
    ...(requestUrl === undefined ? {} : { requestUrl }),
    ...(status === undefined ? {} : { status }),
    ...(statusText === undefined ? {} : { statusText }),
    ...(assetType === undefined ? {} : { assetType }),
  };
}

/**
 * Report a sentinel indicating "No forwarding occurred, do not mark as reported."
 * trackCommandCompletion: After this point, reportedFailures are no longer tracked, and the CommandService will observe the channel to report them.
 */
export const SKIP_FAILURE_REPORT: unique symbol = Symbol('artis.skip-failure-report');

/** Create an independent stage recorder. @param failures The failure container for the current stage. @internal */
export function createFailureRecorder (failures: CommandFailureInfo[] = []): CommandFailureRecorder {
  return {
    failures,
    record (error, context, reported, normalizedError) {
      const detail = createCommandFailure(normalizedError ?? error, context);
      const existing = failures.find(failure =>
        (matchesFailure(failure, error) || failure.error === detail.error) &&
        (failure.itemId === detail.itemId || detail.itemId === undefined || failure.itemId === undefined));
      const failure = existing ?? detail;

      if (existing === undefined) {
        failures.push(failure);
        if (error !== detail.error) {
          originalFailureReasons.set(failure, error);
        }
      } else if (existing.itemId === undefined && detail.itemId !== undefined) {
        // Complete attribution in place, preserving the original Error, rejection-value aliases, and reporting markers.
        Object.assign(existing, detail, { error: existing.error });
      }
      if (reported !== undefined) {
        markFailureReported(failure, reported);
      }

      return failure;
    },
  };
}

/**
 * Bind the failure handler on the service startup, capturing it before the resource service's async boundary.
 * @param service Element service
 * @param recorder This stage recorder
 * @param action Start the synchronous resource task operation.
 * @param context Command context
 * @internal
 */
export function captureItemFailures<T> (service: ItemService, recorder: CommandFailureRecorder, action: () => T, context: CommandFailureContext = {}): T {
  if (typeof service.withFailureSink !== 'function') {
    return action();
  }

  return service.withFailureSink(failure => {
    // Resources are first validated at the field level before merging, to avoid undefined values in the sink member overriding the fallback value in the context command;
    // Default failures to replace when the caller omits stage; load/creation callers must explicitly pass CommandResourceStage.LOAD.
    const resourceDetails = getResourceErrorDetails(failure.resource);

    recorder.record(Object.hasOwn(failure, 'reason') ? failure.reason : failure.error, {
      ...context,
      itemId: failure.itemId,
      ...resourceDetails,
      stage: failure.resource === undefined ? undefined : context.stage ?? CommandResourceStage.REPLACE,
    }, failure.reported, failure.error);
  }, action);
}

/** Keep the rejection, and have CommandService read the diagnostic from the `completion`. @param promise The task @param recorder The stage recorder @param context The fallback context @internal */
export function trackCommandCompletion (
  promise: Promise<void>,
  recorder: CommandFailureRecorder,
  context: CommandFailureContext = {},
  report?: (error: unknown) => AnyArtisErrorInfo | typeof SKIP_FAILURE_REPORT | void,
): Promise<void> {
  completionFailures.set(promise, recorder);
  void promise.catch((error: unknown) => {
    const failure = recorder.record(error, context);

    if (report && !reportedFailures.has(failure)) {
      try {
        const outcome = report(error);

        if (outcome !== SKIP_FAILURE_REPORT) {
          markFailureReported(failure, outcome ?? true);
        }
      } catch {
        // Diagnostic reporting failures must not replace the original rejection.
      }
    }
  });

  return promise;
}

/** Aggregate tasks while retaining diagnostics from the first rejected task's phase; support nested composite commands. @param completions Child tasks for this phase */
export function combineCommandCompletions (completions: readonly Promise<void>[]): Promise<void> {
  let rejected = false;
  let failedSource: Pick<CommandFailureRecorder, 'failures'> | undefined;
  const completion = Promise.all(completions.map(child => {
    const source = completionFailures.get(child);

    return child.catch((error: unknown) => {
      if (!rejected) {
        rejected = true;
        failedSource = source;
      }
      throw error;
    });
  })).then(() => undefined);

  completionFailures.set(completion, {
    get failures () { return failedSource?.failures ?? []; },
  });

  return trackCommandWrites(completion, completions);
}

/** Query for previously reported errors from the same operation, excluding cross-request or cross-retry duplicates. @param completion The current phase @param error The reason for rejection */
export function getReportedCommandFailure (completion: Promise<void>, error: unknown): AnyArtisErrorInfo | true | undefined {
  const recorder = completionFailures.get(completion);

  return recorder && getReportedFailure(recorder, error);
}

/** Read snapshots of the errors that were emitted. @param recorder The result of this stage @param error The original error @internal */
export function getReportedFailure (recorder: Pick<CommandFailureRecorder, 'failures'>, error: unknown): AnyArtisErrorInfo | true | undefined {
  const failure = recorder.failures.find(detail => matchesFailure(detail, error));
  const reported = failure === undefined ? undefined : reportedFailures.get(failure);

  return reported === undefined || reported === true ? reported : reported.deref() ?? true;
}

/** The command to collect the failure set of the current stage; merge to read only the latest candidate result. @internal */
export class CommandFailureSlot {
  private current = createFailureRecorder();
  private linked?: CommandFailureSlot;

  /** Start a new phase; old closures hold recorders that write to the old collection. */
  reset (): CommandFailureRecorder {
    this.current = createFailureRecorder();
    this.linked = undefined;

    return this.current;
  }

  /** Start a new phase to capture service failures and track the original completion. @param service The service element @param action The synchronous start task @param context The current phase context */
  run (service: ItemService, action: () => Promise<void>, context: CommandFailureContext = {}): Promise<void> {
    const recorder = this.reset();

    return trackCommandCompletion(captureItemFailures(service, recorder, action, context), recorder, context);
  }

  /** Retire the old phase; subsequent reads delegate only to the candidate, even when it succeeds without failures. @param other Candidate slot */
  link (other: CommandFailureSlot): void {
    this.linked = other;
  }

  /** The first failure in the current phase. */
  get failure (): CommandFailureInfo | undefined {
    return this.linked ? this.linked.failure : this.current.failures[0];
  }

  /** All failures collected so far. */
  get failures (): readonly CommandFailureInfo[] {
    return this.linked ? this.linked.failures : [...this.current.failures];
  }
}
