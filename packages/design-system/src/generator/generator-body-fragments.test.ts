import { describe, expect, it } from 'vitest';

import {
  BODY_FRAGMENT_DATASET,
  createBodyFragmentIndex,
  generateDesignMd,
  matchDesignMdPresets,
  selectBodyFragments,
} from './index';
import type { DesignMdGenerationTokens } from './index';

const designTokens: DesignMdGenerationTokens = {
  name: 'FragmentWorkbench',
  colors: {
    primary: '#3366FF',
    surface: '#FFFFFF',
    'on-surface': '#111827',
    outline: '#E5E7EB',
  },
  defaultFontFamily: 'Inter',
  typography: {
    heading: { fontSize: '32px', fontWeight: 700 },
    body: { fontSize: '16px', fontWeight: 400 },
    label: { fontSize: '14px', fontWeight: 600 },
  },
  rounded: {
    md: '10px',
  },
  spacing: {
    sm: '8px',
    md: '16px',
    lg: '24px',
  },
};

const aiWorkbenchContext = {
  language: 'en' as const,
  productSurface: 'webapp' as const,
  density: 'compact' as const,
  visualTone: 'technical' as const,
  visualMood: 'brutalist, high-contrast, and precise',
  styleInference: 'technical command surface with glassmorphism overlays',
  sceneDescription: 'An AI workbench for prompt evaluation, model monitoring, dataset review, approval queues, and retry flows.',
  coreModules: ['prompt editor', 'model monitor', 'dataset table', 'approval queue'],
};

describe('DESIGN.md body fragment dataset', () => {
  it('indexes fragments by section, scene, and aesthetic tags', () => {
    const index = createBodyFragmentIndex(BODY_FRAGMENT_DATASET);

    expect(index.bySection.get('overview')?.map(fragment => fragment.id)).toContain('scene.ai-workbench.prompt-output-review');
    expect(index.byScene.get('ai-workbench')?.map(fragment => fragment.id)).toEqual(expect.arrayContaining([
      'scene.ai-workbench.prompt-output-review',
      'scene.ai-workbench.dataset-model-states',
    ]));
    expect(index.byAesthetic.get('glassmorphism')?.map(fragment => fragment.id)).toContain('style.glassmorphism.depth');
  });

  it('selects fragments deterministically from scene and style matches', () => {
    const match = matchDesignMdPresets(aiWorkbenchContext);
    const first = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'overview',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'balanced',
      variationLevel: 'medium',
      seed: 'fragment-seed',
      limit: 3,
    });
    const second = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'overview',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'balanced',
      variationLevel: 'medium',
      seed: 'fragment-seed',
      limit: 3,
    });

    expect(first.map(fragment => fragment.id)).toEqual(second.map(fragment => fragment.id));
    expect(first.map(fragment => fragment.id)).toEqual(expect.arrayContaining([
      'scene.ai-workbench.prompt-output-review',
      'scene.ai-workbench.dataset-model-states',
    ]));
  });

  it('does not use scoped fragments from unmatched scenes or product surfaces', () => {
    const match = matchDesignMdPresets(aiWorkbenchContext);
    const overview = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'overview',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'balanced',
      variationLevel: 'high',
      seed: 'scoped-fragment-seed',
      limit: 12,
    }).map(fragment => fragment.id);
    const components = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'components',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'balanced',
      variationLevel: 'high',
      seed: 'scoped-fragment-seed',
      limit: 12,
    }).map(fragment => fragment.id);

    expect(overview).toEqual(expect.arrayContaining([
      'scene.ai-workbench.prompt-output-review',
      'scene.operations.incident-attention',
    ]));
    expect(overview.some(id => id.startsWith('scene.travel.'))).toBe(false);
    expect(overview.some(id => id.startsWith('scene.commerce.'))).toBe(false);
    expect(components.some(id => id.startsWith('components.ecommerce.'))).toBe(false);
  });

  it('prioritizes variant-specific fragments when bodyVariant is provided', () => {
    const match = matchDesignMdPresets(aiWorkbenchContext);
    const brandLed = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'brand-style',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'brand-led',
      variationLevel: 'high',
      seed: 'variant-seed',
      limit: 4,
    });
    const auditLed = selectBodyFragments({
      fragments: BODY_FRAGMENT_DATASET,
      section: 'colors',
      designTokens,
      context: aiWorkbenchContext,
      match,
      bodyPreset: 'full',
      bodyVariant: 'audit-led',
      variationLevel: 'high',
      seed: 'variant-seed',
      limit: 4,
    });

    expect(brandLed.map(fragment => fragment.id)).toContain('variant.brand-led.art-direction');
    expect(auditLed.map(fragment => fragment.id)).toContain('variant.audit.lint-discipline');
  });

  it('composes generated markdown body from indexed scene and style fragments', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'fragment-body',
      context: aiWorkbenchContext,
    });

    expect(result.body).toContain('Scene guidance:');
    expect(result.body).toContain('Prompt and output review');
    expect(result.body).toContain('Dataset and model states');
    expect(result.body).toContain('Style guidance:');
    expect(result.body).toContain('Glass layers should clarify hierarchy');
  });

  it('references executable color tokens from the Colors section', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'compact',
      seed: 'color-token-refs',
      context: aiWorkbenchContext,
    });
    const colorsSection = result.body.split('## Colors')[1]?.split('## Typography')[0] ?? '';

    expect(colorsSection).toContain('`{colors.primary}` (#3366FF)');
    expect(colorsSection).toContain('`{colors.surface}` (#FFFFFF)');
    expect(colorsSection).toContain('`{colors.on-surface}` (#111827)');
    expect(colorsSection).toContain('`{colors.outline}` (#E5E7EB)');
  });

  it('uses bodyVariant and variationLevel to change body composition without changing frontmatter', () => {
    const baseOptions = {
      designTokens,
      bodyPreset: 'full' as const,
      tokenPreset: 'material3' as const,
      seed: 'variant-body',
      context: aiWorkbenchContext,
    };
    const brandLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'brand-led',
      variationLevel: 'high',
    });
    const implementationLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'implementation-led',
      variationLevel: 'high',
    });
    const auditLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'audit-led',
      variationLevel: 'high',
    });

    expect(brandLed.frontmatter).toBe(implementationLed.frontmatter);
    expect(brandLed.body).not.toBe(implementationLed.body);
    expect(brandLed.body).toContain('Brand-led variant');
    expect(implementationLed.body).toContain('Implementation contract');
    expect(auditLed.body).toContain('Audit focus');
  });

  it('renders variant-specific guidance across multiple body sections', () => {
    const baseOptions = {
      designTokens,
      bodyPreset: 'full' as const,
      tokenPreset: 'material3' as const,
      seed: 'variant-body-sections',
      context: aiWorkbenchContext,
      variationLevel: 'high' as const,
    };
    const brandLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'brand-led',
    });
    const implementationLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'implementation-led',
    });
    const auditLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'audit-led',
    });
    const explorationLed = generateDesignMd({
      ...baseOptions,
      bodyVariant: 'exploration-led',
    });

    expect(brandLed.body).toContain('Brand-led palette');
    expect(implementationLed.body).toContain('Implementation-led component plan');
    expect(auditLed.body).toContain('Audit-led component review');
    expect(explorationLed.body).toContain('Exploration layout');
    expect(explorationLed.body).toContain('Layout variation guidance:');
  });
});
