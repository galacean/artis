/** Resources may be loaded with HTTP headers and resource context when loading fails. */
export type ResourceErrorDetails = {
  /** HTTP status codes, such as 403 or 404. */
  status?: number;
  /** HTTP status text, such as "Forbidden" or "Not Found". */
  statusText?: string;
  /** The resource address recorded by the business side; may be undefined in the local file import or embedded in a Frame scenario. */
  resourceUrl?: string;
  /** The actual URL that initiates the request (which may differ from resourceUrl when previewing is enabled). */
  requestUrl?: string;
}
