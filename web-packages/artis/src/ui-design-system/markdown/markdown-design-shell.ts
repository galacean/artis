import React from 'react';
import { createRoot } from 'react-dom/client';
import type { MarkdownDesignPreset } from './markdown-design-presets';
import { MarkdownDocumentPreview } from './markdown-preview';
import { MarkdownDesignTabsShell } from './markdown-design-tabs-shell';

export type MarkdownDesignState = {
  value: string;
  preset: MarkdownDesignPreset;
  listeners: Set<() => void>;
}

export function createMarkdownDesignState (preset: MarkdownDesignPreset, markdown: string): MarkdownDesignState {
  return {
    value: markdown,
    preset,
    listeners: new Set(),
  };
}

export function createMarkdownDesignShell (state: MarkdownDesignState) {
  return {
    kind: 'dom' as const,
    render: (container: HTMLElement) => {
      const contentContainer = document.createElement('div');

      contentContainer.style.boxSizing = 'border-box';
      contentContainer.style.width = '100%';
      contentContainer.style.minHeight = '500px';
      const root = createRoot(container);

      root.render(React.createElement(MarkdownDesignTabsShell, { state, contentContainer }));

      return {
        contentContainer,
        cleanup: () => {
          root.unmount();
        },
      };
    },
  };
}

export function createMarkdownDesignContent (state: MarkdownDesignState) {
  const mounts = new WeakMap<HTMLElement, {
    root: ReturnType<typeof createRoot>;
    render: () => void;
  }>();

  return {
    kind: 'dom' as const,
    render: (container: HTMLElement) => {
      const root = createRoot(container);
      const render = () => {
        root.render(React.createElement(MarkdownDocumentPreview, { markdown: state.value, preset: state.preset }));
      };

      mounts.set(container, { root, render });
      state.listeners.add(render);
      render();
    },
    cleanup: (container: HTMLElement) => {
      const mount = mounts.get(container);

      if (!mount) {
        return;
      }

      state.listeners.delete(mount.render);
      mount.root.unmount();
      mounts.delete(container);
    },
  };
}
