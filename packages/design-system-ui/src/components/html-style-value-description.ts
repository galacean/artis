export const isStyleExpression = (value: string) => /(?:var|calc|clamp|min|max)\(/i.test(value);
export const isContextualColor = (value: string) => /var\(|currentcolor/i.test(value);

/** Only explain relationships that can be established from the authored value. */
export function describeStyleValue (value: string, property = ''): string {
  const text = value.trim();

  if (text === 'auto') {
    return '由页面布局决定';
  }
  if (text === 'none') {
    return property.startsWith('max-') ? '不设置尺寸上限' : property === 'box-shadow' ? '不显示阴影' : '无';
  }
  if (text === 'normal') {
    return property === 'line-height' ? '使用字体的默认行高' : property === 'gap' ? '使用布局的默认间距' : '使用页面的默认设置';
  }
  if (text === 'fit-content') {
    return '尽量贴合内容，并受可用空间限制';
  }
  if (text === 'min-content') {
    return '使用内容可压缩到的最小尺寸';
  }
  if (text === 'max-content') {
    return '尽量展开内容，不主动折行';
  }
  if (/^currentcolor$/i.test(text)) {
    return '跟随文字颜色';
  }
  if (/^color-mix\(/i.test(text)) {
    return '由指定颜色混合得到';
  }
  if (/^(?:color\(display-p3|oklch\(|oklab\()/i.test(text)) {
    return '使用广色域颜色设置';
  }
  if (/^clamp\(/i.test(text)) {
    return '在指定范围内变化';
  }
  if (/^min\(/i.test(text)) {
    return '取设置中的较小值';
  }
  if (/^max\(/i.test(text)) {
    return '取设置中的较大值';
  }
  const inset = /^calc\(100%\s*-\s*(\d+(?:\.\d+)?px)\)$/i.exec(text);

  if (inset && ['width', 'height'].includes(property)) {
    return `容器${property === 'width' ? '宽度' : '高度'}减去 ${inset[1]}`;
  }
  if (/var\(/i.test(text)) {
    return '引用页面中的设置';
  }
  if (/^calc\(/i.test(text)) {
    return '使用页面中的公式';
  }
  if (/^-?[\d.]+rem$/i.test(text)) {
    return '跟随页面字号变化';
  }
  if (/^-?[\d.]+em$/i.test(text)) {
    return '跟随字号变化';
  }
  if (/^-?[\d.]+v[wh]$/i.test(text)) {
    return '跟随窗口尺寸变化';
  }
  if (/^-?[\d.]+%$/.test(text) && ['width', 'height'].includes(property)) {
    return `按容器${property === 'width' ? '宽度' : '高度'}的比例设置`;
  }

  return '使用当前设置';
}
