/** Resolve navigation and public files inside the deployed App, including project Pages. */
export function appPath(path = '', base = import.meta.env.BASE_URL): string {
  const relativeDirectory = globalThis.location?.href ? new URL('.', globalThis.location.href).pathname : '/';
  const directory = base === './' || base === '' ? relativeDirectory : base;

  return directory.replace(/\/?$/, '/') + path.replace(/^\//, '');
}
