/**
 * Create an AbortError that behaves consistently across both DOM and non-DOM runtime environments.
 * @param message cancel reason text
 */
export function createAbortError (message: string): Error {
  if (typeof DOMException === 'function') {
    return new DOMException(message, 'AbortError');
  }
  const error = new Error(message);

  error.name = 'AbortError';

  return error;
}
