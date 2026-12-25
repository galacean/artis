/** @internal */
export function assertExist<T> (value: T | undefined | null): asserts value is T {
  if (value == null) {
    throw new Error('Expected value to exist');
  }
}
/** @internal */
export function asserts (condition: unknown, message = 'asserts failed'): asserts condition {
  const isTruthy = Boolean(condition);

  if (!isTruthy) {
    throw new Error(message);
  }
}
/** @internal */
export function logger (level: 'error' | 'info' | 'debug' | 'warn' | 'log', prefixes: string[], ...args: unknown[]) {
  // no-console whitelist does not include log, 'log' semantics are placed in info output.
  const method: 'error' | 'info' | 'debug' | 'warn' = level === 'log' ? 'info' : level;
  const allowed: Record<'error' | 'info' | 'debug' | 'warn', (...data: unknown[]) => void> = {
    error: console.error,
    info: console.info,
    debug: console.debug,
    warn: console.warn,
  };

  allowed[method](`[${prefixes.join(' ')}]`, ...args);
}
const scripts = new Map<string, Promise<HTMLScriptElement>>();

/** @internal */
export function loadScriptAsync (src: string, attrs: Record<string, string> = {}) {
  const existing = scripts.get(src);

 if (existing) {
    return existing;
  }
  const task = new Promise<HTMLScriptElement>((resolve, reject) => {
    const script = document.createElement('script');

 script.src = src; script.async = true;
    Object.entries(attrs).forEach(([key, value]) => {
      script.setAttribute(key, value);
    });
    script.onload = () => {
      resolve(script);
    }; script.onerror = () => {
      reject(new Error(`Failed to load ${src}`));
    }; document.head.appendChild(script);
  });

 scripts.set(src, task);

 return task;
}
/** @internal */
export function downloadBlob (buffer: BlobPart | BlobPart[], filename: string, mimeType = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob(Array.isArray(buffer) ? buffer : [buffer], { type: mimeType })); const link = document.createElement('a');

  link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}
