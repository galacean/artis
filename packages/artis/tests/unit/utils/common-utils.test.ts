/**
 * UNIT TESTS FOR COMMON UTILITIES UNIT TESTS
 */
import { it, expect, describe } from 'vitest';
import { addItem, asserts } from '@galacean/effects';
import { assertExist } from '../../../src/shared';
import { isObj, isEqual, deepClone, deepEquals, getUniqueName, getColorByNormalizeColor, getNormalizeColorByColor } from '../../../src/utils/common-utils';

describe('addItem', () => {
  it('应向数组添加不存在的元素', () => {
    const arr = [1, 2, 3];

    expect(addItem(arr, 4)).toBe(arr);
    expect(arr).toEqual([1, 2, 3, 4]);
  });

  it('不应添加已存在的元素', () => {
    const arr = [1, 2, 3];

    addItem(arr, 2);
    expect(arr).toEqual([1, 2, 3]);
  });

  it('应支持对象数组', () => {
    const arr: { id: number }[] = [{ id: 1 }];

    addItem(arr, { id: 2 });
    expect(arr).toHaveLength(2);
  });
});

describe('isObj', () => {
  it('应识别对象', () => {
    expect(isObj({})).toBe(true);
    expect(isObj({ a: 1 })).toBe(true);
  });

  it('应识别数组为对象', () => {
    expect(isObj([])).toBe(true);
  });

  it('不应识别 null 为对象', () => {
    expect(isObj(null)).toBe(false);
  });

  it('不应识别基本类型为对象', () => {
    expect(isObj(1)).toBe(false);
    expect(isObj('string')).toBe(false);
    expect(isObj(undefined)).toBe(false);
  });
});

describe('deepEquals', () => {
  it('应比较基本类型', () => {
    expect(deepEquals(1, 1)).toBe(true);
    expect(deepEquals(1, 2)).toBe(false);
    expect(deepEquals('a', 'a')).toBe(true);
  });

  it('应比较对象', () => {
    expect(deepEquals({ a: 1, b: 2 }, { a: 1, b: 2 })).toBe(true);
    expect(deepEquals({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('应比较数组', () => {
    expect(deepEquals([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(deepEquals([1, 2], [1, 2, 3])).toBe(false);
  });

  it('应比较嵌套结构', () => {
    expect(deepEquals({ a: { b: 1 } }, { a: { b: 1 } })).toBe(true);
    expect(deepEquals({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
  });

  it('应处理不同键数量', () => {
    expect(deepEquals({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });
});

describe('deepClone', () => {
  it('应深克隆对象', () => {
    const obj = { a: 1, b: { c: 2 } };
    const cloned = deepClone(obj);

    expect(cloned).toEqual(obj);
    expect(cloned).not.toBe(obj);
    expect(cloned.b).not.toBe(obj.b);
  });

  it('应深克隆数组', () => {
    const arr = [1, { a: 2 }];
    const cloned = deepClone(arr);

    expect(cloned).toEqual(arr);
    expect(cloned).not.toBe(arr);
  });

  it('应处理 undefined', () => {
    expect(deepClone(undefined)).toBeUndefined();
  });

  it('应处理 null', () => {
    expect(deepClone(null)).toBeNull();
  });
});

describe('getColorByNormalizeColor', () => {
  it('应将归一化颜色转换为 RGB', () => {
    expect(getColorByNormalizeColor([0, 0.5, 1, 1])).toEqual([0, 128, 255, 1]);
  });

  it('应保留 alpha 通道', () => {
    expect(getColorByNormalizeColor([1, 1, 1, 0.5])).toEqual([255, 255, 255, 0.5]);
  });
});

describe('getNormalizeColorByColor', () => {
  it('应将 RGB 转换为归一化颜色', () => {
    const result = getNormalizeColorByColor([0, 128, 255, 1]);

    expect(result[0]).toBe(0);
    expect(result[1]).toBeCloseTo(0.5, 2);
    expect(result[2]).toBe(1);
    expect(result[3]).toBe(1);
  });

  it('应保留 alpha 通道', () => {
    expect(getNormalizeColorByColor([255, 255, 255, 0.5])).toEqual([1, 1, 1, 0.5]);
  });
});

describe('assertExist', () => {
  it('值存在时不应抛出', () => {
    expect(() => assertExist(1)).not.toThrow();
    expect(() => assertExist('test')).not.toThrow();
    expect(() => assertExist({})).not.toThrow();
  });

  it('undefined 时应抛出', () => {
    expect(() => assertExist(undefined)).toThrow('item doesn\'t exist');
  });

  it('null 时应抛出', () => {
    expect(() => assertExist(null)).toThrow('item doesn\'t exist');
  });

  it('应支持自定义消息', () => {
    expect(() => assertExist(undefined, 'custom message')).toThrow('custom message');
  });
});

describe('asserts', () => {
  it('true 时不应抛出', () => {
    expect(() => asserts(true)).not.toThrow();
    expect(() => asserts(1 === 1)).not.toThrow();
  });

  it('false 时应抛出', () => {
    expect(() => asserts(false)).toThrow('asserts failed');
  });

  it('应支持自定义消息', () => {
    expect(() => asserts(false, 'custom assert')).toThrow('custom assert');
  });
});

describe('getUniqueName', () => {
  it('名称不重复时应直接返回', () => {
    expect(getUniqueName('test', [])).toBe('test');
  });

  it('名称重复时应添加序号', () => {
    expect(getUniqueName('test', ['test'])).toBe('test (1)');
  });

  it('序号也重复时应递增', () => {
    expect(getUniqueName('test', ['test', 'test (1)', 'test (2)'])).toBe('test (3)');
  });
});

describe('isEqual', () => {
  it('应比较基本类型', () => {
    expect(isEqual(1, 1)).toBe(true);
    expect(isEqual(1, 2)).toBe(false);
    expect(isEqual('a', 'a')).toBe(true);
    expect(isEqual('a', 'b')).toBe(false);
  });

  it('应比较对象', () => {
    expect(isEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(isEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('应比较数组', () => {
    expect(isEqual([1, 2], [1, 2])).toBe(true);
    expect(isEqual([1, 2], [1, 2, 3])).toBe(false);
  });

  it('应比较嵌套结构', () => {
    expect(isEqual({ a: { b: 1 } }, { a: { b: 1 } })).toBe(true);
    expect(isEqual({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
  });

  it('应处理 null', () => {
    expect(isEqual(null, null)).toBe(true);
    expect(isEqual(null, undefined)).toBe(false);
  });

  it('应处理 Date 对象', () => {
    const date1 = new Date('2024-01-01');
    const date2 = new Date('2024-01-01');
    const date3 = new Date('2024-01-02');

    expect(isEqual(date1, date2)).toBe(true);
    expect(isEqual(date1, date3)).toBe(false);
  });

  it('应处理 RegExp', () => {
    expect(isEqual(/a/, /a/)).toBe(true);
    expect(isEqual(/a/, /b/)).toBe(false);
  });
});
