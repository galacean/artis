// @vitest-environment jsdom
import { it, vi, expect, describe } from 'vitest';
import { CardItem } from '../../../../src/core';
import type { CardHTML, CardTypeConfig } from '../../../../src/core';
import { HTMLCardService, CardTypeRegistry } from '../../../../src/features/html-card';
import { Box2 } from '../../../../src/shared';

/**
 * Construct a test HTML card.
 * @param html HTML definition for a card.
 */
function createCard (html?: CardHTML) {
  return new CardItem({
    id: 'card-1',
    isCoreEditable: true,
    name: 'HTML card',
    property: {
      cardType: 'design-system',
      height: 667,
      html,
      position: [0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1],
      width: 375,
    },
  });
}

describe('HTML card rendering', () => {
  it('keeps the registered HTML resolver and rendering options', () => {
    const html: CardHTML = { content: { kind: 'inline', html: '<main>card</main>' } };
    const config: CardTypeConfig = {
      type: 'design-system',
      label: 'Design system',
      iconUrl: 'icon.svg',
      html: () => html,
      autoHeight: true,
      autoScale: false,
      editable: false,
    };
    const registry = new CardTypeRegistry();

    registry.register(config);
    const registered = registry.get(config.type);

    expect(registered).toMatchObject(config);
    expect(registered?.html?.(createCard())).toBe(html);
  });

  it('dispatches a patch with the mounted content context', () => {
    const patch = vi.fn(() => true);
    const html: CardHTML = { content: { kind: 'inline', html: '<main>card</main>', patch } };
    const card = createCard(html);
    const manager = new HTMLCardService({
      container: document.createElement('div'),
      emitter: { on: vi.fn(() => () => undefined) } as never,
      getItems: () => [card],
      getViewBox: () => new Box2(),
      getViewportFocusBox: () => new Box2(),
      getViewTransform: () => undefined,
      getViewport: () => ({ zoom: 1, translation: [0, 0] }),
      setViewport: vi.fn(),
      viewportFit: vi.fn(),
      layoutMutation: { setHeight: vi.fn() },
      historyBatch: { begin: vi.fn(), end: vi.fn() },
      getSelectedItemIds: () => [],
      setSelectedItemIds: vi.fn(),
      getPreSelectedItemId: () => undefined,
      getSelectionEdgeStyle: () => ({ color: 0, alpha: 1, width: 1 }),
      getPreSelectionEdgeStyle: () => ({ color: 0, alpha: 1, width: 1 }),
      registry: new CardTypeRegistry(),
    });
    const mount = document.createElement('div');
    const state = (manager as unknown as { state: { contents: Map<string, CardHTML>; contentMountElements: Map<string, HTMLElement> } }).state;

    state.contents.set(card.id, html);
    state.contentMountElements.set(card.id, mount);

    expect(manager.patch(card.id, { theme: 'dark' })).toBe(true);
    expect(patch).toHaveBeenCalledWith({ theme: 'dark' }, expect.objectContaining({
      container: mount,
      content: html.content,
      html,
      id: card.id,
    }));
  });

  it('rerenders overlays when the Artis item data changes', () => {
    const on = vi.fn(() => () => undefined);
    const manager = new HTMLCardService({
      container: document.createElement('div'),
      emitter: { on } as never,
      getItems: () => [],
      getViewBox: () => new Box2(),
      getViewportFocusBox: () => new Box2(),
      getViewTransform: () => undefined,
      getViewport: () => ({ zoom: 1, translation: [0, 0] }),
      setViewport: vi.fn(),
      viewportFit: vi.fn(),
      layoutMutation: { setHeight: vi.fn() },
      historyBatch: { begin: vi.fn(), end: vi.fn() },
      getSelectedItemIds: () => [],
      setSelectedItemIds: vi.fn(),
      getPreSelectedItemId: () => undefined,
      getSelectionEdgeStyle: () => ({ color: 0, alpha: 1, width: 1 }),
      getPreSelectionEdgeStyle: () => ({ color: 0, alpha: 1, width: 1 }),
      registry: new CardTypeRegistry(),
    });

    manager.attach();

    expect(on).toHaveBeenCalledWith('scene.datachange', expect.any(Function));
    expect(on).toHaveBeenCalledWith('selection.change', expect.any(Function));
    expect(on).toHaveBeenCalledWith('selection.preselectchange', expect.any(Function));
    expect(on).toHaveBeenCalledWith('item.propertychange', expect.any(Function));
    expect(on).toHaveBeenCalledWith('view.transform', expect.any(Function));
    manager.dispose();
  });
});
