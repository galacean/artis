import './styles.css';

export {
  DEFAULT_UI_AGENT_CARD_PHASE,
  HTML_PATCH_CARD_ID,
  STITCH_HTML_PATCH_RUNTIME_EVENT,
  UI_AGENT_CARD_TYPE,
  UI_AGENT_CARD_PHASES,
} from './constants';
export type { UIAgentCardPhase } from './constants';
export {
  createDesignSystemDemoCardTypeConfigs,
  getDesignSystemParsedAndTheme,
  isDesignSystemCardItem,
  refreshDesignSystemDemoCards,
  registerDesignSystemDemoCardTypes,
} from './card-types';
export { createDesignSystemMenuItems } from './menu';
export { createDesignSystemCardSchema } from './design-system-card-schema';
export { DESIGN_SYSTEM_DEMO_SCENARIO_GROUPS } from './design-system-demo-actions';
export type { DesignSystemDemoScenario, DesignSystemDemoScenarioGroup } from './design-system-demo-actions';
export { DesignSystemSidePanel } from './side-panel';
export {
  createGoogleStitchHtmlStreamCanonicalInitialDocument,
  createOrdinaryHtmlStreamDebugInitialDocument,
  createRealHtmlStreamDebugInitialDocument,
  createHtmlStreamDebugInitialDocument,
  startDesignSystemPatchMockFlow,
  startHtmlStreamDebugMockFlow,
  startOrdinaryHtmlStreamDebugMockFlow,
  startRealHtmlStreamDebugMockFlow,
  stopDesignSystemPatchMockFlow,
  stopHtmlStreamDebugMockFlow,
} from './patch-flow';
export {
  startInsertDesignAgentHtmlStreamMockFlow,
  startInsertDesignGoogleStitchHtmlStreamMockFlow,
} from './insert-design-flow';
export {
  applyDesignSystemThemeToHtmlCards,
  saveDesignSystemThemeToCard,
} from './theme-application';
export {
  getUiAgentRequirementId,
  UI_AGENT_CARD_EXTENSION_KEY,
  UI_GENERATOR_ARTIFACT_EXTENSION_KEY,
} from './agent-protocol';
