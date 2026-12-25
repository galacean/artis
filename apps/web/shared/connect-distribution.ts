/** Only published npm channels are valid in a command copied to a shell. */
export function connectTag(value?: string) {
  if (value === undefined || value === '') { return undefined; }
  if (value === 'latest' || value === 'beta' || value === 'alpha') { return value; }
  throw new Error('ARTIS_CONNECT_TAG must be latest, beta, alpha or empty.');
}
