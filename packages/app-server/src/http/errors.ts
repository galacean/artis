/** Host uses HTTP status codes and error messages to report request failures. */
export class HTTPError extends Error {
  constructor (readonly statusCode: number, readonly code: string, message: string) {
    super(message);
    this.name = 'HTTPError';
  }
}
