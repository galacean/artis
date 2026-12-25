import type { CommandTraceEntry } from '../../core/quality/stats-report/types';

/** Resources, base64, and non-serializable runtime values are omitted from the message. */
const SENSITIVE_KEYS = new Set([
  'image',
  'video',
  'effects',
  'fonturl',
  'resourceurl',
  'imageurl',
  'videourl',
  'sourceurl',
  'url',
  'uri',
  'src',
  'base64',
  'binary',
  'blob',
]);

const RESOURCE_URL_PATTERN = /^(?:data|blob|https?|file):/i;
const OMIT = Symbol('stats-report-omit');

/**
 * Mask a Command parameter or element Schema object.
 * @param record A plain object to be de-identified
 * @returns An ordinary object that can be placed in the field message.
 */
export function sanitizeSnapshotRecord (record: Record<string, unknown>): Record<string, unknown> {
  const sanitized = sanitizeValue(record, undefined, new WeakSet<object>());

  return isRecord(sanitized) ? sanitized : {};
}

/**
 * Generate a command report to the host.
 *
 * CommandTraceBuffer retains original plain data for local diagnostics; StatsReport may be reported externally,
 * Remove resource URLs and runtime values before leaving diagnostics. Sanitized data no longer claims exact replayability.
 * @param entry The original command entry is held by the trace layer.
 * @returns A copy of the anonymized diagnostic entries that allow safe departure.
 */
export function sanitizeCommandTraceEntry (entry: CommandTraceEntry): CommandTraceEntry {
  return {
    ...entry,
    args: sanitizeSnapshotRecord(entry.args),
    ...(entry.params !== undefined ? { params: sanitizeSnapshotRecord(entry.params) } : {}),
    replayable: false,
  };
}

function sanitizeValue (value: unknown, key: string | undefined, seen: WeakSet<object>): unknown {
  if (key !== undefined && isSensitiveKey(key)) {
    return OMIT;
  }
  if (typeof value === 'string') {
    return RESOURCE_URL_PATTERN.test(value.trim()) ? OMIT : value;
  }
  if (value === null || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value !== 'object') {
    return OMIT;
  }
  if (seen.has(value)) {
    return OMIT;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    const array: unknown[] = [];

    for (const item of value) {
      const sanitized = sanitizeValue(item, undefined, seen);

      if (sanitized !== OMIT) {
        array.push(sanitized);
      }
    }

    return array;
  }
  if (!isPlainObject(value)) {
    return OMIT;
  }
  const record: Record<string, unknown> = {};

  for (const [childKey, childValue] of Object.entries(value)) {
    const sanitized = sanitizeValue(childValue, childKey, seen);

    if (sanitized !== OMIT) {
      // Use defineProperty to preserve `__proto__` as an ordinary data key so captured inputs cannot change the output object's prototype.
      Object.defineProperty(record, childKey, {
        value: sanitized,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }

  return record;
}

function isSensitiveKey (key: string): boolean {
  const normalized = key.replace(/[-_]/g, '').toLowerCase();

  return SENSITIVE_KEYS.has(normalized)
    || normalized.endsWith('url')
    || normalized.endsWith('uri')
    || normalized.includes('base64')
    || normalized.includes('binary');
}

function isPlainObject (value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value) as object | null;

  return prototype === Object.prototype || prototype === null;
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
