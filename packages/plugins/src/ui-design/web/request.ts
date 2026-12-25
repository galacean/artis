import type { RunTask } from '@galacean/artis-app-protocol';
import type { UIDesignPreferences, UIDesignRequest } from '../protocol.js';
type UIDesignDraft = UIDesignPreferences;

export const DEFAULT_VIEWPORT = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } } as const;

/** Create a normal Agent task with optional design preferences without directly starting a design workflow. */
export function createConversationTask(preferences?: UIDesignPreferences): RunTask {
  return preferences ? {
    kind: 'agent', pluginPreferences: { 'ui-design': {
      output: preferences.output, device: preferences.device,
      ...(preferences.viewport ? { viewport: preferences.viewport } : {}),
      ...(preferences.designSystem ? { designSystem: preferences.designSystem } : {}),
    } },
  } : { kind: 'agent' };
}

/** Set viewport parameters based on the design mockup. Default desktop size is 1440 × 900, and default mobile size is 390 × 844. */
export function createUIDesignRequest (draft: UIDesignDraft): UIDesignRequest {
  return {
    output: draft.output,
    device: draft.device,
    viewport: draft.viewport ?? DEFAULT_VIEWPORT[draft.device],
    ...(draft.designSystem ? { designSystem: draft.designSystem } : {}),
  };
}
