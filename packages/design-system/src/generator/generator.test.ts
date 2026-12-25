import { describe, expect, it } from 'vitest';
import { lint } from '@google/design.md/linter';

import {
  enrichDesignMdGenerationTokens,
  generateDesignMdFromDefinition,
  generateDesignMd,
  generateDesignMdBody,
  generateDesignMdFrontmatter,
  matchDesignMdPresets,
  validateDesignMdGenerationTokens,
  auditDesignMdContrast,
  repairDesignMdContrast,
} from './index';
import type { DesignMdGenerationTokens } from './index';

const designTokens: DesignMdGenerationTokens = {
  name: 'OpsBoard',
  description: 'Operational dashboard visual system',
  colorTheme: 'tonalSpot',
  colors: {
    primary: '#3366FF',
    surface: '#FFFFFF',
    'surface-muted': '#F8FAFC',
    'on-surface': '#111827',
    'on-surface-muted': '#4B5563',
    outline: '#E5E7EB',
  },
  defaultFontFamily: 'Inter',
  typography: {
    heading: { fontSize: '32px', fontWeight: 700, lineHeight: 1.2 },
    body: { fontSize: '16px', fontWeight: 400, letterSpacing: '0px' },
    label: { fontSize: '14px', fontWeight: 600, lineHeight: 1.2 },
  },
  rounded: {
    sm: '4px',
    md: '10px',
  },
  spacing: {
    sm: '8px',
    md: '16px',
    lg: '24px',
  },
  components: {
    button: {
      backgroundColor: '{colors.primary}',
      typography: '{typography.label}',
      rounded: '{rounded.md}',
      padding: '{spacing.md}',
    },
    card: {
      backgroundColor: '{colors.surface}',
      textColor: '{colors.on-surface}',
      rounded: '{rounded.md}',
      padding: '{spacing.lg}',
    },
  },
};

function wordCount (value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

describe('DESIGN.md generator', () => {
  it('compiles one canonical design-system definition into DESIGN.md tokens and context', () => {
    const result = generateDesignMdFromDefinition({
      definition: {
        name: 'Travel Journal',
        description: 'A warm mobile travel guide for discovering local culture.',
        colors: {
          strategy: 'fidelity',
          primary: '#C9362B',
          background: '#FFFDF8',
          surface: '#FFFFFF',
          onBackground: '#241F1B',
          onSurface: '#241F1B',
        },
        typography: {
          tone: 'warm',
          expression: 'distinctive',
          reading: 'long-form',
          familyPreference: 'serif',
        },
        cornerRadius: 'rounded',
        density: 'comfortable',
        productSurface: 'mobile-app',
        visualDirection: {
          tone: 'editorial',
          material: 'Layered paper-like surfaces with restrained borders.',
          imagery: 'Documentary destination photography with natural light.',
          keywords: ['editorial', 'cultural', 'warm'],
          avoid: ['device mockups'],
        },
        coreModules: ['destination hero', 'seasonal guide'],
      },
      context: {
        language: 'zh-CN',
        device: 'mobile',
      },
    });

    expect(result.definition.cornerRadius).toBe('rounded');
    expect(result.context).toEqual({ language: 'zh-CN', device: 'mobile' });
    expect(result.generationContext).toMatchObject({
      device: 'mobile',
      productSurface: 'mobile-app',
      density: 'comfortable',
      visualTone: 'editorial',
      materialLanguage: 'Layered paper-like surfaces with restrained borders.',
      imageryStyle: 'Documentary destination photography with natural light.',
      coreModules: ['destination hero', 'seasonal guide'],
    });
    expect(result.designTokens.colorTheme).toBe('fidelity');
    expect(result.designTokens.colors.primary).toBe('#C9362B');
    expect(result.designTokens.colors.background).toBe('#FFFDF8');
    expect(result.designTokens.rounded).toMatchObject({
      sm: '4px',
      md: '8px',
      lg: '12px',
      xl: '16px',
    });
    expect(result.designTokens.spacing).toEqual({
      xs: '4px',
      sm: '8px',
      md: '16px',
      lg: '24px',
      xl: '32px',
    });
    expect(result.designTokens.defaultFontFamily).toContain('Noto Serif SC');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('validates design tokens and emits frontmatter', () => {
    const result = validateDesignMdGenerationTokens({
      ...designTokens,
      colors: {
        ...designTokens.colors,
        primary: '#36F',
      },
    });

    expect(result.designTokens.colors.primary).toBe('#3366FF');
    expect(result.warnings).toEqual([]);

    const frontmatter = generateDesignMdFrontmatter(result.designTokens);

    expect(frontmatter).toContain('version: "alpha"');
    expect(frontmatter).toContain('name: "OpsBoard"');
    expect(frontmatter).not.toContain('colorTheme:');
    expect(frontmatter).toContain('primary: "#3366FF"');
    expect(frontmatter).toContain('fontFamily: "Inter"');
    expect(frontmatter).toContain('backgroundColor: "{colors.primary}"');
    expect(frontmatter.trimEnd()).toMatch(/---$/);
    expect(frontmatter).not.toContain('\n## ');
  });

  it('normalizes official lint-sensitive dimension values before emitting DESIGN.md', () => {
    const lintSensitiveTokens = {
      ...designTokens,
      typography: {
        ...designTokens.typography,
        body: {
          ...designTokens.typography.body,
          fontSize: '16',
          letterSpacing: '0',
        },
        caption: {
          fontFamily: 'Inter',
          fontSize: 14,
          fontWeight: 500,
          letterSpacing: 0,
          lineHeight: '1.2',
        },
      },
      rounded: {
        ...designTokens.rounded,
        none: '0',
        pill: 999,
      },
      spacing: {
        ...designTokens.spacing,
        none: 0,
        xl: '32',
      },
      components: {
        ...designTokens.components,
        panel: {
          backgroundColor: '{colors.surface}',
          textColor: '{colors.on-surface}',
          typography: '{typography.body}',
          rounded: '0',
          padding: 16,
          width: '320',
          height: 48,
        },
      },
    } as unknown as DesignMdGenerationTokens;

    const result = generateDesignMd({
      designTokens: lintSensitiveTokens,
      seed: 'lint-sensitive-dimensions',
    });

    expect(result.frontmatter).toContain('fontSize: "16px"');
    expect(result.frontmatter).toContain('fontSize: "14px"');
    expect(result.frontmatter).toContain('letterSpacing: "0px"');
    expect(result.frontmatter).not.toContain('letterSpacing: "0"');
    expect(result.frontmatter).toContain('none: "0px"');
    expect(result.frontmatter).toContain('pill: "999px"');
    expect(result.frontmatter).toContain('xl: "32px"');
    expect(result.frontmatter).toContain('padding: "16px"');
    expect(result.frontmatter).toContain('width: "320px"');
    expect(result.frontmatter).toContain('height: "48px"');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('drops unsupported component sub-tokens before emitting frontmatter', () => {
    const result = validateDesignMdGenerationTokens({
      ...designTokens,
      components: {
        ...designTokens.components,
        card: {
          ...designTokens.components?.card,
          border: '1px solid {colors.outline}',
          shadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
        },
      },
    });

    expect(result.warnings).toEqual([
      expect.stringContaining('components.card.border: unknown sub-token key'),
      expect.stringContaining('components.card.shadow: unknown sub-token key'),
    ]);
    expect(result.designTokens.components?.card?.border).toBeUndefined();
    expect(result.designTokens.components?.card?.shadow).toBeUndefined();

    const frontmatter = generateDesignMdFrontmatter(result.designTokens);

    expect(frontmatter).not.toContain('    border:');
    expect(frontmatter).not.toContain('    shadow:');
  });

  it('generates a complete DESIGN.md by default', () => {
    const result = generateDesignMd({
      designTokens,
      seed: 'default-complete-design-md',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        intent: 'Generate an operations dashboard for incident triage.',
        audience: 'support operators',
        businessGoal: 'reduce time to detect and resolve incidents',
      },
    });

    expect(result.frontmatter).toContain('name: "OpsBoard"');
    expect(result.body).toContain('# OpsBoard');
    expect(result.body).toContain('## Overview');
    expect(result.designMd).toContain('\n\n# OpsBoard');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('auto-selects a full body when narrative overview inputs are provided', () => {
    const result = generateDesignMd({
      designTokens,
      seed: 'default-narrative-overview',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        narrativePremise: 'A concise command surface for support operators.',
        experiencePromise: 'make incident triage feel clear and reversible',
        signatureMoment: 'the operator sees ownership, risk, and rollback in one scan',
      },
    });

    expect(result.body).toContain('Experience brief:');
    expect(result.body).toContain('Narrative premise: A concise command surface for support operators.');
    expect(result.body).toContain('Experience promise: make incident triage feel clear and reversible.');
    expect(result.body).toContain('Signature moment: the operator sees ownership, risk, and rollback in one scan.');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('generates a compact markdown body from design tokens and intent context', () => {
    const body = generateDesignMdBody({
      designTokens,
      bodyPreset: 'compact',
      seed: 'ops-dashboard-v1',
      context: {
        language: 'en',
        device: 'desktop',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        intent: 'Generate an operations dashboard for incident triage.',
        audience: 'support operators',
        businessGoal: 'reduce time to detect and resolve incidents',
        coreModules: ['metric cards', 'filter bar', 'data table'],
      },
    });

    expect(body).toContain('# OpsBoard');
    expect(body).toContain('## Overview');
    expect(body).toContain('## Colors');
    expect(body).toContain('## Typography');
    expect(body).toContain('## Layout');
    expect(body).toContain('## Elevation & Depth');
    expect(body).toContain('## Shapes');
    expect(body).toContain('## Components');
    expect(body).toContain('## Do\'s and Don\'ts');
    expect(body).toContain('Data tables');
    expect(body).toContain('Metric cards');
  });

  it('audits WCAG 2.1 AA contrast for component color token pairs', () => {
    const result = auditDesignMdContrast({
      ...designTokens,
      colors: {
        primary: '#FFFFFF',
        surface: '#FFFFFF',
        'on-surface': '#111827',
        outline: '#E5E7EB',
      },
      components: {
        weakButton: {
          backgroundColor: '{colors.primary}',
          textColor: '{colors.surface}',
          typography: '{typography.label}',
          rounded: '{rounded.md}',
          padding: '{spacing.md}',
        },
        readableCard: {
          backgroundColor: '{colors.surface}',
          textColor: '{colors.on-surface}',
          typography: '{typography.body}',
          rounded: '{rounded.md}',
          padding: '{spacing.lg}',
        },
      },
    });

    expect(result.summary.checked).toBe(2);
    expect(result.summary.failed).toBe(1);
    expect(result.pairs.find(pair => pair.componentName === 'weakButton')).toMatchObject({
      pass: false,
      minimumRatio: 4.5,
      backgroundColor: '#FFFFFF',
      textColor: '#FFFFFF',
    });
  });

  it('returns contrast warnings and renders a full body contrast audit summary', () => {
    const result = generateDesignMd({
      designTokens: {
        ...designTokens,
        colors: {
          ...designTokens.colors,
          primary: '#FFFFFF',
          'on-primary': '#FFFFFF',
        },
        components: {
          weakButton: {
            backgroundColor: '{colors.primary}',
            textColor: '{colors.on-primary}',
            typography: '{typography.label}',
            rounded: '{rounded.md}',
            padding: '{spacing.md}',
          },
        },
      },
      source: 'user',
      bodyPreset: 'full',
      seed: 'contrast-audit-body',
      context: {
        language: 'en',
        productSurface: 'dashboard',
      },
    });

    expect(result.contrastAudit.summary.failed).toBe(1);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.stringContaining('wcag.contrast.components.weakButton'),
    ]));
    expect(result.body).toContain('Contrast audit:');
    expect(result.body).toContain('weakButton');
    expect(result.body).toContain('WCAG 2.1 AA');
  });

  it('returns contrast warnings when contrastPolicy is audit', () => {
    const result = generateDesignMd({
      designTokens: {
        ...designTokens,
        colors: {
          ...designTokens.colors,
          primary: '#FFFFFF',
          'on-primary': '#FFFFFF',
        },
        components: {
          weakButton: {
            backgroundColor: '{colors.primary}',
            textColor: '{colors.on-primary}',
            typography: '{typography.label}',
            rounded: '{rounded.md}',
            padding: '{spacing.md}',
          },
        },
      },
      bodyPreset: 'full',
      contrastPolicy: 'audit',
      seed: 'contrast-policy-audit',
      context: {
        language: 'en',
        productSurface: 'dashboard',
      },
    });

    expect(result.contrastAudit.summary.failed).toBe(1);
    expect(result.warnings).toEqual(expect.arrayContaining([
      expect.stringContaining('wcag.contrast.components.weakButton'),
    ]));
  });

  it('repairs weak component contrast by changing component text tokens first', () => {
    const result = repairDesignMdContrast({
      ...designTokens,
      colors: {
        primary: '#FFFFFF',
        'on-primary': '#FFFFFF',
        surface: '#FFFFFF',
        'on-surface': '#111827',
        outline: '#E5E7EB',
      },
      components: {
        weakButton: {
          backgroundColor: '{colors.primary}',
          textColor: '{colors.on-primary}',
          typography: '{typography.label}',
          rounded: '{rounded.md}',
          padding: '{spacing.md}',
        },
      },
    });

    expect(result.applied).toBe(true);
    expect(result.designTokens.colors.primary).toBe('#FFFFFF');
    expect(result.designTokens.components?.weakButton?.textColor).toBe('{colors.on-surface}');
    expect(result.auditAfter.summary.failed).toBe(0);
    expect(result.changes).toEqual([
      expect.objectContaining({
        componentName: 'weakButton',
        property: 'textColor',
        from: '{colors.on-primary}',
        to: '{colors.on-surface}',
      }),
    ]);
  });

  it('uses repaired design tokens when generateDesignMd contrastPolicy is repair', () => {
    const result = generateDesignMd({
      designTokens: {
        ...designTokens,
        colors: {
          primary: '#FFFFFF',
          'on-primary': '#FFFFFF',
          surface: '#FFFFFF',
          'on-surface': '#111827',
          outline: '#E5E7EB',
        },
        components: {
          weakButton: {
            backgroundColor: '{colors.primary}',
            textColor: '{colors.on-primary}',
            typography: '{typography.label}',
            rounded: '{rounded.md}',
            padding: '{spacing.md}',
          },
        },
      },
      bodyPreset: 'full',
      contrastPolicy: 'repair',
      seed: 'contrast-repair-body',
      context: {
        language: 'en',
        productSurface: 'dashboard',
      },
    });

    expect(result.designTokens.components?.weakButton?.textColor).toBe('{colors.on-surface}');
    expect(result.frontmatter).toContain('textColor: "{colors.on-surface}"');
    expect(result.contrastAudit.summary.failed).toBe(0);
    expect(result.contrastRepair.applied).toBe(true);
    expect(result.warnings.some(warning => warning.includes('wcag.contrast.components.weakButton'))).toBe(false);
    expect(result.body).toContain('Contrast repair:');
    expect(result.body).toContain('weakButton');
  });

  it('matches ecommerce presets from explicit categories and prose', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'webapp',
      presetCategories: ['ecommerce'],
      intent: 'Create a product detail page with variants, discounts, cart, checkout, and shipping states.',
      coreModules: ['product card', 'variant selector', 'cart summary'],
    });

    expect(match.productSurface).toBe('ecommerce');
    expect(match.categories).toContain('ecommerce');
    expect(match.componentPresets).toEqual(expect.arrayContaining(['product-card', 'variant-selector', 'cart']));
  });

  it('returns match diagnostics and aesthetic archetypes from prose', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'webapp',
      visualMood: 'cinematic, crystalline, and calm',
      styleInference: 'glassmorphism with naturalist restraint',
      sceneDescription: 'A glacial canyon interface for luxury adventure planning with translucent panels.',
      intent: 'Create a premium workspace that feels precise and immersive.',
    });

    expect(match.surfaceScores.webapp).toBeGreaterThan(0);
    expect(match.matchReasons).toEqual(expect.arrayContaining([
      'explicit productSurface:webapp',
      'aesthetic:cinematic',
      'aesthetic:glassmorphism',
      'aesthetic:naturalist',
    ]));
    expect(match.aestheticArchetypes).toEqual(expect.arrayContaining([
      'cinematic',
      'glassmorphism',
      'naturalist',
    ]));
  });

  it('detects scene archetypes and broader style directions from prose', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'webapp',
      visualMood: 'brutalist, high-contrast, and precise',
      styleInference: 'technical command surface with glassmorphism overlays',
      sceneDescription: 'An AI workbench for prompt evaluation, model monitoring, dataset review, approval queues, and retry flows.',
      intent: 'Help model operators compare outputs and approve production changes.',
      coreModules: ['prompt editor', 'model monitor', 'dataset table', 'approval queue'],
    });

    expect(match.sceneArchetypes).toEqual(expect.arrayContaining([
      'ai-workbench',
      'operations-command-center',
    ]));
    expect(match.aestheticArchetypes).toEqual(expect.arrayContaining([
      'brutalist',
      'high-contrast',
      'technical',
      'glassmorphism',
    ]));
    expect(match.matchReasons).toEqual(expect.arrayContaining([
      'scene:ai-workbench',
      'scene:operations-command-center',
      'aesthetic:brutalist',
      'aesthetic:high-contrast',
    ]));
  });

  it('uses agent atmosphere and journey inputs to match richer scene and style variants', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'webapp',
      atmosphere: 'night-shift control room with quiet urgency',
      emotionalTone: 'anxious but controlled, high confidence after every dispatch',
      scenario: 'A logistics tracking wall for route exceptions, warehouse handoff, courier ETA, and delayed shipment recovery.',
      userJourney: ['scan delayed routes', 'assign warehouse handoff', 'notify courier', 'confirm recovered shipment'],
      interactionRhythm: 'urgent',
      compositionPattern: 'dashboard-grid',
      materialLanguage: 'industrial glass over precise operational panels',
      imageryStyle: 'map tiles, vehicle traces, and route checkpoints',
      styleKeywords: ['industrial', 'ambient', 'trustworthy'],
    });

    expect(match.sceneArchetypes).toEqual(expect.arrayContaining([
      'logistics-tracking',
      'operations-command-center',
    ]));
    expect(match.aestheticArchetypes).toEqual(expect.arrayContaining([
      'industrial',
      'ambient',
      'trustworthy',
    ]));
    expect(match.matchReasons).toEqual(expect.arrayContaining([
      'scene:logistics-tracking',
      'aesthetic:industrial',
      'aesthetic:ambient',
      'aesthetic:trustworthy',
    ]));
  });

  it('uses narrative overview prose to match scene and style variants', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'webapp',
      narrativePremise: 'A clinical case report workspace where specialists compare SOAP notes, patient evidence, and care-plan deltas.',
      experiencePromise: 'make high-risk medical review feel humane, traceable, and calm.',
      signatureMoment: 'the reviewer opens the patient evidence trail, confirms a diagnosis change, and assigns the follow-up owner.',
      designTension: 'clinical authority versus human warmth.',
      contentStrategy: 'lead with the patient finding, then show source confidence and next actions.',
      emotionalArc: ['arrive with uncertainty', 'orient around evidence', 'leave with a clear next action'],
    });

    expect(match.sceneArchetypes).toEqual(expect.arrayContaining([
      'clinical-case-report',
    ]));
    expect(match.aestheticArchetypes).toEqual(expect.arrayContaining([
      'trustworthy',
      'warm',
    ]));
    expect(match.matchReasons).toEqual(expect.arrayContaining([
      'scene:clinical-case-report',
      'aesthetic:trustworthy',
      'aesthetic:warm',
    ]));
  });

  it('does not match scene keywords inside unrelated compound words', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'dashboard',
      visualTone: 'technical',
      sceneDescription: 'An AI operations command center with SLA heatmap panels, model health metric cards, prompt review, and approval queues.',
      coreModules: ['SLA heatmap', 'model health cards', 'prompt editor', 'approval queue'],
    });

    expect(match.sceneArchetypes).toEqual(expect.arrayContaining([
      'operations-command-center',
      'ai-workbench',
    ]));
    expect(match.sceneArchetypes).not.toContain('travel-planning');
    expect(match.sceneArchetypes).not.toContain('wellness-coaching');
  });

  it('keeps preset matches selective and normalizes prose-like module names', () => {
    const match = matchDesignMdPresets({
      language: 'en',
      productSurface: 'dashboard',
      presetCategories: ['dashboard', 'data-heavy', 'ai-workbench', 'operations-command-center'],
      visualMood: 'precise, high-contrast, glassmorphism-touched, data-dense, institutional, and calm under pressure',
      styleInference: 'technical command center with industrial glass panels and trustworthy audit behavior',
      scenario: 'Operators triage model incidents, approval risk, and SLA breaches in a night-shift operations floor.',
      styleKeywords: ['industrial', 'ambient', 'trustworthy', 'technical'],
      avoidStyleDirections: ['do not introduce neon gaming or wellness styling'],
      coreModules: ['SLA heatmap', 'risk drilldown panel', 'audit log drawer', 'empty, loading, warning, and critical states'],
    });

    expect(match.aestheticArchetypes.length).toBeLessThanOrEqual(6);
    expect(match.aestheticArchetypes).toEqual(expect.arrayContaining([
      'high-contrast',
      'technical',
      'glassmorphism',
      'industrial',
      'trustworthy',
    ]));
    expect(match.aestheticArchetypes).not.toContain('neon-gaming');
    expect(match.aestheticArchetypes).not.toContain('wellness');
    expect(match.componentPresets).toContain('empty-loading-warning-critical-states');
    expect(match.componentPresets).not.toContain('empty,-loading,-warning,-and-critical-states');
  });

  it('generates deterministic full DESIGN.md output for the same seed', () => {
    const options = {
      designTokens,
      bodyPreset: 'compact' as const,
      seed: 'same-seed',
      context: {
        language: 'en' as const,
        productSurface: 'dashboard' as const,
        explorationIntensity: 'medium' as const,
        intent: 'Generate an operations dashboard.',
      },
    };

    const first = generateDesignMd(options);
    const second = generateDesignMd(options);
    const differentSeed = generateDesignMd({ ...options, seed: 'different-seed' });

    expect(first.designMd).toBe(second.designMd);
    expect(first.frontmatter).toBe(second.frontmatter);
    expect(first.body).toBe(second.body);
    expect(first.designMd).not.toBe(differentSeed.designMd);
    expect(first.frontmatter).toBe(differentSeed.frontmatter);
    expect(first.body).not.toBe(differentSeed.body);
  });

  it('keeps bodyPreset none compatible with frontmatter-only output', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'none',
      context: {
        language: 'en',
        productSurface: 'dashboard',
      },
    });

    expect(result.body).toBe('');
    expect(result.designMd).toBe(`${result.frontmatter}\n`);
    expect(result.designMd).not.toContain('\n## ');
    expect(result.frontmatter).not.toContain('primary-container');
    expect(result.frontmatter).not.toContain('button-primary-hover');
  });

  it('keeps token enrichment opt-in for minimal frontmatter output', () => {
    const enriched = enrichDesignMdGenerationTokens(designTokens, { tokenPreset: 'none' });

    expect(enriched.designTokens).toEqual(validateDesignMdGenerationTokens(designTokens).designTokens);
    expect(enriched.warnings).toEqual([]);
  });

  it('resolves role fonts from typographyProfile without replacing explicit role fonts', () => {
    const profiled = enrichDesignMdGenerationTokens({
      ...designTokens,
      typographyProfile: {
        tone: 'vintage',
        expression: 'balanced',
        reading: 'long-form',
        familyPreference: 'serif',
        language: 'zh-CN',
      },
    }, { tokenPreset: 'none' });
    const overridden = enrichDesignMdGenerationTokens({
      ...designTokens,
      typographyProfile: {
        tone: 'vintage',
        expression: 'balanced',
        reading: 'long-form',
        familyPreference: 'serif',
        language: 'zh-CN',
      },
      typography: {
        ...designTokens.typography,
        body: { ...designTokens.typography.body, fontFamily: 'Brand Body, sans-serif' },
      },
    }, { tokenPreset: 'none' });

    expect(profiled.designTokens.defaultFontFamily).toContain('Noto Serif SC');
    expect(profiled.designTokens.typography.heading.fontFamily).toContain('Noto Serif SC');
    expect(overridden.designTokens.typography.body.fontFamily).toBe('Brand Body, sans-serif');
  });

  it('uses colorTheme when expanding the seed into Material roles', () => {
    const fidelity = enrichDesignMdGenerationTokens(
      { ...designTokens, colorTheme: 'fidelity' },
      { tokenPreset: 'material3' },
    );
    const expressive = enrichDesignMdGenerationTokens(
      { ...designTokens, colorTheme: 'expressive' },
      { tokenPreset: 'material3' },
    );

    expect(fidelity.designTokens.colorTheme).toBe('fidelity');
    expect(expressive.designTokens.colorTheme).toBe('expressive');
    expect(fidelity.designTokens.colors.secondary).not.toBe(expressive.designTokens.colors.secondary);
  });

  it('enriches material3 tokens with component states and typography references', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'material-enrichment',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        intent: 'Generate an operations dashboard for incident triage.',
        coreModules: ['metric cards', 'filter bar', 'data table'],
      },
    });

    expect(Object.keys(result.designTokens.colors).length).toBeGreaterThanOrEqual(49);
    expect(result.designTokens.colors['primary-container']).toMatch(/^#[0-9A-F]{6}$/);
    expect(result.designTokens.colors['surface-container-high']).toMatch(/^#[0-9A-F]{6}$/);
    expect(result.designTokens.colors['surface-tint']).toMatch(/^#[0-9A-F]{6}$/);
    expect(result.designTokens.colors['on-primary-fixed']).toMatch(/^#[0-9A-F]{6}$/);
    expect(result.designTokens.colors.primary).toBe('#3366FF');

    expect(result.designTokens.components?.['button-primary']).toMatchObject({
      backgroundColor: '{colors.primary}',
      textColor: '{colors.on-primary}',
      typography: '{typography.label}',
      rounded: '{rounded.md}',
      padding: '{spacing.md}',
    });
    expect(result.designTokens.components?.['button-primary-hover']?.backgroundColor).toBe('{colors.primary-container}');
    expect(result.designTokens.components?.['button-primary-disabled']).toMatchObject({
      backgroundColor: '{colors.surface-container-highest}',
      textColor: '{colors.on-surface-variant}',
      typography: '{typography.label}',
    });
    expect(result.designTokens.components?.input).toMatchObject({
      backgroundColor: '{colors.surface}',
      textColor: '{colors.on-surface}',
      typography: '{typography.body}',
    });

    expect(result.frontmatter).toContain('primary-container:');
    expect(result.frontmatter).toContain('button-primary-hover:');
    expect(result.body).toContain('Brand & Style');
    expect(result.body).toContain('button-primary-hover');

    const report = lint(result.designMd);

    expect(report.summary.errors).toBe(0);
    expect(report.summary.warnings).toBe(0);
  });

  it('renders full body with richer section renderers than compact body', () => {
    const context = {
      language: 'en' as const,
      productSurface: 'dashboard' as const,
      density: 'compact' as const,
      visualTone: 'technical' as const,
      visualMood: 'precise, alert, and operational',
      intent: 'Generate an operations dashboard for incident triage.',
      audience: 'support operators',
      businessGoal: 'reduce time to detect and resolve incidents',
      coreModules: ['metric cards', 'filter bar', 'data table'],
    };
    const compact = generateDesignMd({ designTokens, bodyPreset: 'compact', seed: 'body-depth', context });
    const full = generateDesignMd({ designTokens, bodyPreset: 'full', tokenPreset: 'material3', seed: 'body-depth', context });

    expect(full.body).toContain('## Brand & Style');
    expect(full.body).toContain('Design principles:');
    expect(full.body).toContain('Component state matrix:');
    expect(full.body).toContain('button-primary-hover');
    expect(full.body).toContain('button-primary-disabled');
    expect(full.body).toContain('table-row-selected');
    expect(full.body).toContain('Sorting and filtering');
    expect(full.body).toContain('Empty, loading, and error');
    expect(wordCount(full.body)).toBeGreaterThan(wordCount(compact.body) + 180);
  });

  it('renders ecommerce full body with commerce-specific state guidance', () => {
    const result = generateDesignMd({
      designTokens: {
        ...designTokens,
        name: 'Sakura Market',
        description: 'Artisan commerce design system',
      },
      bodyPreset: 'full',
      tokenPreset: 'semantic',
      seed: 'commerce-body-depth',
      context: {
        language: 'en',
        productSurface: 'ecommerce',
        density: 'comfortable',
        visualTone: 'warm',
        visualMood: 'gentle, tactile, and crafted',
        intent: 'Create a marketplace for handcrafted goods with product cards, variants, cart, and checkout.',
        audience: 'thoughtful shoppers',
        businessGoal: 'make browsing calm while keeping purchase intent clear',
        coreModules: ['product cards', 'variant selector', 'price block', 'cart summary'],
      },
    });

    expect(result.body).toContain('Product cards');
    expect(result.body).toContain('Variant selectors');
    expect(result.body).toContain('Inventory, shipping, and fees');
    expect(result.body).toContain('Cart and checkout');
    expect(result.body).toContain('Do keep product imagery, price, variant choice, and purchase CTA easy to compare.');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('renders scene-specific full body guidance for AI workbench and travel planning', () => {
    const aiWorkbench = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'scene-ai-workbench',
      context: {
        language: 'en',
        productSurface: 'webapp',
        density: 'compact',
        visualTone: 'technical',
        visualMood: 'brutalist, high-contrast, and precise',
        styleInference: 'technical command surface with glassmorphism overlays',
        sceneDescription: 'An AI workbench for prompt evaluation, model monitoring, dataset review, approval queues, and retry flows.',
        coreModules: ['prompt editor', 'model monitor', 'dataset table', 'approval queue'],
      },
    });
    const travelPlanner = generateDesignMd({
      designTokens: {
        ...designTokens,
        name: 'Sandstone Travel',
      },
      bodyPreset: 'full',
      tokenPreset: 'semantic',
      seed: 'scene-travel-planning',
      context: {
        language: 'en',
        productSurface: 'webapp',
        density: 'comfortable',
        visualTone: 'warm',
        visualMood: 'sun-washed, editorial, and adventurous',
        sceneDescription: 'A travel planning workspace for itinerary building, destination cards, booking confidence, maps, and saved trips.',
        coreModules: ['itinerary builder', 'destination cards', 'booking panel', 'saved trips'],
      },
    });

    expect(aiWorkbench.body).toContain('Scene guidance:');
    expect(aiWorkbench.body).toContain('Prompt and output review');
    expect(aiWorkbench.body).toContain('Dataset and model states');
    expect(aiWorkbench.body).toContain('Style directions: brutalist, high-contrast, technical, glassmorphism');
    expect(lint(aiWorkbench.designMd).summary.errors).toBe(0);

    expect(travelPlanner.body).toContain('Scene guidance:');
    expect(travelPlanner.body).toContain('Itinerary planning');
    expect(travelPlanner.body).toContain('Destination confidence');
    expect(travelPlanner.body).toContain('Saved trips');
    expect(lint(travelPlanner.designMd).summary.errors).toBe(0);
  });

  it('detects open-design-inspired presentation, finance, and healthcare scenes without mixing unrelated fragments', () => {
    const pitchDeck = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-pitch-deck',
      context: {
        language: 'en',
        productSurface: 'content',
        visualTone: 'premium',
        density: 'comfortable',
        intent: 'Create an investor pitch deck for a seed round with market sizing, traction, financial model, ask, and appendix.',
        audience: 'founders and venture investors',
        businessGoal: 'make the investment story credible and easy to compare',
        coreModules: ['cover slide', 'market sizing', 'traction chart', 'financial model', 'ask slide'],
      },
    });
    const clinicalCase = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-clinical-case',
      context: {
        language: 'en',
        productSurface: 'content',
        visualTone: 'professional',
        density: 'comfortable',
        intent: 'Generate a clinical case presentation and SOAP note for ward rounds with vitals, labs, assessment, and plan.',
        audience: 'clinicians and residents',
        businessGoal: 'make patient status, evidence, and management plan reviewable',
        coreModules: ['patient identification', 'vitals table', 'labs panel', 'assessment', 'plan by problem'],
      },
    });

    expect(pitchDeck.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'presentation-deck',
      'investment-research',
    ]));
    expect(pitchDeck.body).toContain('Deck narrative:');
    expect(pitchDeck.body).toContain('Investment research:');
    expect(pitchDeck.body).not.toContain('Clinical case:');
    expect(lint(pitchDeck.designMd).summary.errors).toBe(0);

    expect(clinicalCase.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'clinical-case-report',
      'healthcare-care',
    ]));
    expect(clinicalCase.body).toContain('Clinical case:');
    expect(clinicalCase.body).toContain('Patient evidence:');
    expect(clinicalCase.body).not.toContain('Deck narrative:');
    expect(lint(clinicalCase.designMd).summary.errors).toBe(0);
  });

  it('keeps open-design scene fragments scoped to compatible prose signals', () => {
    const marketingEmail = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-marketing-email',
      context: {
        language: 'en',
        productSurface: 'marketing',
        visualTone: 'warm',
        density: 'comfortable',
        intent: 'Create an email marketing campaign page for a waitlist launch with pricing preview, subject line testing, signup form, and conversion proof.',
        audience: 'early adopters',
        businessGoal: 'increase qualified waitlist signups',
        coreModules: ['email hero', 'pricing preview', 'signup form', 'social proof', 'faq'],
      },
    });
    const engineeringRunbook = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-engineering-runbook',
      context: {
        language: 'en',
        productSurface: 'documentation',
        visualTone: 'technical',
        density: 'compact',
        intent: 'Design an engineering runbook for on-call incident response, postmortem review, policy-as-code checks, rollback steps, and owner escalation.',
        audience: 'on-call engineers',
        businessGoal: 'make incident response repeatable under pressure',
        coreModules: ['alert summary', 'rollback checklist', 'policy yaml', 'postmortem timeline', 'owner escalation'],
      },
    });

    expect(marketingEmail.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'email-campaign',
      'pricing-conversion',
    ]));
    expect(marketingEmail.body).toContain('Email campaign:');
    expect(marketingEmail.body).toContain('Pricing conversion:');
    expect(marketingEmail.body).not.toContain('Runbook response:');
    expect(marketingEmail.body).not.toContain('Wireframe exploration:');
    expect(lint(marketingEmail.designMd).summary.errors).toBe(0);

    expect(engineeringRunbook.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'engineering-runbook',
      'security-review',
    ]));
    expect(engineeringRunbook.body).toContain('Runbook response:');
    expect(engineeringRunbook.body).toContain('Operational evidence:');
    expect(engineeringRunbook.body).not.toContain('Email campaign:');
    expect(engineeringRunbook.body).not.toContain('Dating/community:');
    expect(lint(engineeringRunbook.designMd).summary.errors).toBe(0);
  });

  it('matches product, HR, social, and design-exploration scenes with scoped body guidance', () => {
    const productPlanning = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-product-planning',
      context: {
        language: 'en',
        productSurface: 'webapp',
        visualTone: 'professional',
        density: 'comfortable',
        intent: 'Create a PM spec workspace with team OKRs, meeting notes, roadmap, PRD sections, action items, and decision log.',
        audience: 'product managers and cross-functional teams',
        businessGoal: 'turn planning work into accountable decisions',
        coreModules: ['team OKRs', 'roadmap board', 'meeting notes', 'decision log', 'action items'],
      },
    });
    const socialCommunity = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-social-community',
      context: {
        language: 'en',
        productSurface: 'webapp',
        visualTone: 'playful',
        density: 'comfortable',
        intent: 'Create a dating and social community dashboard with matchmaking signals, mutuals, inbox, member trust, and creator analytics.',
        audience: 'community members and moderators',
        businessGoal: 'make social matching feel safe, legible, and alive',
        coreModules: ['matchmaking queue', 'mutuals chart', 'inbox', 'community trust', 'creator analytics'],
      },
    });
    const designReview = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'open-design-wireframe-review',
      context: {
        language: 'en',
        productSurface: 'webapp',
        visualTone: 'technical',
        density: 'comfortable',
        intent: 'Create a low fidelity wireframe and design critique report with 5-dimension review, sketch variants, annotations, keep/fix/quick wins, and score cards.',
        audience: 'design reviewers',
        businessGoal: 'compare early layout directions before committing to polished UI',
        coreModules: ['wireframe variants', 'annotation notes', 'critique score cards', 'keep fix quick wins'],
      },
    });

    expect(productPlanning.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'product-planning',
      'meeting-notes',
      'project-management',
    ]));
    expect(productPlanning.body).toContain('Product planning:');
    expect(productPlanning.body).toContain('Meeting memory:');
    expect(productPlanning.body).not.toContain('Dating/community:');

    expect(socialCommunity.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'social-community',
      'social-media-analytics',
    ]));
    expect(socialCommunity.body).toContain('Dating/community:');
    expect(socialCommunity.body).toContain('Social media analytics:');
    expect(socialCommunity.body).not.toContain('Runbook response:');

    expect(designReview.presetMatch.sceneArchetypes).toEqual(expect.arrayContaining([
      'wireframe-exploration',
      'design-critique',
    ]));
    expect(designReview.body).toContain('Wireframe exploration:');
    expect(designReview.body).toContain('Design critique:');
    expect(designReview.body).not.toContain('Clinical case:');
    expect(lint(productPlanning.designMd).summary.errors).toBe(0);
    expect(lint(socialCommunity.designMd).summary.errors).toBe(0);
    expect(lint(designReview.designMd).summary.errors).toBe(0);
  });

  it('renders dense atmospheric guidance while keeping theme color anchored to tokens', () => {
    const base = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'atmospheric-density',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        intent: 'Generate an operations dashboard for incident triage.',
      },
    });
    const atmospheric = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'atmospheric-density',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        atmosphere: 'night-shift dispatch center with quiet urgency',
        emotionalTone: 'alert, anxious, but controlled',
        scenario: 'Logistics operators recover route exceptions, delayed courier handoffs, warehouse misses, and SLA breaches.',
        userJourney: ['scan delayed routes', 'assign owner', 'notify courier', 'confirm recovery'],
        interactionRhythm: 'urgent',
        compositionPattern: 'dashboard-grid',
        materialLanguage: 'industrial glass, crisp dividers, and low-glare panels',
        imageryStyle: 'map traces, route checkpoints, and warehouse status glyphs',
        themeColorStrategy: 'strict',
        styleKeywords: ['industrial', 'ambient', 'trustworthy'],
        avoidStyleDirections: ['do not introduce orange warning palettes outside semantic tokens'],
      },
    });

    expect(atmospheric.frontmatter).toBe(base.frontmatter);
    expect(atmospheric.designTokens.colors.primary).toBe('#3366FF');
    expect(atmospheric.body).toContain('## Experience Inputs');
    expect(atmospheric.body).toContain('Atmosphere: night-shift dispatch center with quiet urgency.');
    expect(atmospheric.body).toContain('Emotional tone: alert, anxious, but controlled.');
    expect(atmospheric.body).toContain('Theme color guardrails:');
    expect(atmospheric.body).toContain('Anchor the palette to `{colors.primary}` (#3366FF)');
    expect(atmospheric.body).toContain('Do not introduce new hue families');
    expect(atmospheric.body).toContain('route exceptions');
    expect(atmospheric.body).toContain('dashboard-grid');
    expect(wordCount(atmospheric.body)).toBeGreaterThan(wordCount(base.body) + 90);
    expect(lint(atmospheric.designMd).summary.errors).toBe(0);
  });

  it('renders a Stitch-like overview brief from non-mechanical agent inputs', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'overview-brief-density',
      context: {
        language: 'en',
        productSurface: 'content',
        density: 'comfortable',
        visualTone: 'warm',
        narrativeStyle: 'editorial',
        audience: 'climate risk analysts',
        businessGoal: 'turn uncertain forecasts into explainable mitigation decisions',
        narrativePremise: 'A field notebook for coastal climate risk teams, mixing scientific evidence with a calm editorial rhythm.',
        experiencePromise: 'make uncertainty feel measurable without making the interface cold.',
        signatureMoment: 'the analyst compares a fragile shoreline forecast with a mitigation option and shares the recommendation.',
        designTension: 'scientific authority versus humane calm.',
        contentStrategy: 'lead with a plain-language finding before charts, confidence bands, and source notes.',
        emotionalArc: ['arrive with uncertainty', 'orient around evidence', 'leave with a next action'],
      },
    });

    expect(result.body).toContain('Experience brief:');
    expect(result.body).toContain('Narrative premise: A field notebook for coastal climate risk teams, mixing scientific evidence with a calm editorial rhythm.');
    expect(result.body).toContain('Experience promise: make uncertainty feel measurable without making the interface cold.');
    expect(result.body).toContain('Signature moment: the analyst compares a fragile shoreline forecast with a mitigation option and shares the recommendation.');
    expect(result.body).toContain('Design tension: scientific authority versus humane calm.');
    expect(result.body).toContain('Content strategy: lead with a plain-language finding before charts, confidence bands, and source notes.');
    expect(result.body).toContain('Emotional arc: arrive with uncertainty -> orient around evidence -> leave with a next action.');
    expect(result.body.indexOf('Experience brief:')).toBeLessThan(result.body.indexOf('Scene guidance:'));
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('renders concrete layout blueprints and key component specifications', () => {
    const result = generateDesignMd({
      designTokens: {
        ...designTokens,
        components: {
          ...designTokens.components,
          'metric-card': {
            backgroundColor: '{colors.surface}',
            textColor: '{colors.on-surface}',
            typography: '{typography.body}',
            rounded: '{rounded.md}',
            padding: '{spacing.md}',
          },
          'data-table-row': {
            backgroundColor: '{colors.surface}',
            textColor: '{colors.on-surface}',
            typography: '{typography.body}',
            padding: '{spacing.sm}',
          },
          'data-table-row-selected': {
            backgroundColor: '{colors.primary}',
            textColor: '{colors.surface}',
            typography: '{typography.body}',
          },
          'prompt-editor': {
            backgroundColor: '{colors.surface-muted}',
            textColor: '{colors.on-surface}',
            typography: '{typography.body}',
          },
        },
      },
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'concrete-layout-components',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        compositionPattern: 'dashboard-grid',
        intent: 'Generate an operations dashboard for incident triage.',
        coreModules: ['global command shell', 'model health metric cards', 'dense data table', 'prompt editor', 'audit log drawer'],
      },
    });

    expect(result.body).toContain('Layout blueprint:');
    expect(result.body).toContain('Top command zone');
    expect(result.body).toContain('Primary work area');
    expect(result.body).toContain('Secondary detail rail');
    expect(result.body).toContain('Key component specifications:');
    expect(result.body).toContain('metric-card:');
    expect(result.body).toContain('data-table-row:');
    expect(result.body).toContain('prompt-editor:');
    expect(result.body).toContain('structure=');
    expect(result.body).toContain('states=');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('varies markdown body phrasing by narrative style without changing frontmatter', () => {
    const baseContext = {
      language: 'en' as const,
      productSurface: 'dashboard' as const,
      density: 'compact' as const,
      visualTone: 'technical' as const,
      intent: 'Generate an operations dashboard for incident triage.',
      audience: 'support operators',
      businessGoal: 'reduce time to detect and resolve incidents',
      coreModules: ['metric cards', 'filter bar', 'data table'],
    };
    const directive = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'narrative-style',
      context: {
        ...baseContext,
        narrativeStyle: 'directive',
      },
    });
    const editorial = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'narrative-style',
      context: {
        ...baseContext,
        narrativeStyle: 'editorial',
      },
    });

    expect(directive.frontmatter).toBe(editorial.frontmatter);
    expect(directive.body).not.toBe(editorial.body);
    expect(directive.body).toContain('Apply `{colors.primary}`');
    expect(editorial.body).toContain('Treat `{colors.primary}`');
    expect(directive.body).toContain('## Colors');
    expect(editorial.body).toContain('## Colors');
    expect(lint(directive.designMd).summary.errors).toBe(0);
    expect(lint(editorial.designMd).summary.errors).toBe(0);
  });

  it('renders general content-generation guardrails without huamei-html operational rules', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'full',
      tokenPreset: 'material3',
      seed: 'content-guardrails',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'technical',
        intent: 'Generate an operations dashboard for incident triage.',
        audience: 'support operators',
        businessGoal: 'reduce time to detect and resolve incidents',
        coreModules: ['metric cards', 'filter bar', 'data table', 'incident detail form'],
      },
    });

    expect(result.body).toContain('Do make every module serve the target user, primary task, and key action path.');
    expect(result.body).toContain('Do use realistic semantic content for navigation, headings, metrics, buttons, states, rows, products, benefits, locations, or business objects.');
    expect(result.body).toContain('Do cover loading, empty, error, populated, and boundary states');
    expect(result.body).toContain('Do give forms visible labels, helper text, validation messages, disabled and submitting states');
    expect(result.body).toContain('Don\'t use lorem ipsum, feature-one labels, placeholder text, or other empty filler');
    expect(result.body).not.toContain('fake metrics');
    expect(result.body).not.toContain('unsupported 10x / 99.9% / 3x improvement claims');
    expect(result.body).not.toContain('invented business data');
    expect(result.body).toContain('Don\'t expose design-system notes, implementation notes, prompt instructions, or internal workflow text in end-user UI.');
    expect(result.body).not.toContain('contentLanguage');
    expect(result.body).not.toContain('html-framework');
    expect(result.body).not.toContain('Write tool');
    expect(lint(result.designMd).summary.errors).toBe(0);
  });

  it('generates full DESIGN.md that passes the Google design.md linter', () => {
    const result = generateDesignMd({
      designTokens,
      bodyPreset: 'compact',
      seed: 'google-lint-smoke',
      context: {
        language: 'en',
        productSurface: 'dashboard',
        density: 'compact',
        visualTone: 'professional',
        explorationIntensity: 'medium',
        intent: 'Generate an operations dashboard for incident triage.',
        audience: 'support operators',
        businessGoal: 'reduce time to detect and resolve incidents',
        coreModules: ['metric cards', 'filter bar', 'data table'],
      },
    });

    const report = lint(result.designMd);

    expect(report.summary.errors).toBe(0);
  });
});
