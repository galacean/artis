export { designChatBlock as pluginChatBlock, visibleDesignBlocks as visibleChatBlocks } from './ui-design/web/chat.js';
export type { DesignBlock as PluginChatBlock } from './ui-design/web/chat.js';
import type { createDesignComposer } from './ui-design/web/composer.js';
import { designActions } from './ui-design/web/actions.js';
import type { DesignActionHost } from './ui-design/web/actions.js';
export type { CanvasAction, CanvasActionContext, CanvasActionProvider, CanvasActionPlacement } from './canvas-actions.js';
import { slides, slidesReader, slideActions } from './slides/index.js';
import { uiDesign } from './ui-design/manifest.js';
import { mediaGeneration } from './media-generation/manifest.js';

export { UIDesignClient } from './ui-design/client.js';
export { uiDesign } from './ui-design/manifest.js';
export { slides, slidesReader } from './slides/index.js';
export { designEvent, decodeDesignEvent } from './ui-design/events.js';
export { mediaGeneration, regenerateMedia } from './media-generation/manifest.js';

/**
 * Provide official plugins, readers, and canvas operations to the web host.
 * Only trusted Web entry points may register UI controls; adding skills, tools, or readers does not automatically add input modes.
 */
export const officialWebPlugins = (design: DesignActionHost, composer: ReturnType<typeof createDesignComposer>) => [
  {
    manifest: uiDesign,
    canvasActions: designActions(design),
    composerModes: [
      { id: uiDesign.id, HomeMode: composer.HomeMode, labelKey: 'composer:taskTypes.uiDesign', icon: 'swatchbook', descriptionKey: 'composer:taskTypes.generateInterfacePrototypeOrVisualDraft', placeholderKey: 'home:homeComposer.describeDesiredInterfaceForExampleLoginPage' },
    ],
    examples: [
      { id: 'example-2', labelKey: 'home:promptExamples.meditationAppLoginPage', taskTypeId: 'ui-design', promptKey: 'home:promptExamples.designLoginPageForMeditationAppWith' },
      { id: 'example-3', labelKey: 'home:promptExamples.saasDataDashboard', taskTypeId: 'ui-design', promptKey: 'home:promptExamples.designSaasDataDashboardHomepageIncludingIndicator' },
      { id: 'example-4', labelKey: 'home:promptExamples.eCommerceProductDetailsPage', taskTypeId: 'ui-design', promptKey: 'home:promptExamples.designECommerceProductDetailsPageIncluding' },
    ],
  },
  {
    manifest: mediaGeneration,
    examples: [
      { id: 'example-0', labelKey: 'home:promptExamples.newSneakersPosterDesignMinimalistStylePromotional', taskTypeId: 'agent', promptKey: 'home:promptExamples.designMinimalistStylePromotionalPosterForNew' },
      { id: 'example-1', labelKey: 'home:promptExamples.unifiedStyleSocialMediaCover', taskTypeId: 'agent', promptKey: 'home:promptExamples.generateThreeSocialMediaCoversWithUnified' },
    ],
  },
  {
    manifest: slides,
    renderers: [slidesReader],
    canvasActions: slideActions,
  },
] as const;
