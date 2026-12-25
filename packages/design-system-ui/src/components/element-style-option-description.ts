/** Describe the visible effect without requiring knowledge of CSS values. */
export function styleOptionDescription (property: string, value: string): string | undefined {
  if (property.endsWith('-style')) {
    return ({ none: '不显示这条边线。', solid: '显示连续的边线。', dashed: '显示由短线组成的边线。', dotted: '显示由圆点组成的边线。', double: '显示两条平行边线；线宽较小时效果可能不明显。' } as Record<string, string>)[value];
  }
  const descriptions: Record<string, Record<string, string>> = {
    display: { block: '独占一行，内部内容按普通页面规则排列。', inline: '跟随文字在一行内排列，宽高设置通常不生效。', 'inline-block': '在一行内排列，同时允许设置宽高。', flex: '让内部元素沿一个方向排列，可调整间距和对齐方式。', 'inline-flex': '内部使用弹性排列，容器本身跟随文字在一行内显示。', grid: '让内部元素按行和列排列。', 'inline-grid': '内部使用网格排列，容器本身在一行内显示。', none: '隐藏整个元素，同时不再占据页面空间。' },
    position: { static: '按页面顺序排列，不使用上下左右偏移。', relative: '保留原位置，可通过偏移移动显示位置。', absolute: '不占据原来的空间，相对最近的定位容器设置位置。', fixed: '相对当前页面视口固定位置，滚动时保持固定。', sticky: '滚动到指定边界后，在所属容器范围内保持固定。' },
    'flex-direction': { row: '沿横向排列内部元素。', column: '沿纵向排列内部元素。', 'row-reverse': '沿横向反向排列内部元素。', 'column-reverse': '沿纵向反向排列内部元素。' },
    'flex-wrap': { nowrap: '所有元素保持在同一行或同一列，空间不足时可能被压缩或溢出。', wrap: '空间不足时排列到下一行或下一列。', 'wrap-reverse': '允许换行，并反转各行的排列顺序。' },
    'justify-content': { normal: '使用当前布局的默认分布方式。', 'flex-start': '沿排列方向，靠起始侧排列。', center: '沿排列方向，整体居中。', 'flex-end': '沿排列方向，靠结束侧排列。', 'space-between': '首尾贴近两端，元素之间的间距相等。', 'space-around': '每个元素两侧留白相等，首尾留白为内部间距的一半。', 'space-evenly': '元素之间和首尾的留白全部相等。' },
    'align-items': { normal: '使用当前布局的默认对齐方式。', stretch: '在另一条方向上拉伸未设置固定尺寸的元素。', 'flex-start': '在与排列方向垂直的方向上，靠起始侧对齐。', center: '在与排列方向垂直的方向上，居中对齐。', 'flex-end': '在与排列方向垂直的方向上，靠结束侧对齐。', baseline: '让元素中的文字基线对齐。' },
    overflow: { visible: '超出容器的内容仍然显示。', hidden: '裁切超出容器的内容，不提供滚动条。', auto: '内容超出时允许滚动，按需显示滚动条。', scroll: '允许滚动；滚动条是否常驻取决于系统设置。' },
    'object-fit': { fill: '铺满画面，可能改变图片比例。', contain: '保持原比例，完整显示图片，可能留下空白。', cover: '保持原比例并铺满画面，超出的部分会被裁切。', none: '按图片的原始尺寸显示。', 'scale-down': '仅在图片过大时缩小，保持比例，不放大小图。' },
    'object-position': { center: '将图片中心对准画面中心。', top: '优先保留图片顶部内容。', right: '优先保留图片右侧内容。', bottom: '优先保留图片底部内容。', left: '优先保留图片左侧内容。' },
    'text-align': { left: '文字靠左排列。', center: '文字居中排列。', right: '文字靠右排列。', justify: '调整文字间距，使两侧对齐；通常不拉伸最后一行。' },
  };

  if (property === 'grid-template-columns') {
    return '将可用宽度分为指定数量的等宽列。';
  }
  if (property === 'font-weight') {
    return '调整文字笔画的粗细；实际效果取决于字体支持的字重。';
  }
  if (property === 'box-shadow') {
    return value === 'none' ? '不显示阴影。' : '为元素添加对应强度的阴影。';
  }
  if (property === 'aspect-ratio') {
    return value === 'auto' ? '沿用图片或页面的原有比例。' : '按此宽高比例显示，实际尺寸还受宽高设置影响。';
  }

  return descriptions[property]?.[value];
}
