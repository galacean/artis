import { ArtisItemType } from '@galacean/artis';
import type { CardItemSchema } from '@galacean/artis';

import {
  DESIGN_SYSTEM_CARD_EXTENSION_KEYS,
  UI_AGENT_CARD_TYPE,
} from './constants';
import { createDesignSystemSourceExtension } from './design-system-source';
import type { DesignSystemSourceState } from './design-system-source';
import { createUiAgentCardExtension, UI_AGENT_CARD_EXTENSION_KEY } from './agent-protocol';
import type { AgentArtifactMetadata } from './agent-protocol';

export function createDesignSystemCardSchema ({
  id,
  metadata,
  name,
  position,
  requirementId,
  source,
}: {
  id: string;
  metadata: Pick<AgentArtifactMetadata, 'height' | 'width'>;
  name: string;
  position: [number, number];
  requirementId?: string;
  source: DesignSystemSourceState;
}): CardItemSchema {
  return {
    type: ArtisItemType.CARD,
    id,
    name,
    property: {
      cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
      width: metadata.width,
      height: metadata.height,
      position,
    },
    extension: {
      [DESIGN_SYSTEM_CARD_EXTENSION_KEYS.mockKind]: 'design-system-preview',
      ...(requirementId
        ? {
          [UI_AGENT_CARD_EXTENSION_KEY]: createUiAgentCardExtension({
            artifactType: 'design-system',
            id,
            requirementId,
          }),
        }
        : {}),
      ...createDesignSystemSourceExtension(source),
    },
  };
}
