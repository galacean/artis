export function assertExist<T> (item: T | undefined | null, msg = 'item doesn\'t exist'): asserts item is T {
  if (item === undefined || item === null) {
    throw new Error(msg);
  }
}

export function asserts (condition: unknown, msg = 'asserts failed'): asserts condition {
  if (!condition) {
    throw new Error(msg);
  }
}

/** 获取字符串的字节长度 */
export function getByteLength (text: string): number {
  if (!text) {
    return 0;
  }

  // 优先使用 TextEncoder（现代标准）
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }

  // 回退到手动计算（极少见）
  let length = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);

    if (code <= 0x7f) {
      length += 1;
    } else if (code <= 0x7ff) {
      length += 2;
    } else if (code >= 0xd800 && code <= 0xdfff) {
      // 代理对（如 emoji）
      length += 4;
      i++; // 跳过下一个字符
    } else {
      length += 3;
    }
  }

  return length;
}

/** 裁剪字符串，根据字节长度 */
export function cutStringByBytes (str: string, maxBytes: number, ellipsis = '...'): string {
  if (typeof str !== 'string') {
    return str;
  }

  if (getByteLength(str) <= maxBytes) {
    return str;
  }

  let result = '';
  let currentBytes = 0;

  for (const char of str) {
    const charBytes = getByteLength(char);

    if (currentBytes + charBytes > maxBytes) {
      break;
    }

    result += char;
    currentBytes += charBytes;
  }

  return result + ellipsis;
}

/** 在集合中移除以指定键值的重复元素 */
export function deduplicateCollection<T extends Record<string, unknown>> (collection: T[], key: keyof T): T[] {
  const newCollection = new Map<unknown, T>();

  return collection.filter(item => {
    const keyValue = item[key];

    if (newCollection.has(keyValue)) {
      return false;
    } else {
      newCollection.set(keyValue, item);

      return true;
    }
  });
}

/** 处理数字精度 */
export function round (num: number, precision = 0): number {
  const multiplier = Math.pow(10, precision);

  return Math.round(num * multiplier) / multiplier;
}

/** 防抖 */
export function debounce<T extends (...args: never[]) => unknown>(
  fn: T,
  delay: number,
  immediate = false,
): (...args: Parameters<T>) => void {
  let timer: number | null = null;
  let isInvoked = false;

  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    const callNow = immediate && !isInvoked;

    if (timer) {
      window.clearTimeout(timer);
    }
    if (callNow) {
      fn.apply(this, args);
      isInvoked = true;
    }
    timer = window.setTimeout(() => {
      timer = null;
      isInvoked = false;
      if (!immediate) {
        fn.apply(this, args);
      }
    }, delay);
  };
}
