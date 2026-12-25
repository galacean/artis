/** Recognize temporary preview reference formats; only the owning task may resolve the reference. */
export const PREVIEW_REFERENCE_PATTERN = /^artis-preview:[a-f0-9]{64}$/;
/** Match the full project resource reference, capture content hash, and optionally extend with an optional extension name. */
export const RESOURCE_REFERENCE_PATTERN = /^artis-resource:([a-f0-9]{64})(?:\.([a-z0-9]+))?$/;
/** Search for matching patterns in the text that refer to project resources. */
export const RESOURCE_REFERENCE_TOKEN_PATTERN = /artis-resource:[a-f0-9]{64}(?:\.[a-z0-9]+)?/g;

/** Extract project resources' content hash and extension. Return undefined if the format is invalid. */
export function parseResourceReference(value: unknown): { hash: string; extension?: string } | undefined {
  if (typeof value !== 'string') { return undefined; }
  const match = RESOURCE_REFERENCE_PATTERN.exec(value);

  return match ? { hash: match[1], ...(match[2] ? { extension: match[2] } : {}) } : undefined;
}

/** Determine if the input is a fully qualified project resource reference. */
export function isResourceReference(value: unknown): value is string {
  return parseResourceReference(value) !== undefined;
}

/** Construct project resource references using content hashes and optionally an extension name. */
export function createResourceReference(hash: string, extension?: string): string {
  const reference = `artis-resource:${hash}${extension ? `.${extension}` : ''}`;

  if (!isResourceReference(reference)) { throw new TypeError('Invalid project resource identity.'); }

  return reference;
}
