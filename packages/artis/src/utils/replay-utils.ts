/**
 * @internal
 * Deep-copy complete business parameters without removing URLs, resource fields, or nested properties.
 * Preserve non-JSON-replayable values as `null` at their original field positions (undefined stays undefined) and mark them non-replayable so positions are not silently lost.
 * @param args Command's business input parameter or serializeReplay result
 * @returns Duplicate replay parameters and replay flags.
 */
export function serializeReplayArgs (args: unknown): { args: Record<string, unknown>; replayable: boolean } {
  let replayable = true;
  const ancestors = new WeakSet<object>();
  const isRecord = (value: unknown): value is Record<string, unknown> => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const prototype: unknown = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
  };
  const copy = (value: unknown): unknown => {
    if (value === undefined) {
      // Preserve the original business parameters; `undefined` cannot be transmitted across sessions via JSON, so it is marked as non-replayable.
      replayable = false;

      return undefined;
    }
    if (value === null || typeof value === 'string' || typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value !== 'object' || value === null || ancestors.has(value) || (!Array.isArray(value) && !isRecord(value))) {
      replayable = false;

      return null;
    }
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        return Array.from(value, item => copy(item));
      }
      const record = value;
      const entries = Object.keys(record).map(key => {
        try {
          const item = record[key];

          return [key, copy(item)] as const;
        } catch {
          replayable = false;

          return [key, null] as const;
        }
      });

      return Object.fromEntries(entries);
    } finally {
      ancestors.delete(value);
    }
  };

  try {
    if (isRecord(args)) {
      const serialized = copy(args) as Record<string, unknown>;

      return { args: serialized, replayable };
    }
  } catch {
    // Proxy objects cannot be used as persistent parameters at runtime.
  }

  return { args: {}, replayable: false };
}
