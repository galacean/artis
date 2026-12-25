/**
 * Unit tests for ItemService item-ID ↔ instanceId boundary translation.
 *
 * Verify `toElementId` and `toVfxItemId` under two identity strategies, with a fallback of `?? id`.
 * This is the unified entry point for translating the boundary between artis and gizmo using their respective IDs.
 * The strategy layer (vfxItemIdOf / elementIdOf) has been covered in element-identity-strategy.test.ts.
 * This test focuses on the public methods of the `ItemService` with a "translation + fallback" semantic.
 */
import { it, expect, describe } from 'vitest';
import { ItemService } from '../../../../../src/core/service';
import { ElementRegistry, IdentityStrategy, RegistryIdentityStrategy } from '../../../../../src/core';

/**
 * Avoid the construction of (ItemService, which depends on multiple sub-services like renderer, store, creator, etc.).
 * Test translation using prototype methods and injected strategies only, focusing on toElementId/toVfxItemId translation and fallback semantics.
 *
 * @param strategy - Decide on the strategy to either map to the same identity or return directly to the same ID.
 */
function makeItemService (strategy: RegistryIdentityStrategy | IdentityStrategy): ItemService {
  return Object.assign(Object.create(ItemService.prototype), { identityStrategy: strategy });
}

describe('ItemService id 边界翻译', () => {
  it('RegistryIdentityStrategy：按映射双向翻译 elementId ↔ vfxItemId', () => {
    const registry = new ElementRegistry();

    registry.register('elem-1', 'vfx-1');
    const svc = makeItemService(new RegistryIdentityStrategy(registry));

    expect(svc.toVfxItemId('elem-1')).toBe('vfx-1');
    expect(svc.toElementId('vfx-1')).toBe('elem-1');
  });

  it('未注册时兜底原值（?? id），不抛错', () => {
    const svc = makeItemService(new RegistryIdentityStrategy(new ElementRegistry()));

    expect(svc.toVfxItemId('not-registered')).toBe('not-registered');
    expect(svc.toElementId('not-registered')).toBe('not-registered');
  });

  it('IdentityStrategy（SceneArtis 折叠）：identity 直返原值，无需映射', () => {
    const svc = makeItemService(new IdentityStrategy());

    expect(svc.toVfxItemId('any-id')).toBe('any-id');
    expect(svc.toElementId('any-id')).toBe('any-id');
  });

  it('边界场景：elementId 与 vfxItemId 同值的 Artis 映射也能正确翻译', () => {
    const registry = new ElementRegistry();

    registry.register('same', 'same');
    const svc = makeItemService(new RegistryIdentityStrategy(registry));

    expect(svc.toVfxItemId('same')).toBe('same');
    expect(svc.toElementId('same')).toBe('same');
  });
});
