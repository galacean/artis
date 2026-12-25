/** The error type used when reading documentation fails. The message displayed to the user is host-locale-specific. */
export class DocumentDependencyError extends Error {
  constructor() { super('The preview tried to load a resource outside its package. Include all dependencies in the package.'); }
}
