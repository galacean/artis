import { createRandom } from '../random';
import type {
  DesignMdBodyFragment,
  DesignMdBodyFragmentSelectionOptions,
} from './types';

type ScoredFragment = {
  fragment: DesignMdBodyFragment;
  score: number;
  tieBreak: number;
}

/** Filter the text based on the scenario and style. */
export function selectBodyFragments (options: DesignMdBodyFragmentSelectionOptions): DesignMdBodyFragment[] {
  const limit = options.limit ?? defaultLimit(options.variationLevel);
  const random = createRandom(`${options.seed}:${options.section}`);

  return options.fragments
    .filter(fragment => fragment.section === options.section)
    .filter(fragment => !fragment.bodyPresets || fragment.bodyPresets.includes(options.bodyPreset))
    .filter(fragment => !fragment.variants || fragment.variants.includes(options.bodyVariant))
    .filter(fragment => !fragment.variationLevels || fragment.variationLevels.includes(options.variationLevel))
    .filter(fragment => scopedFragmentMatches(fragment, options))
    .filter(fragment => tokenRequirementsMet(fragment, options))
    .filter(fragment => componentRequirementsMet(fragment, options))
    .map<ScoredFragment>(fragment => ({
      fragment,
      score: scoreBodyFragment(fragment, options),
      tieBreak: random(),
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.tieBreak - b.tieBreak || a.fragment.id.localeCompare(b.fragment.id))
    .slice(0, limit)
    .map(item => item.fragment);
}

function scopedFragmentMatches (
  fragment: DesignMdBodyFragment,
  options: DesignMdBodyFragmentSelectionOptions,
): boolean {
  if (fragment.surfaces && !fragment.surfaces.includes(options.match.productSurface)) {
    return false;
  }
  if (fragment.scenes && !fragment.scenes.some(scene => options.match.sceneArchetypes.includes(scene))) {
    return false;
  }
  if (fragment.aesthetics && !fragment.aesthetics.some(aesthetic => options.match.aestheticArchetypes.includes(aesthetic))) {
    return false;
  }
  if (fragment.tones && !fragment.tones.includes(options.match.visualTone)) {
    return false;
  }
  if (fragment.densities && !fragment.densities.includes(options.match.density)) {
    return false;
  }

  return true;
}

function scoreBodyFragment (
  fragment: DesignMdBodyFragment,
  options: DesignMdBodyFragmentSelectionOptions,
): number {
  let score = fragment.weight ?? 0;

  if (fragment.surfaces?.includes(options.match.productSurface)) {
    score += 10;
  }
  const sceneMatches = fragment.scenes?.filter(scene => options.match.sceneArchetypes.includes(scene)).length ?? 0;

  score += sceneMatches * 14;
  const aestheticMatches = fragment.aesthetics?.filter(aesthetic => options.match.aestheticArchetypes.includes(aesthetic)).length ?? 0;

  score += aestheticMatches * 8;
  if (fragment.tones?.includes(options.match.visualTone)) {
    score += 5;
  }
  if (fragment.densities?.includes(options.match.density)) {
    score += 4;
  }
  if (fragment.variants?.includes(options.bodyVariant)) {
    score += 18;
  }
  if (fragment.variationLevels?.includes(options.variationLevel)) {
    score += 3;
  }
  score += (fragment.requiredTokens?.length ?? 0) ? 6 : 0;
  score += (fragment.requiredComponents?.length ?? 0) ? 6 : 0;
  if (!fragment.surfaces && !fragment.scenes && !fragment.aesthetics && !fragment.tones && !fragment.densities) {
    score += 1;
  }

  return score;
}

function defaultLimit (variationLevel: DesignMdBodyFragmentSelectionOptions['variationLevel']): number {
  if (variationLevel === 'high') {
    return 4;
  }
  if (variationLevel === 'medium') {
    return 3;
  }

  return 2;
}

function tokenRequirementsMet (
  fragment: DesignMdBodyFragment,
  options: DesignMdBodyFragmentSelectionOptions,
): boolean {
  return (fragment.requiredTokens ?? []).every(reference => {
    const [family, token] = reference.split('.');

    if (family === 'colors') {
      return Boolean(options.designTokens.colors[token]);
    }
    if (family === 'typography') {
      return Boolean(options.designTokens.typography[token]);
    }
    if (family === 'spacing') {
      return Boolean(options.designTokens.spacing?.[token]);
    }
    if (family === 'rounded') {
      return Boolean(options.designTokens.rounded?.[token]);
    }

    return false;
  });
}

function componentRequirementsMet (
  fragment: DesignMdBodyFragment,
  options: DesignMdBodyFragmentSelectionOptions,
): boolean {
  const componentNames = options.componentNames ?? [];

  return (fragment.requiredComponents ?? []).every(component => componentNames.includes(component));
}
