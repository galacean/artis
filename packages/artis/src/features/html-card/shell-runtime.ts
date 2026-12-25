import type { CardHTMLContent, CardHTMLShellContent, CardHTMLRenderCleanup } from '../../core';

/**
 * @internal
 * The HTML card shell is mounted.
 */
export type MountedHTMLShell = {
  contentContainer: HTMLElement;
  cleanup?: CardHTMLRenderCleanup;
}

/**
 * @internal
 * Mount the card HTML shell; provide the shell when not available.
 * @param container Host container
 * @param content Content of the card HTML element.
 * @param shell optional shell description
 * @returns Mount the result, including the content container and the cleanup function.
 */
export function mountHTMLShell (container: HTMLElement, content: CardHTMLContent, shell?: CardHTMLShellContent): MountedHTMLShell {
  if (!shell) {
    return { contentContainer: container };
  }

  const result = shell.render(container, {
    content,
  });

  if (result instanceof HTMLElement) {
    return { contentContainer: result };
  }

  return result;
}
