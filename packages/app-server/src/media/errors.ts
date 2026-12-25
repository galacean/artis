/**
 * Thrown by media providers when their own per-stage or per-task budget runs
 * out. `MediaService.execute()` inspects this on the catch path and surfaces
 * it with the canonical `MEDIA_TIMEOUT` error code, distinct from generic
 * generation failures and from user-initiated cancellation.
 */
export class MediaTimeoutError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'MediaTimeoutError';
  }
}

/**
 * Thrown by 'MediaProvider.repoll' when the upstream job is still running
 * (not yet SUCCEEDED or FAILED). 'MediaService.repoll' catches this and
 * flips the local task back to 'interrupted' with error code
 * 'MEDIA_UPSTREAM_PENDING', so the caller knows it can retry repoll later.
 */
export class MediaRepollPendingError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'MediaRepollPendingError';
  }
}
