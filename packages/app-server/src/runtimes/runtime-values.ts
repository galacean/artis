export function getRecord (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function getString (value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function getNonEmptyString (value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function getNumber (value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function getArray (value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}
