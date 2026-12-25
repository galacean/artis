import { describe, expect, test } from 'vitest';
import { getGenericCreateCardTypes } from './card-type-menu-filter';

describe('getGenericCreateCardTypes', () => {
  test('filters card types that already have dedicated demo entries', () => {
    const types = [
      { type: 'prototype', label: '原型图' },
      { type: 'previewEditable', label: '预览图(可编辑)' },
      { type: 'flowCardHeightOnScaleOff', label: '流式卡片 H+/S-' },
      { type: 'markdown', label: 'Markdown' },
      { type: 'custom-test', label: '自定义测试' },
    ];

    expect(getGenericCreateCardTypes(types)).toEqual([
      { type: 'custom-test', label: '自定义测试' },
    ]);
  });
});
