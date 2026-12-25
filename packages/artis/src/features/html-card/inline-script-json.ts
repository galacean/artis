/**
 * Serializes inline script data, escaping characters that can close tags or disrupt JavaScript syntax.
 * @param value Embed a script text that can be serialized by JSON.stringify.
 * @returns Safe to concatenate inline JavaScript expressions into JSON text.
 */
export function serializeInlineScriptJson (value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
