/** Parse JSON and assert the target type only; external protocol input still requires separate structural validation. */
export function parseJSON<T = unknown>(text: string): T {
  return JSON.parse(text) as T;
}
