const SECRET_KEY = /authorization|api[-_]?key|access[-_]?token|refresh[-_]?token|password|secret|signature/i;

export function redactSecrets (value: unknown, seen = new WeakSet<object>()): unknown {
  if (Array.isArray(value)) {
    return value.map(item => redactSecrets(item, seen));
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [
    key,
    SECRET_KEY.test(key) ? '[REDACTED]' : redactSecrets(item, seen),
  ]));
}
