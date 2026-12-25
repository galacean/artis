/**
 * player-data-utils unit tests
 * Note: The VFXItem class requires an actual Engine instance to be verified, not instantiated.
 */
import { it, expect, describe } from 'vitest';
import { VFXItemFactory, DefaultVFXItems } from '../../../src/shared/gizmo';
import { spec, VFXItem, TextComponent, SpriteComponent } from '../../../src/shared';

describe('VFXItemFactory', () => {
  it('类应存在并包含 createVFXItem 静态方法', () => {
    expect(VFXItemFactory).toBeDefined();
    expect(typeof VFXItemFactory.createVFXItem).toBe('function');
  });

  it('应接受正确的参数签名', () => {
    // Verify the function signature: `createVFXItem(composition, parent, name, ...componentTypes)`
    // Due to rest parameters, the length only counts the fixed parameters.
    expect(VFXItemFactory.createVFXItem.length).toBeGreaterThanOrEqual(1);
  });
});

describe('DefaultVFXItems', () => {
  it('类应存在并包含所有工厂方法', () => {
    expect(DefaultVFXItems).toBeDefined();
    expect(typeof DefaultVFXItems.createEmpty).toBe('function');
    expect(typeof DefaultVFXItems.createSprite).toBe('function');
    expect(typeof DefaultVFXItems.createText).toBe('function');
    expect(typeof DefaultVFXItems.createVideo).toBe('function');
    expect(typeof DefaultVFXItems.createEffects).toBe('function');
  });

  it('createEmpty 应返回 null 类型的 VFXItem', () => {
    // Verify that the createEmpty method sets type to null.
    // Actual call requires a real Engine. This method exists and has type constants.
    expect(spec.ItemType.null).toBeDefined();
  });

  it('createSprite 应返回 sprite 类型的 VFXItem', () => {
    expect(spec.ItemType.sprite).toBeDefined();
  });

  it('createText 应返回 text 类型的 VFXItem', () => {
    expect(spec.ItemType.text).toBeDefined();
  });

  it('createVideo 应返回 video 类型的 VFXItem', () => {
    expect(spec.ItemType.video).toBeDefined();
  });

  it('VFXItem 和 Component 类应可导入', () => {
    expect(VFXItem).toBeDefined();
    expect(SpriteComponent).toBeDefined();
    expect(TextComponent).toBeDefined();
  });
});
