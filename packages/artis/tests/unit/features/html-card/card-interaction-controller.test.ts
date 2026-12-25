// @vitest-environment jsdom
import { describe,expect,test,vi } from 'vitest';

import { createCard,createManager,rect } from './card-service-fixture';

describe('interaction behavior', () => {

  test('routes only declared zones of non-editable cards to HTML and selects the card', () => {
    const { state, interaction, setSelectedItemIds } = createManager(createCard(), { editable: false });
    const button = document.createElement('button');

    button.dataset.artisHtmlInteractionZone = 'self';
    button.getBoundingClientRect = () => rect(10, 10, 60, 40);
    const content = document.createElement('div');

    content.appendChild(button);
    state.layer = document.createElement('div');
    state.contentElements.set('card-1', content);

    const zoneDecision = interaction.resolveHTMLInteractionTarget({ clientX: 20, clientY: 20 } as MouseEvent);
    const blankDecision = interaction.resolveHTMLInteractionTarget({ clientX: 120, clientY: 80 } as MouseEvent);

    interaction.selectHTMLInteractionCard({
      button: 0,
      clientX: 20,
      clientY: 20,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as MouseEvent);

    expect(zoneDecision).toEqual({
      kind: 'html',
      interaction: { id: 'card-1', element: button, zone: 'self' },
    });
    expect(blankDecision).toEqual({ kind: 'canvas', id: 'card-1' });
    expect(setSelectedItemIds).toHaveBeenCalledWith(['card-1']);
  });

  test('prioritizes a subtree interaction root over a matching descendant', () => {
    const { state, interaction } = createManager(createCard(), { editable: false });
    const subtree = document.createElement('div');

    subtree.dataset.artisHtmlInteractionZone = 'subtree';
    subtree.getBoundingClientRect = () => rect(10, 10, 150, 90);
    const button = document.createElement('button');

    button.getBoundingClientRect = () => rect(20, 20, 60, 40);
    subtree.appendChild(button);
    const content = document.createElement('div');

    content.appendChild(subtree);
    state.layer = document.createElement('div');
    state.contentElements.set('card-1', content);

    const decision = interaction.resolveHTMLInteractionTarget({ clientX: 30, clientY: 30 } as MouseEvent);

    expect(decision.kind).toBe('html');
    expect(decision.kind === 'html' ? decision.interaction : undefined).toMatchObject({ element: subtree, zone: 'subtree' });
  });

  test('caches interaction geometry, skips disabled zones, and invalidates the cache', () => {
    const { interaction } = createManager(createCard(), {
      editable: false,
      cardTypeConfig: { htmlInteractionSelectors: ['[data-extra-interaction="true"]'] },
    });
    const content = document.createElement('div');
    const disabled = document.createElement('button');

    disabled.dataset.artisHtmlInteractionZone = 'none';
    disabled.getBoundingClientRect = () => rect(0, 0, 100, 100);
    const enabled = document.createElement('button');

    enabled.dataset.extraInteraction = 'true';
    enabled.getBoundingClientRect = () => rect(10, 10, 30, 30);
    content.append(disabled, enabled);

    const first = interaction.getContentInteractionZones('card-1', content);
    const second = interaction.getContentInteractionZones('card-1', content);

    expect(first).toHaveLength(1);
    expect(second).toBe(first);
    expect(first[0].element).toBe(enabled);
    interaction.invalidateContentInteractionZones('card-1');
    expect(interaction.getContentInteractionZones('card-1', content)).not.toBe(first);
  });

  test('handles missing layers, editable cards, context menus, and animation-frame cancellation', () => {
    const { state, interaction } = createManager(createCard(), { editable: true });
    const event = { clientX: 10, clientY: 10, target: document.createElement('div') } as unknown as MouseEvent;

    expect(interaction.getHTMLCardIdByEvent(event)).toBeUndefined();
    state.layer = document.createElement('div');
    expect(interaction.resolveHTMLInteractionTarget(event)).toEqual({ kind: 'canvas', id: 'card-1' });

    const contextTarget = document.createElement('button');

    contextTarget.dataset.interactionContextmenu = 'self';
    expect(interaction.isHTMLContextMenuEvent({ target: contextTarget } as unknown as MouseEvent)).toBe(true);
    expect(interaction.isHTMLContextMenuEvent({ target: document.createTextNode('x') } as unknown as MouseEvent)).toBe(false);
    expect(interaction.isMouseLeaveWithinContainer({ relatedTarget: document.createElement('div') } as unknown as MouseEvent)).toBe(false);

    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 42);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);

    interaction.scheduleActiveContentInteractionSync(event);
    interaction.dispose();
    expect(frame).toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledWith(42);
    frame.mockRestore();
    cancel.mockRestore();
  });
});
