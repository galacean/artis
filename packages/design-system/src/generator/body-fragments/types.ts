import type {
  DesignMdBodyVariant,
  DesignMdAestheticArchetype,
  DesignMdGenerationBodyPreset,
  DesignMdGenerationContext,
  DesignMdGenerationDensity,
  DesignMdGenerationProductSurface,
  DesignMdGenerationTokens,
  DesignMdGenerationVisualTone,
  DesignMdPresetMatch,
  DesignMdSceneArchetype,
  DesignMdVariationLevel,
} from '../types';

/** The section for filling in the text of the chapter. */
export type DesignMdBodyFragmentSection =
  | 'brand-style'
  | 'overview'
  | 'colors'
  | 'typography'
  | 'layout'
  | 'depth'
  | 'shapes'
  | 'components'
  | 'dos-donts'
  | 'exploration'

/** When rendering the body text, include the theme and scene information. */
export type DesignMdBodyFragmentRenderContext = {
  designTokens: DesignMdGenerationTokens;
  context: DesignMdGenerationContext;
  match: DesignMdPresetMatch;
  bodyPreset: Exclude<DesignMdGenerationBodyPreset, 'none' | 'auto'>;
  bodyVariant: DesignMdBodyVariant;
  variationLevel: DesignMdVariationLevel;
  componentNames: string[];
  stateComponents: string[];
}

/** Content fragments for composing the design document body. */
export type DesignMdBodyFragment = {
  id: string;
  section: DesignMdBodyFragmentSection;
  surfaces?: DesignMdGenerationProductSurface[];
  scenes?: DesignMdSceneArchetype[];
  aesthetics?: DesignMdAestheticArchetype[];
  tones?: DesignMdGenerationVisualTone[];
  densities?: DesignMdGenerationDensity[];
  bodyPresets?: Exclude<DesignMdGenerationBodyPreset, 'none' | 'auto'>[];
  variants?: DesignMdBodyVariant[];
  variationLevels?: DesignMdVariationLevel[];
  requiredTokens?: string[];
  requiredComponents?: string[];
  weight?: number;
  render: (context: DesignMdBodyFragmentRenderContext) => string;
}

/** Find the index of a text fragment based on a matching condition. */
export type DesignMdBodyFragmentIndex = {
  bySection: Map<DesignMdBodyFragmentSection, DesignMdBodyFragment[]>;
  bySurface: Map<DesignMdGenerationProductSurface, DesignMdBodyFragment[]>;
  byScene: Map<DesignMdSceneArchetype, DesignMdBodyFragment[]>;
  byAesthetic: Map<DesignMdAestheticArchetype, DesignMdBodyFragment[]>;
  byTone: Map<DesignMdGenerationVisualTone, DesignMdBodyFragment[]>;
}

/** Choose a fragment of the text based on product and style. */
export type DesignMdBodyFragmentSelectionOptions = Omit<DesignMdBodyFragmentRenderContext, 'componentNames' | 'stateComponents'> & {
  fragments: DesignMdBodyFragment[];
  section: DesignMdBodyFragmentSection;
  seed: string;
  componentNames?: string[];
  stateComponents?: string[];
  limit?: number;
}
