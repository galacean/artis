import { COLOR_BODY_FRAGMENTS } from './fragments-colors';
import { COMPONENT_BODY_FRAGMENTS } from './fragments-components';
import { SCENE_BODY_FRAGMENTS } from './fragments-scenes';
import { STYLE_BODY_FRAGMENTS } from './fragments-styles';
import { VARIANT_BODY_FRAGMENTS } from './fragments-variants';
import { selectBodyFragments } from './scorer';
import type {
  DesignMdBodyFragment,
  DesignMdBodyFragmentRenderContext,
  DesignMdBodyFragmentSelectionOptions,
} from './types';

export type {
  DesignMdBodyFragment,
  DesignMdBodyFragmentIndex,
  DesignMdBodyFragmentRenderContext,
  DesignMdBodyFragmentSection,
  DesignMdBodyFragmentSelectionOptions,
} from './types';
export { createBodyFragmentIndex } from './indexer';
export { selectBodyFragments } from './scorer';

/** @hidden */
export const BODY_FRAGMENT_DATASET: DesignMdBodyFragment[] = [
  ...SCENE_BODY_FRAGMENTS,
  ...STYLE_BODY_FRAGMENTS,
  ...VARIANT_BODY_FRAGMENTS,
  ...COLOR_BODY_FRAGMENTS,
  ...COMPONENT_BODY_FRAGMENTS,
];

/** Render the selected content fragment into the design explanation body. */
export function renderSelectedBodyFragments (
  options: DesignMdBodyFragmentSelectionOptions,
): string[] {
  const renderContext = normalizeRenderContext(options);

  return selectBodyFragments(options).map(fragment => fragment.render(renderContext));
}

function normalizeRenderContext (options: DesignMdBodyFragmentSelectionOptions): DesignMdBodyFragmentRenderContext {
  return {
    designTokens: options.designTokens,
    context: options.context,
    match: options.match,
    bodyPreset: options.bodyPreset,
    bodyVariant: options.bodyVariant,
    variationLevel: options.variationLevel,
    componentNames: options.componentNames ?? [],
    stateComponents: options.stateComponents ?? [],
  };
}
