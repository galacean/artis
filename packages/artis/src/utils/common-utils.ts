/**
 * Create a plain-data deep copy through JSON serialization.
 *
 * @param target Data to be copied.
 * @returns Deep copy isolated from the input; undefined is returned unchanged
 */
export function deepClone<T> (target: T): T {
  if (target === undefined) {
    return undefined as unknown as T;
  }

  return JSON.parse(JSON.stringify(target)) as T;
}

/**
 * Determine if a value is an object (including arrays), excluding null and primitive types.
 *
 * @param value The pending value
 * @returns Returns true when the value is a non-null object.
 */
export function isObj (value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/**
 * Equality comparison that supports objects, arrays, Date, and RegExp.
 *
 * @param a The first value to be compared
 * @param b The second value to be compared
 * @returns Return true when the two values have equal supported data structure depth.
 */
export function isEqual (a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null) {
    return false;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => isEqual(v, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);

    return ka.length === kb.length && ka.every(k => isEqual(
      (a as Record<string, unknown>)[k],
      (b as Record<string, unknown>)[k],
    ));
  }

  return false;
}

/** Compare the contents of an object with an array recursively, supporting Date and RegExp. */
export const deepEquals = isEqual;

/**
 * Generate a unique name from an existing set of names, appending "(n)" to the end of the name if a conflict occurs.
 *
 * @param base The preferred name
 * @param existing List of names already in use.
 * @returns Unused name
 */
export function getUniqueName (base: string, existing: string[]): string {
  if (!existing.includes(base)) {
    return base;
  }
  let n = 1;

  while (existing.includes(`${base} (${n})`)) {
    n++;
  }

  return `${base} (${n})`;
}

type NormalizeColor = [number, number, number, number]

/**
 * Normalize the color [0, 1] to RGBA [0, 255], [0, 1].
 *
 * @param color Normalize RGBA color
 * @returns Convert RGB to 0-255 range, keeping alpha value unchanged.
 */
export function getColorByNormalizeColor (color: NormalizeColor): NormalizeColor {
  const [r, g, b, a] = color;

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), a];
}

/**
 * Convert RGBA [0-255, 0-1] to normalized color [0-1].
 *
 * @param color RGB values range from 0 to 255, and the Alpha value ranges from 0 to 1.
 * @returns Normalize RGB to the range 0 to 1.
 */
export function getNormalizeColorByColor (color: NormalizeColor): NormalizeColor {
  const [r, g, b, a] = color;

  return [r / 255, g / 255, b / 255, a];
}

/** The supported log levels for the console. */
type Level = 'error' | 'info' | 'debug' | 'warn' | 'log';
/**
 * Output console logs with a unified prefix at the specified level.
 *
 * @param level Set the log level for console logging.
 * @param prefixs Concatenate log prefixes in order.
 * @param args Pass log content to the corresponding console method.
 * @example logger('log', ['@galacean/artis', 'SDK'], 'Missing required parameter xx')
 * @returns No return value; forward the message to the corresponding console method.
 */
export function logger (level: Level, prefixs: string[], ...args: unknown[]) {
  const label = prefixs.reduce((acc, curr) => acc ? `${acc} ${curr}` : curr, '');
  const flag = `%c[${label}]`;
  const style = 'color: #108ee9;';

  switch (level) {
    case 'error':
      console.error(flag, style, ...args);

      break;
    case 'debug':
      console.debug(flag, style, ...args);

      break;
    case 'warn':
      console.warn(flag, style, ...args);

      break;
    default:
      console.info(flag, style, ...args);
  }
}

/** Save the script task when loading scripts in a normalized URL format. */
const scriptLoadTasks = new Map<string, Promise<HTMLScriptElement>>();

/**
 * Load external scripts and reuse nodes with the same `src` attribute on the page.
 * @param src The script URL.
 * @param attrs Write attributes to the script element.
 * @returns The script is parsed into an HTMLScriptElement's Promise after the script is loaded.
 */
export function loadScriptAsync (src: string, attrs: Record<string, string> = {}): Promise<HTMLScriptElement> {
  const resolvedSrc = new URL(src, document.baseURI).href;
  const pending = scriptLoadTasks.get(resolvedSrc);

  if (pending) {
    return pending;
  }

  let scriptEl = [...document.scripts].find(script => script.src === resolvedSrc);

  if (scriptEl?.dataset.loaded === 'true') {
    return Promise.resolve(scriptEl);
  }
  if (scriptEl?.dataset.loadFailed === 'true') {
    scriptEl.remove();
    scriptEl = undefined;
  }

  const target = scriptEl ?? document.createElement('script');
  const isNew = scriptEl === undefined;

  if (isNew) {
    target.src = resolvedSrc;
    target.async = true;
    Object.entries(attrs).forEach(([key, value]) => {
      target.setAttribute(key, value);
    });
  }

  const task = new Promise<HTMLScriptElement>((resolve, reject) => {
    /** Remove the DOM listener for this task. */
    const cleanup = (): void => {
      target.removeEventListener('load', handleLoad);
      target.removeEventListener('error', handleError);
    };
    /** The script has successfully loaded. */
    const handleLoad = (): void => {
      cleanup();
      target.dataset.loaded = 'true';
      delete target.dataset.loadFailed;
      resolve(target);
    };
    /** Clear the failed node so that subsequent requests with the same URL start a new request. */
    const handleError = (): void => {
      cleanup();
      target.dataset.loadFailed = 'true';
      target.remove();
      reject(new Error(`Failed to load script: ${src}`));
    };

    target.addEventListener('load', handleLoad, { once: true });
    target.addEventListener('error', handleError, { once: true });
    if (isNew) {
      document.head.appendChild(target);
    }
  });

  scriptLoadTasks.set(resolvedSrc, task);
  void task.then(
    () => {
      if (scriptLoadTasks.get(resolvedSrc) === task) {
        scriptLoadTasks.delete(resolvedSrc);
      }
    },
    () => {
      if (scriptLoadTasks.get(resolvedSrc) === task) {
        scriptLoadTasks.delete(resolvedSrc);
      }
    },
  );

  return task;
}

/**
 * Convert the binary content to a temporary URL object and trigger the browser to download it.
 *
 * @param buffer A single or multiple Blob data fragments.
 * @param filename Download the file name.
 * @param mimeType Get the MIME type of a Blob.
 * @returns No return value; triggers browser download and releases temporary URL.
 */
export function downloadBlob (buffer: BlobPart | BlobPart[], filename: string, mimeType = 'application/octet-stream') {
  const blob = new Blob(Array.isArray(buffer) ? buffer : [buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');

  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
