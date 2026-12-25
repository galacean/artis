import { describe, expect, it } from 'vitest';
import { serializeReplayArgs } from '../../../src/utils/replay-utils';

describe('serializeReplayArgs', () => {
  it('保留嵌套资源参数和 undefined 字段，输出独立快照', () => {
    const shared = { url: 'https://example.com/image.png', data: 'data:image/png;base64,AAAA' };
    const args = { source: shared, nested: [shared], optional: undefined };
    const result = serializeReplayArgs(args);

    expect(result).toEqual({ args: { source: shared, nested: [shared], optional: undefined }, replayable: false });
    shared.url = 'changed';
    expect((result.args.source as { url: string }).url).toBe('https://example.com/image.png');
    expect(JSON.parse(JSON.stringify(result.args))).toEqual({
      source: { url: 'https://example.com/image.png', data: 'data:image/png;base64,AAAA' },
      nested: [{ url: 'https://example.com/image.png', data: 'data:image/png;base64,AAAA' }],
    });
  });

  it('嵌套函数、实例和循环引用标记不可重放，同时保留其余业务字段', () => {
    const cyclic: Record<string, unknown> = { value: 1 };

    cyclic.self = cyclic;
    const result = serializeReplayArgs({ nested: { callback: () => {}, instance: new Date() }, cyclic, value: 2 });

    expect(result).toEqual({
      args: { nested: { callback: null, instance: null }, cyclic: { value: 1, self: null }, value: 2 },
      replayable: false,
    });
    expect(JSON.parse(JSON.stringify(result.args))).toEqual(result.args);
  });

  it('支持无原型数据对象，保留 __proto__ 数据键且不修改输出原型', () => {
    const args = JSON.parse('{"__proto__":{"polluted":true},"sourceUrl":"https://example.com/a.png"}') as Record<string, unknown>;
    const result = serializeReplayArgs(Object.assign(Object.create(null) as Record<string, unknown>, args));

    expect(result.replayable).toBe(true);
    expect(Object.hasOwn(result.args, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(result.args)).toBe(Object.prototype);
    expect(result.args.polluted).toBeUndefined();
  });
});
