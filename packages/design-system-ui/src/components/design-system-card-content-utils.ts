import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';

import { DesignSystemCardPreview } from './design-system-card-content';
import type { DesignSystemCardPreviewProps } from './design-system-card-content';

/** Send design changes to the context available when a mounted card is used. */
export type DesignSystemCardContentPatchContext = {
  container?: HTMLElement;
}

/** Design system cards should be able to render, update, and release DOM content. */
export type DesignSystemCardDOMContent = {
  kind: 'dom';
  render: (container: HTMLElement) => void;
  cleanup: (container: HTMLElement) => void;
  patch: (patch: unknown, context?: DesignSystemCardContentPatchContext) => boolean | undefined;
}

/** Create documentation, preview settings, and callback when designing system cards. */
export type CreateDesignSystemCardContentOptions = Omit<
  DesignSystemCardPreviewProps,
  'onPatchHandlerChange'
>

function createRootIdentifierPrefix (cardId?: string): string | undefined {
  if (!cardId) {
    return undefined;
  }

  const encodedCardId = Array.from(
    cardId,
    character => character.codePointAt(0)?.toString(16) ?? '',
  ).join('-');

  return `artis-ds-${encodedCardId}-`;
}

/** Create a design system content that can be mounted to an HTML card and cleaned up when the card is removed. */
export function createDesignSystemCardContent (
  options: CreateDesignSystemCardContentOptions = {},
): DesignSystemCardDOMContent {
  const mounts = new WeakMap<
    HTMLElement,
    {
      patch?: (patch: unknown) => boolean;
      root: Root;
    }
  >();

  return {
    kind: 'dom',
    render: (container: HTMLElement) => {
      const identifierPrefix = createRootIdentifierPrefix(options.cardId);
      const root = identifierPrefix
        ? createRoot(container, { identifierPrefix })
        : createRoot(container);
      const mount = { root } as {
        patch?: (patch: unknown) => boolean;
        root: Root;
      };

      mounts.set(container, mount);
      root.render(
        createElement(DesignSystemCardPreview, {
          ...options,
          onPatchHandlerChange: handler => {
            mount.patch = handler;
          },
        }),
      );
    },
    cleanup: (container: HTMLElement) => {
      const mount = mounts.get(container);

      if (!mount) {
        return;
      }
      mount.root.unmount();
      mounts.delete(container);
    },
    patch: (patch: unknown, context?: DesignSystemCardContentPatchContext) => {
      const container = context?.container;

      if (!container) {
        return false;
      }

      return mounts.get(container)?.patch?.(patch) === true;
    },
  };
}
