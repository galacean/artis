import type {
  DesignMdAestheticArchetype,
  DesignMdBodyVariant,
  DesignMdContrastAuditResult,
  DesignMdContrastRepairResult,
  DesignMdGenerationContext,
  DesignMdGenerationExplorationIntensity,
  DesignMdGenerationTokens,
  DesignMdPresetMatch,
  DesignMdVariationLevel,
} from './types';
import {
  EXPLORATION_NOTES,
  componentRules,
  doRules,
} from './presets';
import {
  createRandom,
  pickSeeded,
} from './random';
import { normalizedText } from './matcher';
import { BODY_FRAGMENT_DATASET, renderSelectedBodyFragments } from './body-fragments';
import type { DesignMdBodyFragmentSection } from './body-fragments';

export type DesignMdBodyPresetForRender = 'compact' | 'full'

type DesignMdBodyRenderOptions = {
  designTokens: DesignMdGenerationTokens;
  context: DesignMdGenerationContext;
  match: DesignMdPresetMatch;
  bodyPreset: DesignMdBodyPresetForRender;
  bodyVariant: DesignMdBodyVariant;
  variationLevel: DesignMdVariationLevel;
  contrastAudit: DesignMdContrastAuditResult;
  contrastRepair: DesignMdContrastRepairResult;
  seed: string;
}

type BodyModel = {
  designTokens: DesignMdGenerationTokens;
  context: DesignMdGenerationContext;
  match: DesignMdPresetMatch;
  isFull: boolean;
  primary: ColorRole;
  surface: ColorRole;
  text: ColorRole;
  outline: ColorRole;
  headline: string;
  body: string;
  label: string;
  spacingBase: string;
  roundedBase: string;
  fixedAssets: string;
  constraints: string[];
  assumptions: string[];
  exploration: string[];
  componentNames: string[];
  stateComponents: string[];
  bodyPreset: DesignMdBodyPresetForRender;
  bodyVariant: DesignMdBodyVariant;
  variationLevel: DesignMdVariationLevel;
  contrastAudit: DesignMdContrastAuditResult;
  contrastRepair: DesignMdContrastRepairResult;
  seed: string;
}

type ColorRole = {
  name: string;
  ref: string;
  value: string;
  label: string;
}

type CopyVariant = {
  styles?: NonNullable<DesignMdGenerationContext['narrativeStyle']>[];
  render: (model: BodyModel) => string;
}

export function renderDesignMdBodySections (options: DesignMdBodyRenderOptions): string {
  const model = createBodyModel(options);

  return [
    `# ${model.designTokens.name}`,
    renderBrandStyle(model),
    renderOverview(model),
    renderExperienceInputs(model),
    renderColors(model),
    renderTypography(model),
    renderLayout(model),
    renderDepth(model),
    renderShapes(model),
    renderComponents(model),
    renderDosAndDonts(model),
  ].filter(Boolean).join('\n\n');
}

function createBodyModel ({
  designTokens,
  context,
  match,
  bodyPreset,
  bodyVariant,
  variationLevel,
  contrastAudit,
  contrastRepair,
  seed,
}: DesignMdBodyRenderOptions): BodyModel {
  const random = createRandom(seed);
  const spacing = designTokens.spacing ?? {};
  const rounded = designTokens.rounded ?? {};
  const componentNames = Object.keys(designTokens.components ?? {});

  return {
    designTokens,
    context,
    match,
    isFull: bodyPreset === 'full',
    primary: colorRole(designTokens.colors, ['primary', 'brand', 'accent'], 'primary', '#000000'),
    surface: colorRole(designTokens.colors, ['surface', 'background'], 'surface', '#FFFFFF'),
    text: colorRole(designTokens.colors, ['on-surface', 'text-primary', 'foreground'], 'on-surface', '#111111'),
    outline: colorRole(designTokens.colors, ['outline', 'border'], 'outline', '#E5E7EB'),
    headline: typographyName(designTokens, ['headline-lg', 'heading', 'title'], 'headline'),
    body: typographyName(designTokens, ['body-md', 'body'], 'body'),
    label: typographyName(designTokens, ['label-md', 'label'], 'label'),
    spacingBase: firstValue(Object.fromEntries(Object.entries(spacing).map(([key, value]) => [key, String(value)])), ['base', 'md', 'sm'], '16px'),
    roundedBase: firstValue(rounded, ['md', 'DEFAULT', 'sm'], '8px'),
    fixedAssets: listSentence(context.fixedAssets, 'no fixed assets were provided'),
    constraints: [...(context.constraints ?? []), ...doRules(match)],
    assumptions: context.assumptions ?? [],
    exploration: pickSeeded(EXPLORATION_NOTES, random, explorationCount(match.explorationIntensity)),
    componentNames,
    stateComponents: componentNames.filter(name => /-(hover|active|disabled|focus|selected|success|warning)$/.test(name)),
    bodyPreset,
    bodyVariant,
    variationLevel,
    contrastAudit,
    contrastRepair,
    seed,
  };
}

function renderBrandStyle (model: BodyModel): string {
  if (!model.isFull) {
    return '';
  }
  const styleDirections = orderedAestheticArchetypes(model.match.aestheticArchetypes);
  const archetypeLine = model.match.aestheticArchetypes.length
    ? `\n\nStyle directions: ${styleDirections.join(', ')}. Use these as constraints for tone and material choices, while keeping the executable tokens as the implementation source.`
    : '';
  const styleGuidance = bodyFragmentList(model, 'brand-style', 4);
  const styleGuidanceBlock = styleGuidance.length ? `\n\nStyle guidance:\n${markdownList(styleGuidance)}` : '';

  return `## Brand & Style
${brandLead(model)}

Design principles:
${markdownList(brandPrinciples(model))}${archetypeLine}${styleGuidanceBlock}`;
}

function renderOverview (model: BodyModel): string {
  const briefBlock = overviewBriefBlock(model);
  const explorationBlock = model.exploration.length ? `\n\nExploration notes:\n${markdownList(model.exploration)}` : '';
  const assumptionBlock = model.assumptions.length ? `\n\nAssumptions:\n${markdownList(model.assumptions)}` : '';
  const sceneGuidance = model.isFull ? bodyFragmentList(model, 'overview', 5) : [];
  const sceneBlock = sceneGuidance.length
    ? `\n\nScene guidance:\n${markdownList(sceneGuidance)}`
    : '';
  const fullDetail = model.isFull
    ? `\n\n${implementationDetail(model)}`
    : '';

  return `## Overview
${overviewLead(model)}${briefBlock}${explorationBlock}${assumptionBlock}${sceneBlock}${fullDetail}`;
}

function renderExperienceInputs (model: BodyModel): string {
  if (!model.isFull || !hasExperienceInputs(model.context)) {
    return '';
  }
  const rows = [
    labeledSentence('Atmosphere', model.context.atmosphere),
    labeledSentence('Emotional tone', model.context.emotionalTone),
    labeledSentence('Scenario', model.context.scenario),
    labeledSentence('User journey', listSentence(model.context.userJourney, '')),
    labeledSentence('Interaction rhythm', rhythmGuidance(model.context.interactionRhythm)),
    labeledSentence('Composition pattern', compositionGuidance(model.context.compositionPattern)),
    labeledSentence('Material language', model.context.materialLanguage),
    labeledSentence('Imagery style', model.context.imageryStyle),
    labeledSentence('Style keywords', listSentence(model.context.styleKeywords, '')),
    labeledSentence('Brand metaphors', listSentence(model.context.brandMetaphors, '')),
    labeledSentence('Avoid', listSentence(model.context.avoidStyleDirections, '')),
  ].filter(Boolean);
  const guardrails = themeColorGuardrails(model);

  return `## Experience Inputs
${markdownList(rows)}

Theme color guardrails:
${markdownList(guardrails)}`;
}

function renderColors (model: BodyModel): string {
  const compact = colorGuidance(model);

  if (!model.isFull) {
    return `## Colors\n${compact}`;
  }
  const fragmentParagraphs = bodyFragmentList(model, 'colors', 3).join('\n\n');
  const contrastSummary = renderContrastAudit(model);

  return `## Colors
${compact}

${fragmentParagraphs}${contrastSummary}`;
}

function renderTypography (model: BodyModel): string {
  const compact = typographyGuidance(model);

  if (!model.isFull) {
    return `## Typography\n${compact}`;
  }

  return `## Typography
${compact}

${typographyDetail(model)}`;
}

function renderLayout (model: BodyModel): string {
  const compact = layoutGuidance(model);

  if (!model.isFull) {
    return `## Layout & Spacing\n${compact}`;
  }
  const blueprint = layoutBlueprint(model);
  const blueprintBlock = blueprint.length
    ? `\n\nLayout blueprint:\n${markdownList(blueprint)}`
    : '';
  const layoutFragments = bodyFragmentList(model, 'layout', 3);
  const layoutFragmentBlock = layoutFragments.length
    ? `\n\nLayout variation guidance:\n${markdownList(layoutFragments)}`
    : '';

  return `## Layout & Spacing
${compact}

${layoutDetail(model)}${blueprintBlock}${layoutFragmentBlock}`;
}

function renderDepth (model: BodyModel): string {
  const compact = depthGuidance(model);

  if (!model.isFull) {
    return `## Elevation & Depth\n${compact}`;
  }

  return `## Elevation & Depth
${compact}

${depthDetail(model)}`;
}

function renderShapes (model: BodyModel): string {
  const compact = shapeGuidance(model);

  if (!model.isFull) {
    return `## Shapes\n${compact}`;
  }

  return `## Shapes
${compact}

${shapeDetail(model)}`;
}

function renderComponents (model: BodyModel): string {
  const componentStateGuidance = model.isFull ? bodyFragmentList(model, 'components', 4) : [];
  const stateMatrix = componentStateGuidance.length ? `\n\nComponent state matrix:\n${markdownList(componentStateGuidance)}` : '';
  const componentStateTokens = model.isFull && model.stateComponents.length
    ? `\n\n${componentStateTokenGuidance(model)}`
    : '';
  const keySpecs = model.isFull ? keyComponentSpecifications(model) : [];
  const keySpecBlock = keySpecs.length
    ? `\n\nKey component specifications:\n${markdownList(keySpecs)}`
    : '';

  return `## Components
${componentLead(model)}${keySpecBlock}${componentStateTokens}${stateMatrix}

Page-type component rules:
${markdownList(componentRules(model.match))}`;
}

function renderDosAndDonts (model: BodyModel): string {
  return `## Do's and Don'ts
${markdownList(doAndDontBaseRules(model))}
${markdownList(model.constraints)}`;
}

function renderContrastAudit (model: BodyModel): string {
  if (model.contrastAudit.summary.checked === 0) {
    return '';
  }
  const repairSummary = model.contrastRepair.changes.length
    ? `\n\nContrast repair: ${model.contrastRepair.changes.length} component text token ${model.contrastRepair.changes.length === 1 ? 'was' : 'were'} repaired before frontmatter generation.\n${markdownList(model.contrastRepair.changes.slice(0, 3).map(change => `${change.componentName}: ${change.from} -> ${change.to}, ${change.beforeRatio.toFixed(2)} to ${change.afterRatio.toFixed(2)}.`))}`
    : '';
  const failingPairs = model.contrastAudit.pairs.filter(pair => !pair.pass).slice(0, 3);
  const summary = model.contrastAudit.summary.failed > 0
    ? `Contrast audit: ${model.contrastAudit.summary.failed} of ${model.contrastAudit.summary.checked} component text/background pairs fail WCAG 2.1 AA. Fix these before using the tokens in production UI.`
    : `Contrast audit: all ${model.contrastAudit.summary.checked} component text/background pairs pass WCAG 2.1 AA. Keep future component states at the same threshold.`;
  const details = failingPairs.length
    ? `\n${markdownList(failingPairs.map(pair => `${pair.componentName}: ${pair.ratio.toFixed(2)} ratio, needs ${pair.minimumRatio.toFixed(1)} for ${pair.textScale} text.`))}`
    : '';

  return `${repairSummary}\n\n${summary}${details}`;
}

function brandLead (model: BodyModel): string {
  return renderCopy(model, 'brand-lead', [
    {
      styles: ['standard'],
      render: item => `${item.designTokens.name} should translate ${mood(item)} into a repeatable visual language for ${audience(item)}. The system should feel intentional before it feels decorative: color roles, typography, spacing, and component states all need to reinforce the product promise of ${goal(item)}.`,
    },
    {
      styles: ['directive'],
      render: item => `Translate ${mood(item)} into explicit token behavior for ${audience(item)}. Prioritize the promise of ${goal(item)} by making color roles, typography, spacing, and component states operational before they become decorative.`,
    },
    {
      styles: ['editorial'],
      render: item => `Treat ${mood(item)} as the editorial voice of ${item.designTokens.name}: a visual system for ${audience(item)} where color, type, spacing, and state language make ${goal(item)} feel considered and repeatable.`,
    },
    {
      styles: ['technical'],
      render: item => `${item.designTokens.name} maps ${mood(item)} to implementation rules for ${audience(item)}. Token roles, typography levels, spacing cadence, and component states should all support ${goal(item)} with low ambiguity.`,
    },
    {
      styles: ['concise'],
      render: item => `${item.designTokens.name} turns ${mood(item)} into reusable token rules for ${audience(item)}, with ${goal(item)} as the primary design constraint.`,
    },
    {
      render: item => `${item.designTokens.name} should make ${mood(item)} practical: every color role, type level, spacing step, and component state needs a job in helping ${audience(item)} achieve ${goal(item)}.`,
    },
  ]);
}

function brandPrinciples (model: BodyModel): string[] {
  const strongest = `\`primary\`, \`${model.headline}\`, and the strongest component state tokens`;

  return [
    renderCopy(model, 'brand-principle-primary', [
      { styles: ['directive'], render: () => `Make the first decision point obvious with ${strongest}.` },
      { styles: ['editorial'], render: () => `Let ${strongest} carry the first read before any supporting detail asks for attention.` },
      { styles: ['technical'], render: () => `Bind the primary decision path to ${strongest} so implementation stays predictable.` },
      { styles: ['concise'], render: () => `Use ${strongest} for the first decision point.` },
      { render: () => `Make the first decision point obvious through ${strongest}.` },
    ]),
    renderCopy(model, 'brand-principle-token-truth', [
      { styles: ['directive'], render: () => 'Tie every mood word to an executable token or component state so prose cannot drift away from frontmatter.' },
      { styles: ['editorial'], render: () => 'Keep mood language close to the token system; the writing should explain the visual voice, not invent a second source of truth.' },
      { styles: ['technical'], render: () => 'Resolve visual adjectives into token roles, spacing, type, or state behavior before implementation begins.' },
      { styles: ['concise'], render: () => 'Keep mood words backed by tokens.' },
      { render: () => 'Keep every mood word tied to an executable token so prose and frontmatter do not drift into two sources of truth.' },
    ]),
    renderCopy(model, 'brand-principle-rhythm', [
      { styles: ['directive'], render: () => 'Reuse rhythm and state behavior across modules; reserve expressive details for hierarchy, feedback, or intent.' },
      { styles: ['editorial'], render: () => 'Let repeated modules share a quiet rhythm, then spend expressive detail only where it sharpens hierarchy or intent.' },
      { styles: ['technical'], render: () => 'Normalize repeated module rhythm first, then layer expressive treatment only onto meaningful hierarchy changes.' },
      { styles: ['concise'], render: () => 'Reuse rhythm; reserve expression for hierarchy.' },
      { render: () => 'Let repeated modules share rhythm and state behavior, then reserve expressive details for moments that clarify hierarchy or intent.' },
    ]),
  ];
}

function overviewLead (model: BodyModel): string {
  return renderCopy(model, 'overview-lead', [
    {
      styles: ['directive'],
      render: item => `Frame ${item.designTokens.name} around this premise: ${sentence(overviewPremise(item))} Serve ${audience(item)} and make the experience promise explicit: ${sentence(overviewPromise(item))} Keep ${coreModules(item)} in the first planning pass, with ${device(item)} delivery and ${item.match.density} density.`,
    },
    {
      styles: ['editorial'],
      render: item => `${item.designTokens.name} should be guided by this premise: ${sentence(overviewPremise(item))} It is built for ${audience(item)}. The experience promise is ${sentence(overviewPromiseInfinitive(item))} Every color, type, spacing, and component decision should make that promise tangible while the practical structure starts from ${coreModules(item)}, then adapts to ${device(item)} delivery at ${item.match.density} density.`,
    },
    {
      styles: ['technical'],
      render: item => `${item.designTokens.name} targets a ${item.match.productSurface} surface for ${audience(item)}. Premise: ${sentence(overviewPremise(item))} Experience promise: ${sentence(overviewPromise(item))} Delivery constraints: ${device(item)}, ${item.match.density} density, and core modules ${coreModules(item)}.`,
    },
    {
      styles: ['concise'],
      render: item => `${item.designTokens.name}: ${sentence(overviewPremise(item))} Promise: ${sentence(overviewPromise(item))} Modules: ${coreModules(item)}. Device: ${device(item)}. Density: ${item.match.density}.`,
    },
    {
      render: item => `${item.designTokens.name} should be guided by this premise: ${sentence(overviewPremise(item))} The system is intended for ${audience(item)} and should make the experience promise concrete: ${sentence(overviewPromise(item))} Core modules: ${coreModules(item)}. Device: ${device(item)}. Density: ${item.match.density}.`,
    },
  ]);
}

function overviewBriefBlock (model: BodyModel): string {
  if (!model.isFull) {
    return '';
  }
  const rows = [
    labeledSentence('Narrative premise', model.context.narrativePremise),
    labeledSentence('Experience promise', model.context.experiencePromise),
    labeledSentence('Signature moment', model.context.signatureMoment),
    labeledSentence('Design tension', model.context.designTension),
    labeledSentence('Content strategy', model.context.contentStrategy),
    emotionalArcSentence(model.context.emotionalArc),
  ].filter(Boolean);

  if (!rows.length) {
    return '';
  }

  return `\n\nExperience brief:\n${markdownList(rows)}`;
}

function overviewPremise (model: BodyModel): string {
  return sentenceFragment(normalizedText(model.context.narrativePremise)) ||
    sentenceFragment(normalizedText(model.context.sceneDescription)) ||
    sentenceFragment(normalizedText(model.context.scenario)) ||
    `a ${mood(model)} ${model.match.productSurface} surface`;
}

function overviewPromise (model: BodyModel): string {
  return sentenceFragment(normalizedText(model.context.experiencePromise)) ||
    sentenceFragment(normalizedText(model.context.businessGoal)) ||
    sentenceFragment(goal(model));
}

function overviewPromiseInfinitive (model: BodyModel): string {
  const promise = overviewPromise(model);

  return /^to\s+/i.test(promise) ? promise : `to ${promise}`;
}

function emotionalArcSentence (arc: string[] | undefined): string {
  const steps = (arc ?? []).map(normalizedText).filter(Boolean);

  if (!steps.length) {
    return '';
  }

  return `Emotional arc: ${sentence(steps.join(' -> '))}`;
}

function implementationDetail (model: BodyModel): string {
  return renderCopy(model, 'implementation-detail', [
    { styles: ['directive'], render: item => `Use this body as implementation guidance, not marketing copy. Build new UI from named tokens and component states first, and optimize the ${item.match.productSurface} workflow for ${audience(item)}.` },
    { styles: ['editorial'], render: item => `This body is the practical design brief behind the frontmatter. New UI should feel authored, but every choice should still return to named tokens, component states, and the ${item.match.productSurface} workflow for ${audience(item)}.` },
    { styles: ['technical'], render: item => `Treat this body as an implementation contract: prefer named tokens and component states over one-off values, then validate that the ${item.match.productSurface} workflow remains efficient for ${audience(item)}.` },
    { styles: ['concise'], render: item => `Use named tokens first; keep the ${item.match.productSurface} workflow efficient for ${audience(item)}.` },
    { render: item => `This body should be used as implementation guidance, not marketing copy. When creating new UI, prefer the named tokens and component states over one-off values, and keep the ${item.match.productSurface} workflow optimized for ${audience(item)}.` },
  ]);
}

function colorGuidance (model: BodyModel): string {
  return renderCopy(model, 'colors-guidance', [
    {
      styles: ['directive'],
      render: item => `Apply ${item.primary.label} to the most important action, active state, or brand emphasis. Keep ${item.surface.label} for cards and backgrounds, ${item.text.label} for primary text, and ${item.outline.label} for dividers, inputs, and separators. Limit strong emphasis to one or two competing actions per viewport.`,
    },
    {
      styles: ['editorial'],
      render: item => `Treat ${item.primary.label} as the sharpest signal in the system: main action, active state, or brand emphasis. Let ${item.surface.label}, ${item.text.label}, and ${item.outline.label} carry the quieter structure so emphasis remains selective.`,
    },
    {
      styles: ['technical'],
      render: item => `Color roles resolve as follows: ${item.primary.label} for decisive action or active emphasis, ${item.surface.label} for containers, ${item.text.label} for primary text, and ${item.outline.label} for structural separation. Do not create additional emphasis channels when these roles are sufficient.`,
    },
    {
      styles: ['concise'],
      render: item => `Use ${item.primary.label} for decisive emphasis, ${item.surface.label} for containers, ${item.text.label} for text, and ${item.outline.label} for separation.`,
    },
    {
      render: item => `Use ${item.primary.label} for the most important action, active state, or brand emphasis. Use ${item.surface.label} for cards and page backgrounds, ${item.text.label} for primary text, and ${item.outline.label} for dividers, input borders, and separators. Keep strong color emphasis limited to one or two competing actions per viewport.`,
    },
  ]);
}

function typographyGuidance (model: BodyModel): string {
  return renderCopy(model, 'typography-guidance', [
    { styles: ['directive'], render: item => `Apply \`${item.headline}\` to page or section intent, \`${item.body}\` to readable explanation, and \`${item.label}\` to buttons, metadata, labels, and compact UI. Keep token letter spacing intact and wrap long labels before resizing controls.` },
    { styles: ['editorial'], render: item => `Treat \`${item.headline}\` as the voice of intent, \`${item.body}\` as the voice of explanation, and \`${item.label}\` as the voice of repeated controls. The typography should stay calm under density: no viewport-scaled type, no improvised letter spacing.` },
    { styles: ['technical'], render: item => `Typography mapping: \`${item.headline}\` for page or section intent, \`${item.body}\` for state and explanatory copy, and \`${item.label}\` for controls, metadata, and compact interface text. Preserve token letter spacing and wrapping behavior.` },
    { styles: ['concise'], render: item => `Use \`${item.headline}\` for intent, \`${item.body}\` for explanation, and \`${item.label}\` for controls and metadata.` },
    { render: item => `Use \`${item.headline}\` for page or section headlines, \`${item.body}\` for readable running text, and \`${item.label}\` for buttons, metadata, form labels, and compact UI. Keep letter spacing at the token value and avoid viewport-scaled text. Long labels should wrap instead of shrinking layout controls.` },
  ]);
}

function typographyDetail (model: BodyModel): string {
  return renderCopy(model, 'typography-detail', [
    { styles: ['directive'], render: () => 'Keep hierarchy predictable: headlines announce the page or module, body copy explains state, and label typography handles repeated controls, badges, tabs, and table metadata. Align numeric dashboards and commerce prices consistently; use monospace only when the token system supports it.' },
    { styles: ['editorial'], render: () => 'A strong type system should make the page feel already sorted. Headlines set intent, body text carries state, labels organize repeated controls, and numeric content stays aligned for comparison.' },
    { styles: ['technical'], render: () => 'Hierarchy contract: headline tokens identify intent, body tokens communicate state, and label tokens serve repeated controls or metadata. Numeric values require stable alignment; monospace treatment should come from named typography tokens.' },
    { styles: ['concise'], render: () => 'Headlines set intent, body text explains state, labels handle repeated controls, and numbers align for comparison.' },
    { render: () => 'Hierarchy should be predictable: headlines announce page or module intent, body text explains the current state, and label typography handles repeated controls, badges, tabs, and table metadata. Numeric dashboards and commerce prices should use stable alignment; developer or AI surfaces can pair body text with monospace tokens when available, but component tokens should still point at named typography entries.' },
  ]);
}

function layoutGuidance (model: BodyModel): string {
  return renderCopy(model, 'layout-guidance', [
    { styles: ['directive'], render: item => `Use \`spacing.md\` or the closest available spacing token (${item.spacingBase}) as the rhythm anchor. Keep gaps consistent, collapse columns by task order on narrow screens, and respect fixed assets: ${item.fixedAssets}.` },
    { styles: ['editorial'], render: item => `Let spacing create the page rhythm. \`spacing.md\` or the closest available token (${item.spacingBase}) should organize repeated modules, while narrow layouts collapse by preserving the user's task order. Fixed assets: ${item.fixedAssets}.` },
    { styles: ['technical'], render: item => `Layout anchor: \`spacing.md\` or nearest token (${item.spacingBase}). Compose consistent gaps, collapse multi-column structures into task-ordered stacks, and account for fixed assets: ${item.fixedAssets}.` },
    { styles: ['concise'], render: item => `Anchor layout rhythm to \`spacing.md\` or ${item.spacingBase}; preserve task order on narrow screens. Fixed assets: ${item.fixedAssets}.` },
    { render: item => `Use \`spacing.md\` or the closest available spacing token (${item.spacingBase}) as the rhythm anchor. Compose sections with consistent gaps and collapse multi-column layouts into a single column on narrow screens. Fixed assets: ${item.fixedAssets}.` },
  ]);
}

function layoutDetail (model: BodyModel): string {
  return renderCopy(model, 'layout-detail', [
    { styles: ['directive'], render: item => `Use ${item.match.density} density as a workflow decision. Compact surfaces keep filters, tables, and status indicators close for scanning; comfortable and spacious surfaces create clearer breathing room. Responsive layouts should preserve task order: navigation, current context, primary content, then secondary actions.` },
    { styles: ['editorial'], render: item => `Density is part of the product behavior, not just spacing. A ${item.match.density} system should make repeated work easier to scan while still giving the eye a reliable path from navigation to context, primary content, and secondary action.` },
    { styles: ['technical'], render: item => `Density mode: ${item.match.density}. Preserve scan efficiency for repeated controls, tables, and status indicators; responsive collapse order is navigation, current context, primary content, then secondary actions.` },
    { styles: ['concise'], render: item => `Density is ${item.match.density}; collapse responsive layouts by task order, not visual symmetry.` },
    { render: () => 'Use density as a workflow decision. Compact surfaces should keep filters, tables, and status indicators close enough for scanning, while comfortable and spacious surfaces should give content modules clearer breathing room. Responsive layouts should collapse by preserving task order first: navigation, current context, primary content, then secondary actions.' },
  ]);
}

function layoutBlueprint (model: BodyModel): string[] {
  if (
    model.context.compositionPattern === 'dashboard-grid' ||
    model.match.productSurface === 'dashboard' ||
    model.match.sceneArchetypes.includes('operations-command-center')
  ) {
    return [
      'Top command zone: reserve the first row for global search or command shell, current scope, time range, and the primary resolution action.',
      'Primary work area: place metric cards above filters and the dense data table so scan, filter, compare, and act stay in one vertical path.',
      'Secondary detail rail: keep selected-row detail, prompt review, audit log, or risk drilldown beside the table on desktop, then collapse it below the work list on narrow screens.',
      'Responsive collapse: preserve the order of context, metrics, filters, work list, selected detail, then bulk or destructive actions.',
    ];
  }
  if (
    model.match.productSurface === 'ecommerce' ||
    model.context.compositionPattern === 'card-grid' ||
    model.match.sceneArchetypes.includes('commerce-marketplace')
  ) {
    return [
      'Discovery zone: keep category, search, and high-frequency filters above the product grid so comparison begins before scrolling.',
      'Product grid: keep image, title, price, availability, variant signal, and primary purchase action in consistent positions across cards.',
      'Decision rail: place cart summary, shipping confidence, promotions, and checkout progression near the active product or basket state.',
      'Responsive collapse: preserve discovery, product comparison, selected product details, cart confidence, then checkout action.',
    ];
  }
  if (model.context.compositionPattern === 'split-view' || model.match.sceneArchetypes.includes('ai-workbench')) {
    return [
      'List context: keep the queue, dataset, or prompt history visible enough that selection changes feel reversible.',
      'Primary editor: reserve the center pane for authoring, comparison, generated output, or review decisions tied to the selected item.',
      'Inspector rail: keep metadata, validation, run state, and audit evidence adjacent to the active editor on wide screens.',
      'Responsive collapse: preserve source list, active editor, result comparison, then inspector or audit evidence.',
    ];
  }
  if (model.context.compositionPattern === 'editorial-scroll' || model.match.productSurface === 'content') {
    return [
      'Opening rhythm: let title, summary, media, and primary reading action establish context before dense supporting modules appear.',
      'Reading body: keep type measure stable, section spacing predictable, and related media anchored near the paragraph it clarifies.',
      'Utility rail: place navigation, sharing, related content, and metadata in a secondary column only when it does not interrupt reading.',
      'Responsive collapse: preserve title, summary, core content, supporting media, then related or utility modules.',
    ];
  }

  return [
    'Context zone: show navigation, current scope, and the primary task before secondary content asks for attention.',
    'Primary work area: allocate the largest stable region to the module that advances the user goal most often.',
    'Secondary support area: keep help, metadata, related actions, and lower-priority controls close but visually subordinate.',
    'Responsive collapse: preserve task order before preserving desktop symmetry.',
  ];
}

function depthGuidance (model: BodyModel): string {
  return renderCopy(model, 'depth-guidance', [
    { styles: ['directive'], render: () => 'Build depth from tokenized surfaces, borders, and restrained shadows. Reserve elevation for cards, menus, popovers, modals, and floating controls; avoid decorative depth that competes with primary content.' },
    { styles: ['editorial'], render: () => 'Depth should feel useful before it feels atmospheric. Surfaces, borders, and restrained shadows can separate persistent structure, while stronger elevation belongs to transient layers.' },
    { styles: ['technical'], render: () => 'Depth model: persistent structure uses surface roles and borders; transient UI uses elevation, scrim, or shadow tokens. Decorative depth should not create competing hierarchy.' },
    { styles: ['concise'], render: () => 'Use surfaces and borders for structure; reserve elevation for transient layers.' },
    { render: () => 'Depth should come from tokenized surfaces, borders, and restrained shadows. Reserve elevation for cards, menus, popovers, modals, and floating controls; do not create decorative depth that competes with primary content.' },
  ]);
}

function depthDetail (model: BodyModel): string {
  return renderCopy(model, 'depth-detail', [
    { styles: ['directive'], render: () => 'Use borders and container colors for persistent structure, then reserve stronger elevation for dropdowns, dialogs, command palettes, and sticky controls. Consume `scrim` or `shadow` through component tokens when those roles exist.' },
    { styles: ['editorial'], render: () => 'The page should not need dramatic shadow to feel layered. Let container color and borders do the daily work, then let dialogs, menus, and command surfaces step forward only when they interrupt the flow.' },
    { styles: ['technical'], render: () => 'Persistent layers use borders and container roles. Interruptive layers such as dropdowns, dialogs, command palettes, and sticky controls can consume `scrim` or `shadow` through component tokens.' },
    { styles: ['concise'], render: () => 'Persistent structure uses containers and borders; transient UI uses tokenized elevation, scrim, or shadow.' },
    { render: () => 'Use borders and container colors for persistent structure, then reserve stronger elevation for transient layers such as dropdowns, dialogs, command palettes, and sticky controls. If `scrim` or `shadow` exists, consume those roles through component tokens so overlays remain predictable and lint-clean.' },
  ]);
}

function shapeGuidance (model: BodyModel): string {
  return renderCopy(model, 'shape-guidance', [
    { styles: ['directive'], render: item => `Use the radius scale consistently. Smaller controls should use compact radii, buttons and inputs should use the default radius (${item.roundedBase}), and larger panels can step up only when tone and hierarchy justify it. Reserve fully rounded shapes for pills, badges, and circular controls.` },
    { styles: ['editorial'], render: item => `Let shape language signal interaction cost. The default radius (${item.roundedBase}) should make buttons and inputs feel related, while pills, badges, and circular controls remain special cases.` },
    { styles: ['technical'], render: item => `Radius contract: compact controls use smaller radii; buttons and inputs use the default radius (${item.roundedBase}); larger cards or panels may use larger tokens when available. Fully rounded shapes are limited to pills, badges, and circular controls.` },
    { styles: ['concise'], render: item => `Use ${item.roundedBase} as the default control radius; reserve fully rounded shapes for pills, badges, and circles.` },
    { render: item => `Use the radius scale consistently: compact controls should use smaller radii, buttons and inputs should use the default radius (${item.roundedBase}), and larger cards or panels can use a larger token when available. Use fully rounded shapes only for pills, badges, and circular controls.` },
  ]);
}

function shapeDetail (model: BodyModel): string {
  return renderCopy(model, 'shape-detail', [
    { styles: ['directive'], render: () => 'Match shape to interaction cost: inputs, buttons, and tabs need stable hit areas; badges and chips can be compact; cards and dialogs can grow softer only when the product tone supports it.' },
    { styles: ['editorial'], render: () => 'A coherent radius system should feel like a family. Avoid mixing square, pill, and large-card softness inside the same control group unless state or hierarchy requires it.' },
    { styles: ['technical'], render: () => 'Shape consistency matters across control families. Inputs, buttons, tabs, badges, chips, cards, and dialogs should not mix square, pill, and large-card radii without a functional reason.' },
    { styles: ['concise'], render: () => 'Keep related controls in the same radius family; change radius only for hierarchy or function.' },
    { render: () => 'Shape language should match interaction cost. Inputs, buttons, and tabs need stable hit areas; badges and chips can be more compact; cards and dialogs can use larger radii only when the product tone supports it. Avoid mixing square, pill, and large-card radii in the same control family.' },
  ]);
}

function componentLead (model: BodyModel): string {
  return renderCopy(model, 'components-lead', [
    { styles: ['directive'], render: item => `Define component styling from YAML component tokens. Preserve priority tokenized components: ${componentList(item)}. Matched component presets: ${componentPresetList(item)}.` },
    { styles: ['editorial'], render: item => `Components should feel authored but remain token-led. Priority tokenized components: ${componentList(item)}. Matched component presets: ${componentPresetList(item)}.` },
    { styles: ['technical'], render: item => `Component source: YAML component tokens. Priority components: ${componentList(item)}. Matched component presets: ${componentPresetList(item)}.` },
    { styles: ['concise'], render: item => `Components come from YAML tokens: ${componentList(item)}. Presets: ${componentPresetList(item)}.` },
    { render: item => `Define component styling from YAML component tokens. Priority components present in tokens: ${componentList(item)}. Matched component presets: ${componentPresetList(item)}.` },
  ]);
}

function keyComponentSpecifications (model: BodyModel): string[] {
  const components = model.designTokens.components ?? {};

  return selectKeyComponentNames(model)
    .map(name => componentSpecification(name, components[name], model));
}

function selectKeyComponentNames (model: BodyModel): string[] {
  const preferredOrder = [
    'metric-card',
    'metric-card-critical',
    'data-table-row',
    'data-table-row-selected',
    'prompt-editor',
    'audit-log-drawer',
    'chart-panel',
    'filter-bar',
    'filter-chip',
    'filter-chip-active',
    'command-shell',
    'global-command-shell',
    'product-card',
    'variant-selector',
    'cart-summary',
    'button-primary',
    'input',
    'modal-panel',
    'card',
    'button',
  ];
  const present = new Set(model.componentNames);
  const ordered = preferredOrder.filter(name => present.has(name));
  const remaining = model.componentNames
    .filter(name => !ordered.includes(name))
    .filter(name => !/-(hover|active|disabled|focus|selected|success|warning)$/.test(name));

  return [...ordered, ...remaining].slice(0, 8);
}

function componentSpecification (
  name: string,
  tokens: Record<string, string> | undefined,
  model: BodyModel,
): string {
  return `${name}: structure=${componentStructure(name, model)}; tokens=${componentTokenSummary(tokens)}; states=${componentStates(name, model)}.`;
}

function componentStructure (name: string, model: BodyModel): string {
  if (name.includes('metric')) {
    return 'label, value, trend, status marker, and optional drilldown affordance';
  }
  if (/table|row/.test(name)) {
    return 'aligned cells, status badge, row selection affordance, and compact row action';
  }
  if (/prompt|editor/.test(name)) {
    return 'input surface, prompt metadata, validation message, run action, and output handoff';
  }
  if (/audit|log/.test(name)) {
    return 'timestamp, actor, event summary, severity, evidence link, and remediation action';
  }
  if (name.includes('filter')) {
    return 'label, selected value, clear affordance, count or scope hint, and overflow behavior';
  }
  if (/command|search/.test(name)) {
    return 'query input, keyboard hint, scoped result rows, recent action, and confirm action';
  }
  if (/product|variant|cart|price/.test(name)) {
    return 'media or item identity, comparable detail, price or status, variant choice, and purchase action';
  }
  if (name.includes('button')) {
    return 'label, optional leading icon, focus ring, loading indicator, and disabled treatment';
  }
  if (name.includes('input')) {
    return 'label, field body, helper text, validation message, and focus treatment';
  }
  if (name.includes('card')) {
    return model.match.productSurface === 'dashboard'
      ? 'module title, key metric or status, supporting metadata, and local action'
      : 'title, supporting content, status metadata, and primary local action';
  }

  return 'content region, leading identifier, supporting metadata, primary action, and feedback state';
}

function componentStates (name: string, model: BodyModel): string {
  if (name.includes('metric')) {
    return 'default, elevated attention, warning, critical, selected, and stale data';
  }
  if (/table|row/.test(name)) {
    return 'default, hover, selected, loading, empty, error, and bulk-action scope';
  }
  if (/prompt|editor/.test(name)) {
    return 'idle, focused, running, validation error, generated, retry, and approved';
  }
  if (/audit|log/.test(name)) {
    return 'new, acknowledged, filtered, expanded, copied, and evidence missing';
  }
  if (name.includes('filter')) {
    return 'default, active, hover, disabled, overflow, and cleared';
  }
  if (/command|search/.test(name)) {
    return 'idle, focused, searching, no results, highlighted result, and submitted';
  }
  if (/product|variant|cart|price/.test(name)) {
    return 'default, hover, selected variant, unavailable, discounted, cart-added, and checkout-blocked';
  }
  if (name.includes('button')) {
    return 'default, hover, active, focus, loading, disabled, and destructive when explicitly tokenized';
  }
  if (name.includes('input')) {
    return 'default, hover, focus, filled, disabled, error, and success';
  }
  if (name.includes('card')) {
    return model.match.productSurface === 'dashboard'
      ? 'default, hover, selected, warning, critical, loading, and empty'
      : 'default, hover, selected, loading, empty, and error';
  }

  return 'default, hover, active, focus, disabled, loading, empty, error, and success';
}

function componentTokenSummary (tokens: Record<string, string> | undefined): string {
  if (!tokens) {
    return 'no explicit component token; inherit the closest YAML component family before adding a new one';
  }
  const priority = [
    'backgroundColor',
    'textColor',
    'typography',
    'rounded',
    'padding',
    'borderColor',
    'shadow',
  ];
  const entries = priority
    .filter(key => tokens[key])
    .map(key => `${key} ${tokens[key]}`);

  if (entries.length) {
    return entries.join(', ');
  }

  return Object.entries(tokens).slice(0, 4).map(([key, value]) => `${key} ${value}`).join(', ') || 'defined in YAML component tokens';
}

function componentStateTokenGuidance (model: BodyModel): string {
  return renderCopy(model, 'component-state-tokens', [
    { styles: ['directive'], render: item => `Preserve component state tokens: ${item.stateComponents.join(', ')}. Use them directly for hover, active, disabled, focus, selected, success, and warning feedback instead of inventing raw one-off colors.` },
    { styles: ['editorial'], render: item => `State tokens to preserve: ${item.stateComponents.join(', ')}. These are the reusable language for interaction feedback, not optional decoration.` },
    { styles: ['technical'], render: item => `Component state tokens: ${item.stateComponents.join(', ')}. Bind hover, active, disabled, focus, selected, success, and warning states to these names.` },
    { styles: ['concise'], render: item => `State tokens to preserve: ${item.stateComponents.join(', ')}.` },
    { render: item => `Component state tokens to preserve: ${item.stateComponents.join(', ')}. Use these states directly when rendering hover, active, disabled, focus, selected, success, or warning feedback instead of inventing raw one-off colors.` },
  ]);
}

function doAndDontBaseRules (model: BodyModel): string[] {
  return [
    renderCopy(model, 'dos-token-references', [
      { styles: ['directive'], render: item => `Do create new UI with token references such as \`{colors.primary}\`, \`{typography.${item.body}}\`, and \`{spacing.md}\`.` },
      { styles: ['editorial'], render: item => `Do let token references such as \`{colors.primary}\`, \`{typography.${item.body}}\`, and \`{spacing.md}\` carry the design language into new screens.` },
      { styles: ['technical'], render: item => `Do reference tokens directly: \`{colors.primary}\`, \`{typography.${item.body}}\`, and \`{spacing.md}\` are implementation inputs.` },
      { styles: ['concise'], render: item => `Do use \`{colors.primary}\`, \`{typography.${item.body}}\`, and \`{spacing.md}\` for new UI.` },
      { render: item => `Do use token references such as \`{colors.primary}\`, \`{typography.${item.body}}\`, and \`{spacing.md}\` when creating new UI.` },
    ]),
    renderCopy(model, 'dos-token-alignment', [
      { styles: ['directive'], render: () => 'Do keep color, spacing, typography, and rounded-corner choices aligned with the YAML tokens.' },
      { styles: ['editorial'], render: () => 'Do keep visual decisions close to the YAML tokens so the system feels consistent across screens.' },
      { styles: ['technical'], render: () => 'Do validate color, spacing, typography, and rounded-corner decisions against the YAML token model.' },
      { styles: ['concise'], render: () => 'Do keep visual choices aligned with YAML tokens.' },
      { render: () => 'Do keep color, spacing, typography, and rounded-corner choices aligned with the YAML tokens.' },
    ]),
    renderCopy(model, 'dos-accessibility', [
      { styles: ['directive'], render: () => 'Do preserve WCAG AA contrast and visible keyboard focus for every interactive control.' },
      { styles: ['editorial'], render: () => 'Do make accessibility part of the visual language: contrast and focus should be visible, steady, and reusable.' },
      { styles: ['technical'], render: () => 'Do maintain WCAG AA contrast and visible keyboard focus in all interactive states.' },
      { styles: ['concise'], render: () => 'Do preserve WCAG AA contrast and keyboard focus.' },
      { render: () => 'Do preserve WCAG AA contrast and visible keyboard focus for interactive controls.' },
    ]),
    'Do make every module serve the target user, primary task, and key action path.',
    'Do keep one clear primary entry point per viewport, then use type, spacing, alignment, and structure to establish secondary and tertiary hierarchy.',
    'Do use realistic semantic content for navigation, headings, metrics, buttons, states, rows, products, benefits, locations, or business objects.',
    'Do cover loading, empty, error, populated, and boundary states, including long text, missing avatars, empty fields, large data sets, and narrow screens.',
    'Do give forms visible labels, helper text, validation messages, disabled and submitting states, and preserve user input after failed submission.',
    'Do keep motion functional for state confirmation, spatial relationship, or progress feedback, with reduced-motion behavior for transform animations.',
    'Don\'t use lorem ipsum, feature-one labels, placeholder text, or other empty filler; write specific in-context content that makes the intended experience understandable.',
    'Don\'t use default purple-blue gradients, Tailwind indigo/violet defaults, decorative glow blobs, meaningless wave backgrounds, emoji icon grids, or generic illustrated people as filler.',
    'Don\'t present multiple equal-weight primary CTAs; recommended, current, and destructive actions need non-color-only distinctions.',
    'Don\'t expose design-system notes, implementation notes, prompt instructions, or internal workflow text in end-user UI.',
    'Don\'t treat Inter as a display face when a screen needs expressive hero or title typography; use the tokenized display or headline face when available.',
  ];
}

function renderCopy (model: BodyModel, key: string, variants: CopyVariant[]): string {
  const style = model.context.narrativeStyle ?? 'standard';
  const preferred = variants.filter(variant => variant.styles?.includes(style));
  const generic = variants.filter(variant => !variant.styles);
  const pool = preferred.length ? preferred : (generic.length ? generic : variants);
  const random = createRandom(`${model.seed}:copy:${key}:${style}`);
  const index = Math.floor(random() * pool.length);

  return (pool[index] ?? pool[0] ?? variants[0])?.render(model) ?? '';
}

function mood (model: BodyModel): string {
  return model.context.visualMood || model.context.styleInference || model.match.visualTone;
}

function audience (model: BodyModel): string {
  return model.context.audience || 'product users';
}

function goal (model: BodyModel): string {
  if (model.context.businessGoal) {
    return objectivePhrase(model.context.businessGoal);
  }
  if (model.context.intent) {
    return objectivePhrase(model.context.intent);
  }

  return 'clear, trustworthy user progress';
}

function coreModules (model: BodyModel): string {
  return listSentence(model.context.coreModules, 'primary content, navigation, and action states');
}

function device (model: BodyModel): string {
  return model.context.device || 'desktop';
}

function componentList (model: BodyModel): string {
  if (!model.componentNames.length) {
    return 'none';
  }
  const featured = selectKeyComponentNames(model);
  const remaining = Math.max(0, model.componentNames.length - featured.length);

  return remaining
    ? `${featured.join(', ')} and ${remaining} more`
    : featured.join(', ');
}

function componentPresetList (model: BodyModel): string {
  if (!model.match.componentPresets.length) {
    return 'none';
  }
  const limit = 14;
  const visible = model.match.componentPresets.slice(0, limit);
  const remaining = model.match.componentPresets.length - visible.length;

  return remaining > 0
    ? `${visible.join(', ')} and ${remaining} more`
    : visible.join(', ');
}

function objectivePhrase (value: string): string {
  return normalizedText(value)
    .replace(/\.$/, '')
    .replace(/^generate\b/i, 'generating')
    .replace(/^create\b/i, 'creating')
    .replace(/^build\b/i, 'building')
    .replace(/^make\b/i, 'making')
    .replace(/^reduce\b/i, 'reducing')
    .replace(/^keep\b/i, 'keeping')
    .replace(/,\s*make\b/gi, ', making')
    .replace(/\s+and\s+make\b/gi, ' and making')
    .replace(/,\s*keep\b/gi, ', keeping')
    .replace(/\s+and\s+keep\b/gi, ' and keeping')
    .replace(/,\s*reduce\b/gi, ', reducing')
    .replace(/\s+and\s+reduce\b/gi, ' and reducing');
}

function orderedAestheticArchetypes (archetypes: DesignMdAestheticArchetype[]): DesignMdAestheticArchetype[] {
  const order: DesignMdAestheticArchetype[] = [
    'brutalist',
    'high-contrast',
    'technical',
    'glassmorphism',
    'ambient',
    'trustworthy',
    'industrial',
    'institutional',
    'artisan',
    'neon-gaming',
    'wellness',
    'soft-minimal',
    'luxury',
    'material',
    'retro',
    'cyberpunk',
    'data-dense',
    'editorial',
    'culinary',
    'finance',
    'travel',
    'cloud-saas',
    'naturalist',
    'cinematic',
    'tactile',
    'botanical',
    'playful-illustrative',
    'monochrome',
    'aurora',
  ];

  return order.filter(archetype => archetypes.includes(archetype));
}

function bodyFragmentList (
  model: BodyModel,
  section: DesignMdBodyFragmentSection,
  limit: number,
): string[] {
  return renderSelectedBodyFragments({
    fragments: BODY_FRAGMENT_DATASET,
    section,
    designTokens: model.designTokens,
    context: model.context,
    match: model.match,
    bodyPreset: model.bodyPreset,
    bodyVariant: model.bodyVariant,
    variationLevel: model.variationLevel,
    componentNames: model.componentNames,
    stateComponents: model.stateComponents,
    seed: model.seed,
    limit,
  });
}

function listSentence (items: string[] | undefined, fallback: string): string {
  const cleaned = (items ?? []).map(normalizedText).filter(Boolean);

  return cleaned.length ? cleaned.join(', ') : fallback;
}

function firstValue (values: Record<string, string> | undefined, keys: string[], fallback: string): string {
  if (!values) {
    return fallback;
  }
  for (const key of keys) {
    const value = values[key];

    if (value) {
      return value;
    }
  }

  return Object.values(values)[0] ?? fallback;
}

function firstKey<T> (values: Record<string, T> | undefined, keys: string[]): string | undefined {
  if (!values) {
    return undefined;
  }
  for (const key of keys) {
    if (values[key] !== undefined) {
      return key;
    }
  }

  return Object.keys(values)[0];
}

function colorRole (colors: Record<string, string>, keys: string[], fallbackName: string, fallbackValue: string): ColorRole {
  const name = firstKey(colors, keys) ?? fallbackName;
  const value = colors[name] ?? fallbackValue;
  const ref = `{colors.${name}}`;

  return {
    name,
    ref,
    value,
    label: `\`${ref}\` (${value})`,
  };
}

function typographyName (designTokens: DesignMdGenerationTokens, keys: string[], fallback: string): string {
  for (const key of keys) {
    if (designTokens.typography[key]) {
      return key;
    }
  }

  return Object.keys(designTokens.typography)[0] ?? fallback;
}

function hasExperienceInputs (context: DesignMdGenerationContext): boolean {
  return Boolean(
    normalizedText(context.atmosphere) ||
    normalizedText(context.emotionalTone) ||
    normalizedText(context.scenario) ||
    context.userJourney?.length ||
    context.interactionRhythm ||
    context.compositionPattern ||
    normalizedText(context.materialLanguage) ||
    normalizedText(context.imageryStyle) ||
    context.styleKeywords?.length ||
    context.brandMetaphors?.length ||
    context.avoidStyleDirections?.length ||
    context.themeColorStrategy,
  );
}

function labeledSentence (label: string, value: string | undefined): string {
  const text = normalizedText(value);

  if (!text) {
    return '';
  }

  return `${label}: ${sentence(text)}`;
}

function sentence (value: string): string {
  return /[.!?]$/.test(value) ? value : `${value}.`;
}

function sentenceFragment (value: string): string {
  return value.replace(/[.!?]+$/, '');
}

function rhythmGuidance (rhythm: DesignMdGenerationContext['interactionRhythm']): string | undefined {
  if (!rhythm) {
    return undefined;
  }
  const guidance: Record<NonNullable<DesignMdGenerationContext['interactionRhythm']>, string> = {
    calm: 'calm; slow down decision pressure with clear grouping, forgiving spacing, and low-noise feedback',
    focused: 'focused; keep one active task path visible and suppress secondary modules until they explain context',
    energetic: 'energetic; use compact rhythm, quick confirmation states, and decisive action hierarchy without adding extra hue families',
    urgent: 'urgent; compress scanning distance, expose ownership, and reserve the strongest token contrast for time-sensitive action',
    immersive: 'immersive; let content, imagery, and spatial continuity carry the mood while controls remain token-led',
    ceremonial: 'ceremonial; make confirmation, handoff, and completion states feel deliberate with stable spacing and restrained emphasis',
  };

  return `${rhythm}; ${guidance[rhythm].replace(`${rhythm}; `, '')}`;
}

function compositionGuidance (pattern: DesignMdGenerationContext['compositionPattern']): string | undefined {
  if (!pattern) {
    return undefined;
  }
  const guidance: Record<NonNullable<DesignMdGenerationContext['compositionPattern']>, string> = {
    'task-flow': 'task-flow; arrange modules by decision order, not by visual novelty',
    'dashboard-grid': 'dashboard-grid; keep metrics, filters, queues, and detail panels aligned for repeated scanning',
    'card-grid': 'card-grid; keep comparable information in the same position across repeated cards',
    'split-view': 'split-view; keep list context and selected detail visible together for reversible decisions',
    'editorial-scroll': 'editorial-scroll; use vertical rhythm and type hierarchy to guide reading without hiding actions',
    canvas: 'canvas; reserve open space for direct manipulation while keeping toolbars and inspectors predictable',
    feed: 'feed; make item boundaries, recency, priority, and action state easy to scan',
  };

  return guidance[pattern];
}

function themeColorGuardrails (model: BodyModel): string[] {
  const strategy = model.context.themeColorStrategy ?? 'strict';
  const base = [
    `Anchor the palette to ${model.primary.label}, ${model.surface.label}, ${model.text.label}, and ${model.outline.label}; all atmosphere, material, and imagery decisions must map back to these token roles.`,
    'Do not introduce new hue families in markdown guidance. If the user prose names a non-token color, translate it into contrast, opacity, lighting, surface treatment, imagery selection, or semantic component state.',
    'Keep generated body guidance descriptive while treating frontmatter tokens as the implementation source of truth.',
  ];

  if (strategy === 'tonal') {
    return [
      ...base,
      'Theme strategy: tonal. Use lighter, darker, or lower-emphasis expressions of existing token families; avoid unrelated accent colors.',
    ];
  }
  if (strategy === 'accented') {
    return [
      ...base,
      'Theme strategy: accented. Accents must be existing semantic or component tokens, never ad hoc decorative colors.',
    ];
  }

  return [
    ...base,
    'Theme strategy: strict. Prefer spacing, typography, borders, density, imagery, and component state changes before changing color emphasis.',
  ];
}

function markdownList (items: string[]): string {
  return items.map(item => `- ${item}`).join('\n');
}

function explorationCount (intensity: DesignMdGenerationExplorationIntensity): number {
  if (intensity === 'high') {
    return 3;
  }
  if (intensity === 'medium') {
    return 2;
  }
  if (intensity === 'low') {
    return 1;
  }

  return 0;
}
