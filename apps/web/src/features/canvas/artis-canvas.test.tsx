// @vitest-environment jsdom
import { act, createRef } from 'react';
import type { ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtisCanvas } from './artis-canvas';

vi.mock('./canvas-tools-overlay', () => ({ CanvasToolsOverlay: () => null }));

let root: Root | undefined;
let host: HTMLDivElement | undefined;

function renderCanvas (interactionItemId?: string) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const canvasRef = createRef<HTMLDivElement>();
  const cancelCurrentInteraction = vi.fn();
  const exitCardInteraction = vi.fn();
  const bridge = {
    canvasBackground: { type: 'transparent' },
    cancelCurrentInteraction,
    cardInteractionItemId: interactionItemId,
    exitCardInteraction,
  } as unknown as ComponentProps<typeof ArtisCanvas>['bridge'];

  act(() => root!.render(
    <ArtisCanvas
      projectId='focus-test'
      canvasRef={canvasRef}
      bridge={bridge}
      canUndo={false}
      canRedo={false}
      locked={false}
      status='ready'
      zoom={1}
      onAutoLayout={vi.fn()}
      onFitAll={vi.fn()}
      onFitSelected={vi.fn()}
      onRedo={vi.fn()}
      onSetZoom={vi.fn()}
      onUndo={vi.fn()}
      onZoomBy={vi.fn()}
      onExport={vi.fn()}
      onAddToChat={vi.fn()}
    />,
  ));
  // Simulate the SDK's native gesture layer mounted inside the container and its pointerdown focus handling.
  const gestureCanvas = document.createElement('canvas');

  gestureCanvas.tabIndex = 0;
  gestureCanvas.addEventListener('pointerdown', () => gestureCanvas.focus({ preventScroll: true }));
  canvasRef.current!.appendChild(gestureCanvas);

  return { gestureCanvas, cancelCurrentInteraction, exitCardInteraction };
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

describe('ArtisCanvas gesture focus', () => {
  it('only shows the mode notice during card interaction and exposes an explicit exit action', () => {
    const { exitCardInteraction } = renderCanvas('html-card');
    const notice = host!.querySelector('.canvas-card-interaction')!;

    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('卡片交互中');
    expect(notice.textContent).toContain('画布空白处');
    act(() => { notice.querySelector('button')!.click(); });
    expect(exitCardInteraction).toHaveBeenCalledOnce();
  });

  it('keeps ordinary canvas selection free of the interaction notice', () => {
    renderCanvas();
    expect(host!.querySelector('.canvas-card-interaction')).toBeNull();
  });

  it('preserves SDK focus when a native pointerdown bubbles through the React surface', () => {
    const { gestureCanvas } = renderCanvas();
    const onBlur = vi.fn();

    gestureCanvas.addEventListener('blur', onBlur);
    act(() => {
      gestureCanvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });

    expect(document.activeElement).toBe(gestureCanvas);
    expect(onBlur).not.toHaveBeenCalled();
  });

  it('still cancels interactions with Escape while the SDK gesture layer is focused', () => {
    const { gestureCanvas, cancelCurrentInteraction } = renderCanvas();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    gestureCanvas.focus();
    act(() => {
      gestureCanvas.dispatchEvent(escape);
    });

    expect(cancelCurrentInteraction).toHaveBeenCalledOnce();
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(gestureCanvas);
  });
});
