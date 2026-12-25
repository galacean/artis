import { DEFAULT_DESIGN_SYSTEM_CARD_PHASE, DESIGN_SYSTEM_CARD_PHASES } from '@galacean/design-system';
import type { DesignSystemCardPhase } from '@galacean/design-system';
import { HTML_PROTOTYPE_PATCH_RUNTIME_EVENT } from '@galacean/design-system-ui';

export const UI_AGENT_CARD_TYPE = {
  HTML: {
    type: 'agent.ui.card-html',
    label: 'HTML',
    icon: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*F2wVS7x0MfIAAAAAAQBAAAAgAev-aAQ/original',
  },
  DESIGN_SYSTEM: {
    type: 'agent.ui.card-design-system',
    label: '设计系统',
    icon: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*F2wVS7x0MfIAAAAAAQBAAAAgAev-aAQ/original',
  },
} as const;

export const UI_AGENT_CARD_PHASES = DESIGN_SYSTEM_CARD_PHASES;

export type UIAgentCardPhase = DesignSystemCardPhase

export const DEFAULT_UI_AGENT_CARD_PHASE: UIAgentCardPhase = DEFAULT_DESIGN_SYSTEM_CARD_PHASE;

export const DESIGN_SYSTEM_CARD_EXTENSION_KEYS = {
  source: 'designSystemSource',
  mockKind: 'designSystemMockKind',
  phase: 'uiAgentCardPhase',
  patchRevision: 'uiAgentCardPatchRevision',
  pageId: 'uiAgentCardPageId',
  streamRevision: 'uiAgentCardStreamRevision',
  editMode: 'htmlEditMode',
} as const;

export const STITCH_HTML_PATCH_RUNTIME_EVENT = HTML_PROTOTYPE_PATCH_RUNTIME_EVENT;
export const HTML_PATCH_CARD_ID = 'web-design-system-html-patch-card';
