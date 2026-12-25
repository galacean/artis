// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtisItemType } from '@galacean/artis';
import type { Box2, ItemSchema } from '@galacean/artis';
import { CanvasLayersPanel } from './canvas-layers-panel';
import type { ArtisCanvasBridgeState, LayerNode } from './use-artis-canvas-bridge';

type TestBridge = ArtisCanvasBridgeState & {
  setHoverItem: ReturnType<typeof vi.fn>;
  setHoverRuntimeItem: ReturnType<typeof vi.fn>;
  clearHoverItem: ReturnType<typeof vi.fn>;
  clearHover: ReturnType<typeof vi.fn>;
}

const box = {
  min: { x: 10, y: 20 },
  max: { x: 110, y: 120 },
  isEmpty: () => false,
} as Box2;

function makeNode (id: string, source: LayerNode['source'], visible = true): LayerNode {
  return { id, name: id, type: source === 'effects' ? ArtisItemType.EFFECTS : ArtisItemType.SPRITE, visible, source, children: [] };
}

function makeBridge (nodes: LayerNode[]): TestBridge {
  return {
    canvasRef: { current: null },
    selectedIds: ['root'],
    selectedItemSchemas: [{ id: 'root', name: 'Group', type: ArtisItemType.GROUP } as ItemSchema],
    getLayerTree: vi.fn(() => nodes),
    setHoverItem: vi.fn(() => true),
    setHoverRuntimeItem: vi.fn(() => true),
    clearHoverItem: vi.fn(),
    clearHover: vi.fn(),
    setSelection: vi.fn(),
    toggleLayerVisible: vi.fn(),
  } as unknown as TestBridge;
}

let root: Root | undefined;
let host: HTMLDivElement | undefined;

function renderPanel (bridge: TestBridge, visible = true): void {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  act(() => {
    root!.render(
      <CanvasLayersPanel
        bridge={bridge}
        locked={false}
        disabled={false}
        visible={visible}
        selectionViewBox={box}
        canvasBounds={{ left: 0, top: 0, height: 500 } as DOMRect}
      />,
    );
  });
}

function enterRow (id: string): void {
  const row = [...host!.querySelectorAll('.canvas-layers-row')]
    .find(element => element.querySelector('.canvas-layers-name')?.textContent === id);

  expect(row).toBeDefined();
  act(() => {
    row!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
  });
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

describe('CanvasLayersPanel hover', () => {
  it('shows the current layer count in the header', () => {
    const bridge = makeBridge([makeNode('child', 'store'), makeNode('effect-layer', 'effects')]);

    renderPanel(bridge);

    expect(host!.querySelector('.canvas-layers-count')?.textContent).toBe('2');
  });

  it('uses Artis preview for Store rows and clears it when the panel is hidden', () => {
    const bridge = makeBridge([makeNode('child', 'store')]);

    renderPanel(bridge);

    enterRow('child');
    expect(bridge.setHoverItem).toHaveBeenCalledWith('child');

    renderPanel(bridge, false);
    expect(bridge.clearHoverItem).toHaveBeenCalled();
  });

  it('uses Artis preview for runtime effect rows and clears it on leave', () => {
    const bridge = makeBridge([makeNode('child', 'store'), makeNode('effect-layer', 'effects')]);

    renderPanel(bridge);

    enterRow('child');
    enterRow('effect-layer');
    expect(bridge.setHoverItem).toHaveBeenCalledTimes(1);
    expect(bridge.setHoverRuntimeItem).toHaveBeenCalledWith('effect-layer');

    const list = host!.querySelector('.canvas-layers-list')!;

    act(() => {
      list.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    });
    expect(bridge.clearHoverItem).toHaveBeenCalled();
  });
});
