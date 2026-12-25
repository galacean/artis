export function designSpecKind (property = ''): string {
  if (property.includes('color') || property === 'fill' || property === 'stroke') {
    return '颜色';
  }
  if (/^(?:padding|margin|gap)/.test(property)) {
    return '间距';
  }
  if (property.includes('radius')) {
    return '圆角';
  }

  return ({ 'font-family': '字体', 'font-size': '字号', 'font-weight': '字重', 'box-shadow': '阴影' } as Record<string, string>)[property] ?? '尺寸';
}
