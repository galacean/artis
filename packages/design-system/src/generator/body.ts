import type {
  DesignMdGenerationBodyOptions,
} from './types';
import { auditDesignMdContrast } from './contrast';
import { createNoopContrastRepairResult } from './contrast-repair';
import { stableJson } from './random';
import { matchDesignMdPresets } from './matcher';
import { validateDesignMdGenerationTokens } from './tokens';
import { renderDesignMdBodySections } from './body-sections';

/** Build the design document from tokens and context. */
export function generateDesignMdBody (options: DesignMdGenerationBodyOptions): string {
  const { designTokens } = validateDesignMdGenerationTokens(options.designTokens);
  const context = options.context ?? {};
  const bodyPreset = options.bodyPreset ?? 'auto';

  if (bodyPreset === 'none') {
    return '';
  }
  const renderPreset = bodyPreset === 'auto'
    ? autoBodyPreset(context)
    : bodyPreset;
  const match = matchDesignMdPresets(context);
  const bodyVariant = options.bodyVariant ?? 'balanced';
  const variationLevel = options.variationLevel ?? 'low';
  const contrastAudit = options.contrastAudit ?? auditDesignMdContrast(designTokens);
  const contrastRepair = options.contrastRepair ?? createNoopContrastRepairResult(designTokens, contrastAudit);
  const seed = options.seed ?? stableJson({ designTokens, context, bodyPreset: renderPreset, bodyVariant, variationLevel });

  return renderDesignMdBodySections({
    designTokens,
    context,
    match,
    bodyPreset: renderPreset,
    bodyVariant,
    variationLevel,
    contrastAudit,
    contrastRepair,
    seed,
  });
}

function autoBodyPreset (context: NonNullable<DesignMdGenerationBodyOptions['context']>): 'compact' | 'full' {
  const hasNarrativeOverviewInput = Boolean(
    context.narrativePremise?.trim() ||
    context.experiencePromise?.trim() ||
    context.signatureMoment?.trim() ||
    context.designTension?.trim() ||
    context.contentStrategy?.trim() ||
    context.emotionalArc?.length,
  );

  return hasNarrativeOverviewInput ? 'full' : 'compact';
}
