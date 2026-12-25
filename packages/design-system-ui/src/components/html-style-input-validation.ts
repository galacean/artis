const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;

export function lengthInputValue (value: string, unit: string): string {
  const trimmed = value.trim();

  return trimmed && NUMBER.test(trimmed) ? `${trimmed}${unit}` : trimmed;
}

export function validateNumericInput (value: string, min?: number, max?: number): string | undefined {
  if (!value.trim()) {
    return undefined;
  }
  if (!NUMBER.test(value.trim()) || !Number.isFinite(Number(value))) {
    return '请输入有效数字';
  }
  if (min !== undefined && Number(value) < min) {
    return `不能小于 ${min}`;
  }
  if (max !== undefined && Number(value) > max) {
    return `不能大于 ${max}`;
  }

  return undefined;
}

export function validateCssInput (property: string, value: string): string | undefined {
  if (!value.trim()) {
    return undefined;
  }
  const supported = typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports(property, value)
    : typeof document !== 'undefined'
      ? (() => {
        const style = document.createElement('span').style;

        style.setProperty(property, value);

        return Boolean(style.getPropertyValue(property));
      })()
      : true;

  return supported ? undefined : property.includes('color') ? '请输入有效颜色，如 #3366FF 或 rgb(51 102 255)' : '请输入此属性支持的 CSS 值';
}

export function readColorChannels (value: string): { hex: string; alpha: number } | undefined {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value.trim());

  if (hex) {
    const full = hex[1].length < 5 ? hex[1].split('').map(channel => channel.repeat(2)).join('') : hex[1];

    return { hex: `#${full.slice(0, 6).toUpperCase()}`, alpha: full.length === 8 ? Number.parseInt(full.slice(6), 16) / 255 : 1 };
  }
  if (value.trim() === 'transparent') {
    return { hex: '#000000', alpha: 0 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*(?:,\s*|\s+)([\d.]+)\s*(?:,\s*|\s+)([\d.]+)(?:\s*(?:,|\/)\s*([\d.]+%?))?\s*\)$/i.exec(value.trim());

  if (rgb) {
    return {
      hex: `#${rgb.slice(1, 4).map(channel => Math.max(0, Math.min(255, Math.round(Number(channel)))).toString(16).padStart(2, '0')).join('').toUpperCase()}`,
      alpha: rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4]),
    };
  }
  if (!value.trim() || /var\(|currentcolor/i.test(value) || typeof document === 'undefined' || validateCssInput('color', value)) {
    return undefined;
  }
  const canvas = document.createElement('canvas');

  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');

  if (!context) {
    return undefined;
  }
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;

  return { hex: `#${[r, g, b].map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`, alpha: a / 255 };
}

export function colorWithAlpha (hex: string, alpha: number): string {
  if (alpha === 1) {
    return hex;
  }
  const channels = [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16));

  return `rgba(${channels.join(', ')}, ${Number(alpha.toFixed(4))})`;
}
