/** Check if the input is an object with type equal to `ge`. Return an error list. Do not check the internal structure of the scenario. */
export function validateGeScene (value: unknown): string[] {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && (value as { type?: unknown }).type === 'ge'
    ? []
    : ['场景 type 必须为 ge。'];
}
