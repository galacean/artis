function normalizeJSON (value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJSON);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;

    return Object.fromEntries(Object.keys(record).sort().flatMap(key => {
      const normalized = normalizeJSON(record[key]);

      return normalized === undefined ? [] : [[key, normalized]];
    }));
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null;
  }

  return value;
}

/** Sort by object key names, normalize non-integer values, serialize to a deterministic JSON string for content hashing and cross-platform comparison. */
export function canonicalSerialize (value: unknown): string {
  const serialized = JSON.stringify(normalizeJSON(value));

  if (serialized === undefined) {
    throw new TypeError('Value is not JSON serializable.');
  }

  return serialized;
}
