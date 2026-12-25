/** Start ordinary pages early, while pairing pages wait until the connection is installed. */
export function createPageLoader<T>(load: () => Promise<T>, preload: boolean): () => Promise<T> {
  let pending: Promise<T> | undefined;
  const run = (): Promise<T> => {
    pending ??= load();

    return pending;
  };

  if (preload) { void run().catch(() => undefined); }

  return run;
}
