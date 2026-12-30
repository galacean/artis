import { ArtisItemType } from '@galacean/artis';
import type { ArtisBackgroundConfig, ItemSchema } from '@galacean/artis';
import sceneData from './home-canvas-scene.json';
import canvasExample from './home-canvas-example.json';

type SiteTheme = 'light' | 'dark';
type HomeCanvasTextStyleName = 'label' | 'headline' | 'body';
type HomeCanvasColorName = 'accent' | 'primary' | 'body';

type HomeCanvasTextLayout = {
  position: [number, number];
  width: number;
  fontSize: number;
  lineHeight: number;
};

type HomeCanvasTextItem = {
  kind: 'text';
  id: string;
  name: string;
  style: HomeCanvasTextStyleName;
  messageKey: HomeCanvasMessageKey;
};

type HomeCanvasMessageKey = 'homeCanvasKicker' | 'homeHeroCanvasHeadline' | 'homeHeroCanvasDescription';

type HomeCanvasImageItem = {
  kind: 'image';
  id: string;
  name: string;
};

type HomeCanvasEffectItem = {
  id: string;
  name: string;
  previewSize: [number, number];
  contentPosition: [number, number];
  effects: string;
};

type HomeCanvasTextStyle = {
  color: HomeCanvasColorName;
  fontFamily: string;
  fontWeight?: NonNullable<Extract<ItemSchema, { type: ArtisItemType.TEXT }>['property']['fontWeight']>;
  letterSpacing?: number;
};

type HomeCanvasLayout = {
  label: HomeCanvasTextLayout;
  headline: HomeCanvasTextLayout;
  body: HomeCanvasTextLayout;
  image: { position: [number, number]; scale: number };
};

type HomeCanvasScene = {
  layouts: {
    desktop: HomeCanvasLayout;
    compact: HomeCanvasLayout;
  };
  textStyles: Record<HomeCanvasTextStyleName, HomeCanvasTextStyle>;
  items: (HomeCanvasTextItem | HomeCanvasImageItem)[];
  themes: Record<
    SiteTheme,
    {
      background: ArtisBackgroundConfig;
      textColors: Record<HomeCanvasColorName, [number, number, number, number]>;
      effects: HomeCanvasEffectItem[];
    }
  >;
};

export type HomeCanvasMessages = Pick<
  typeof import('../../i18n/messages/en.json'),
  | 'homeCanvasKicker'
  | 'homeHeroCanvasHeadline'
  | 'homeHeroCanvasDescription'
  | 'homeAgentCanvasEditedHeadline'
  | 'homeAgentCanvasEditedDescription'
  | 'homeCanvasAriaLabel'
  | 'homeCanvasStatusLoading'
  | 'homeCanvasStatusError'
  | 'homeLiveStageLabel'
  | 'homeLiveStageInstruction'
  | 'homeCanvasReset'
  | 'homeAgentChatAriaLabel'
  | 'homeAgentChatTitle'
  | 'homeAgentChatStart'
  | 'homeAgentChatStatusIdle'
  | 'homeAgentChatStatusUnderstanding'
  | 'homeAgentChatStatusSuggesting'
  | 'homeAgentChatStatusApplying'
  | 'homeAgentChatStatusApplied'
  | 'homeAgentChatUserRole'
  | 'homeAgentChatUserTitleRequest'
  | 'homeAgentChatAgentTitleSuggestion'
  | 'homeAgentChatUserTitleApproval'
  | 'homeAgentChatUserDescriptionRequest'
  | 'homeAgentChatAgentDescriptionSuggestion'
  | 'homeAgentChatUserDescriptionApproval'
  | 'homeAgentChatUserArtworkRequest'
  | 'homeAgentChatAgentArtworkSuggestion'
  | 'homeAgentChatUserArtworkApproval'
  | 'homeAgentChatUserArtworkTransformRequest'
  | 'homeAgentChatAgentArtworkTransformSuggestion'
  | 'homeAgentChatUserArtworkTransformApproval'
  | 'homeAgentChatAgentApplied'
  | 'homeAgentChatDisclaimer'
  | 'homeAgentTry'
>;

const homeCanvasScene = sceneData as unknown as HomeCanvasScene;

export function getThemeBackground(theme: SiteTheme): ArtisBackgroundConfig {
  return homeCanvasScene.themes[theme].background;
}

export function getThemeEffects(theme: SiteTheme): HomeCanvasEffectItem[] {
  return homeCanvasScene.themes[theme].effects;
}

export function getEffectContentFitScale(previewSize: [number, number], canvasSize: [number, number]): number {
  const [previewWidth, previewHeight] = previewSize;
  const [canvasWidth, canvasHeight] = canvasSize;

  if (previewWidth <= 0 || previewHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) {
    return 1;
  }

  return Math.min(1, previewWidth / previewHeight / (canvasWidth / canvasHeight));
}

export function getEffectContentPositionOffset(
  contentPosition: [number, number],
  canvasSize: [number, number],
): [number, number] {
  return [(contentPosition[0] - 0.5) * canvasSize[0], (contentPosition[1] - 0.5) * canvasSize[1]];
}

export function createHomeItems(
  theme: SiteTheme,
  messages: HomeCanvasMessages,
  activeEffect: HomeCanvasEffectItem,
  canvasSize: [number, number],
): ItemSchema[] {
  const sceneTheme = homeCanvasScene.themes[theme];
  const effect = sceneTheme.effects.find(item => item.id === activeEffect.id) ?? activeEffect;
  const layout = homeCanvasScene.layouts[canvasSize[0] < 560 ? 'compact' : 'desktop'];
  const userItems: ItemSchema[] = homeCanvasScene.items.map((item): ItemSchema => {
    if (item.kind === 'image') {
      const imageLayout = layout.image;

      return {
        id: item.id,
        name: item.name,
        type: ArtisItemType.SPRITE,
        property: {
          image: canvasExample.artwork,
          position: [imageLayout.position[0] * canvasSize[0], imageLayout.position[1] * canvasSize[1]] as [
            number,
            number,
          ],
          scale: [imageLayout.scale, imageLayout.scale],
          sizeMode: 'auto',
        },
      };
    }

    const textLayout = layout[item.style];
    const textStyle = homeCanvasScene.textStyles[item.style];
    const fontScale = canvasSize[0] < 560 ? 1 : Math.min(1, canvasSize[0] / 800);
    const width = canvasSize[0] * textLayout.width;

    return {
      id: item.id,
      name: item.name,
      type: ArtisItemType.TEXT,
      property: {
        position: [textLayout.position[0] * canvasSize[0], textLayout.position[1] * canvasSize[1]] as [number, number],
        width,
        text: messages[item.messageKey],
        fontSize: Math.max(12, Math.round(textLayout.fontSize * fontScale)),
        fontFamily: textStyle.fontFamily,
        lineHeight: Math.max(16, Math.round(textLayout.lineHeight * fontScale)),
        fontWeight: textStyle.fontWeight,
        color: sceneTheme.textColors[textStyle.color],
        letterSpacing: textStyle.letterSpacing ?? 0,
      },
    };
  });

  return [
    {
      id: effect.id,
      // Gizmo 2.11.2 recognizes the effects container by the SDK's default name "动效".
      type: ArtisItemType.EFFECTS,
      visible: true,
      property: {
        position: [canvasSize[0] / 2, canvasSize[1] / 2],
        width: canvasSize[0],
        height: canvasSize[1],
        effects: effect.effects,
        backgroundColor: [0, 0, 0, 0],
        autoFit: false,
      },
    },
    ...userItems,
  ];
}
