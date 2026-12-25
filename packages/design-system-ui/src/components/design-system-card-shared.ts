import type { DesignSystemPreviewTheme } from '../types';

/** Update the preview message for mounted cards. */
export type DesignSystemCardPreviewUpdate = {
  cardId: string;
  markdown?: string;
  theme?: DesignSystemPreviewTheme;
}

/** The event name used to send a preview update when mounting a design system card. */
export const DESIGN_SYSTEM_CARD_PREVIEW_UPDATE =
  'designer:design-system-card-preview-update';

/** Send a theme or document update to the mounted card preview. */
export const dispatchDesignSystemCardPreviewUpdate = (
  update: DesignSystemCardPreviewUpdate,
) => {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<DesignSystemCardPreviewUpdate>(
      DESIGN_SYSTEM_CARD_PREVIEW_UPDATE,
      {
        detail: update,
      },
    ),
  );
};

/** Read the design document text from the specified URL without credentials. */
export async function loadDesignSystemMarkdown (url: string): Promise<string> {
  const response = await fetch(url, { credentials: 'omit' });

  if (!response.ok) {
    throw new Error(`DESIGN.md 获取失败: ${response.status}`);
  }

  return response.text();
}
