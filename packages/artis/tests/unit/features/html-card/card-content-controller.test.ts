// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';

import { createCard,createManager } from './card-service-fixture';

describe('content behavior', () => {

  test('mounts DOM content, observes mutations, and runs content cleanup', async () => {
    const { content, state, interaction, autoHeight } = createManager(createCard());
    const invalidateContentInteractionZones = vi.spyOn(interaction, 'invalidateContentInteractionZones');
    const cleanupAutoHeight = vi.spyOn(autoHeight, 'cleanupAutoHeight');
    const overlay = document.createElement('div');

    document.body.append(overlay);
    const render = vi.fn((container: HTMLElement) => {
      container.append(document.createElement('button'));
    });
    const cleanup = vi.fn();

    content.renderOverlayHTML('card-1', overlay, {
      content: { kind: 'dom', render, cleanup },
    } as never);
    expect(render).toHaveBeenCalledWith(overlay);
    expect(state.contents.has('card-1')).toBe(true);
    expect(state.contentMountElements.get('card-1')).toBe(overlay);
    expect(state.contentInteractionZoneCleanups.has('card-1')).toBe(true);

    state.contentMountElements.get('card-1')?.append(document.createElement('span'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(invalidateContentInteractionZones).toHaveBeenCalledWith('card-1');

    content.cleanupOverlayContent('card-1');
    expect(cleanup).toHaveBeenCalledWith(overlay);
    expect(cleanupAutoHeight).toHaveBeenCalledWith('card-1');
  });

  test('没有 MutationObserver 时仍可挂载内容并跳过监听', () => {
    const { content, state } = createManager(createCard());

    vi.stubGlobal('MutationObserver', undefined);
    const container = document.createElement('div');

    content.observeContentInteractionZones('card-1', container);

    expect(state.contentInteractionZoneCleanups.has('card-1')).toBe(false);
    vi.unstubAllGlobals();
  });

  test('DOM 内容自动高度模式会转发渲染回调和清理', () => {
    const { content, state } = createManager(createCard());
    const overlay = document.createElement('div');
    const render = vi.fn((container: HTMLElement) => {
      container.textContent = 'content';
    });
    const cleanup = vi.fn();

    const renderCleanup = content.renderOverlayContent(overlay, { kind: 'dom', render, cleanup }, {
      id: 'card-1',
      autoHeight: true,
    });

    expect(render).toHaveBeenCalledWith(overlay);
    expect(state.autoHeightModes.get('card-1')).toBe('measure');
    renderCleanup?.();
    expect(cleanup).toHaveBeenCalledWith(overlay);
  });

  test('clears previous root classes, camel-case styles and custom properties', () => {
    const { content } = createManager(createCard());
    const root = document.createElement('div');

    content.applyHTMLRootConfig(root, {
      root: {
        className: 'rounded-card-root old-root',
        style: { borderRadius: '12px', '--card-accent': '#1677ff' },
      },
      content: { kind: 'inline', html: '<div>content</div>' },
    });
    content.applyHTMLRootConfig(root, {
      content: { kind: 'inline', html: '<div>content</div>' },
    });

    expect(root.classList.contains('rounded-card-root')).toBe(false);
    expect(root.classList.contains('old-root')).toBe(false);
    expect(root.style.borderRadius).toBe('');
    expect(root.style.getPropertyValue('--card-accent')).toBe('');
  });

  test('builds a patch context tied to the mounted content and schedules refreshes', () => {
    const { content, state, invalidateCardHTML, scheduleRender } = createManager(createCard());
    const mount = document.createElement('div');

    state.contentMountElements.set('card-1', mount);
    const html = { content: { kind: 'inline', html: '<p>hello</p>' } } as never;
    const context = content.createPatchContext('card-1', html);

    expect(context.id).toBe('card-1');
    expect(context.container).toBe(mount);
    expect(context.contentWindow).toBe(window);
    context.refresh();
    expect(invalidateCardHTML).toHaveBeenCalledWith('card-1');
    expect(scheduleRender).toHaveBeenCalled();
  });

  test('cleans overlay content state, interaction targeting, and DOM nodes', () => {
    const { content, state, exitElementTargeting } = createManager(createCard());
    const overlay = document.createElement('div');
    const selection = document.createElement('div');
    const scale = document.createElement('div');

    document.body.append(overlay, selection);
    state.elements.set('card-1', overlay);
    state.selectionElements.set('card-1', selection);
    state.contentScaleElements.set('card-1', scale);
    state.contents.set('card-1', { content: { kind: 'inline', html: '' } } as never);
    state.contentMountElements.set('card-1', document.createElement('div'));
    state.autoHeightModes.set('card-1', 'measure');
    state.activeContentInteraction = { id: 'card-1', element: document.createElement('button'), zone: 'self' };
    state.elementTargeting = { id: 'card-1' } as never;
    content.cleanupOverlayContent('card-1');
    content.removeOverlay('card-1');

    expect(state.contents.has('card-1')).toBe(false);
    expect(state.contentMountElements.has('card-1')).toBe(false);
    expect(state.activeContentInteraction).toBeUndefined();
    expect(state.elements.has('card-1')).toBe(false);
    expect(state.selectionElements.has('card-1')).toBe(false);
    expect(exitElementTargeting).toHaveBeenCalled();
  });
});
