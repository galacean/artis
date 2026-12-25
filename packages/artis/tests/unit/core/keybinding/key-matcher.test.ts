// @vitest-environment jsdom
/**
 * KeyMatcher unit test - normalized key, platform modifier, string inversion
 */
import { it, expect, describe } from 'vitest';
import { matchCombo, parseCombo, comboToString, createKeyComboFromEvent } from '../../../../src/core/keybinding/key-matcher';
import type { KeyCombo } from '../../../../src/core/keybinding/types';

/**
 * Construct a `keydown` event to be used for key position normalization and matching tests.
 *
 * @param init - Initialize the event initialization parameters with the default key value.
 */
function kbe (init: Partial<KeyboardEventInit>): KeyboardEvent {
  return new KeyboardEvent('keydown', { key: 'z', ...init });
}

describe('KeyMatcher - createKeyComboFromEvent', () => {
  it('mac 平台：metaKey → ctrl 修饰符', () => {
    const combo = createKeyComboFromEvent(kbe({ key: 'z', metaKey: true }), 'meta');

    expect(combo).toEqual({ key: 'z', ctrl: true });
  });

  it('win 平台：ctrlKey → ctrl 修饰符（metaKey 不计入）', () => {
    const combo = createKeyComboFromEvent(kbe({ key: 'z', ctrlKey: true, metaKey: true }), 'ctrl');

    expect(combo.ctrl).toBe(true);
    const combo2 = createKeyComboFromEvent(kbe({ key: 'z', metaKey: true }), 'ctrl');

    expect(combo2.ctrl).toBeUndefined();
  });

  it('shift / alt 一并归并', () => {
    const combo = createKeyComboFromEvent(kbe({ key: 'z', ctrlKey: true, shiftKey: true, altKey: true }), 'ctrl');

    expect(combo).toEqual({ key: 'z', ctrl: true, shift: true, alt: true });
  });

  it('backspace 归一为 delete', () => {
    expect(createKeyComboFromEvent(kbe({ key: 'Backspace' }), 'ctrl').key).toBe('delete');
    expect(createKeyComboFromEvent(kbe({ key: 'Delete' }), 'ctrl').key).toBe('delete');
  });

  it('key 小写归一', () => {
    expect(createKeyComboFromEvent(kbe({ key: 'A' }), 'ctrl').key).toBe('a');
  });
});

describe('KeyMatcher - matchCombo', () => {
  const spec: KeyCombo = { key: 'z', ctrl: true, shift: true };

  it('命中：修饰符全匹配', () => {
    expect(matchCombo(kbe({ key: 'z', ctrlKey: true, shiftKey: true }), spec, 'ctrl')).toBe(true);
  });

  it('不命中：缺 shift', () => {
    expect(matchCombo(kbe({ key: 'z', ctrlKey: true }), spec, 'ctrl')).toBe(false);
  });

  it('不命中：key 不同', () => {
    expect(matchCombo(kbe({ key: 'y', ctrlKey: true, shiftKey: true }), spec, 'ctrl')).toBe(false);
  });

  it('mac 平台下 spec.ctrl 匹配 metaKey', () => {
    expect(matchCombo(kbe({ key: 'z', metaKey: true, shiftKey: true }), spec, 'meta')).toBe(true);
  });
});

describe('KeyMatcher - comboToString / parseCombo 互逆', () => {
  it('修饰符顺序固定为 ctrl, alt, shift', () => {
    expect(comboToString({ key: 'z', ctrl: true, shift: true })).toBe('ctrl+shift+z');
    expect(comboToString({ key: 'z', ctrl: true, alt: true, shift: true })).toBe('ctrl+alt+shift+z');
  });

  it('无修饰符仅 key', () => {
    expect(comboToString({ key: 'delete' })).toBe('delete');
  });

  it('parseCombo 还原', () => {
    expect(parseCombo('ctrl+shift+z')).toEqual({ key: 'z', ctrl: true, shift: true });
    expect(parseCombo('delete')).toEqual({ key: 'delete' });
  });

  it('互逆闭环', () => {
    const combo: KeyCombo = { key: '-', ctrl: true };

    expect(parseCombo(comboToString(combo))).toEqual(combo);
  });
});
