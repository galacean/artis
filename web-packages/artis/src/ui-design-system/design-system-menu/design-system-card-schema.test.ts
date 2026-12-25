import { describe, expect, it } from 'vitest';
import { ArtisItemType } from '@galacean/artis';

import { UI_AGENT_CARD_TYPE } from './constants';
import { DESIGN_SYSTEM_METADATA } from './agent-mock-data';
import { createDefaultDesignSystemSourceState } from './design-system-source';
import { createDesignSystemCardSchema } from './design-system-card-schema';

describe('createDesignSystemCardSchema', () => {
  it('使用 Agent 传输元数据中的 1200x800 创建 DS 卡片', () => {
    const schema = createDesignSystemCardSchema({
      id: 'design-system-card',
      metadata: DESIGN_SYSTEM_METADATA,
      name: 'DesignSystem Preview 卡片',
      position: [560, 420],
      source: createDefaultDesignSystemSourceState(),
    });

    expect(DESIGN_SYSTEM_METADATA).toMatchObject({ width: 1200, height: 800 });
    expect(schema).toMatchObject({
      type: ArtisItemType.CARD,
      property: {
        cardType: UI_AGENT_CARD_TYPE.DESIGN_SYSTEM.type,
        width: 1200,
        height: 800,
        position: [560, 420],
      },
    });
  });

  it('不为 DS 卡片类型写死尺寸', () => {
    const schema = createDesignSystemCardSchema({
      id: 'custom-size-design-system-card',
      metadata: { width: 640, height: 480 },
      name: 'Custom Size DesignSystem Preview 卡片',
      position: [0, 0],
      source: createDefaultDesignSystemSourceState(),
    });

    expect(schema.property).toMatchObject({ width: 640, height: 480 });
  });
});
