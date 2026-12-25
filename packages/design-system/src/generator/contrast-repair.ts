import {
  auditDesignMdContrast,
} from './contrast';
import { validateDesignMdGenerationTokens } from './tokens';
import type {
  DesignMdContrastAuditPair,
  DesignMdContrastAuditResult,
  DesignMdContrastRepairChange,
  DesignMdContrastRepairResult,
  DesignMdGenerationTokens,
} from './types';

type Candidate = {
  token: string;
  color?: string;
  ratio: number;
  pass: boolean;
}

/** Adjust the unmet color scheme and return the log of the repair. */
export function repairDesignMdContrast (
  designTokensInput: DesignMdGenerationTokens,
): DesignMdContrastRepairResult {
  const { designTokens: normalizedDesignTokens } = validateDesignMdGenerationTokens(designTokensInput);
  const auditBefore = auditDesignMdContrast(normalizedDesignTokens);
  const designTokens = cloneDesignTokens(normalizedDesignTokens);
  const changes: DesignMdContrastRepairChange[] = [];

  auditBefore.pairs.filter(pair => !pair.pass).forEach(pairBefore => {
    const currentPair = findPair(auditDesignMdContrast(designTokens), pairBefore.componentName);

    if (!currentPair || currentPair.pass) {
      return;
    }
    const component = designTokens.components?.[currentPair.componentName];
    const from = component?.textColor;

    if (!component || !from) {
      return;
    }
    const candidate = bestTextColorCandidate(designTokens, currentPair);

    if (!candidate) {
      return;
    }
    if (candidate.color) {
      designTokens.colors[candidate.token] = candidate.color;
    }
    const to = `{colors.${candidate.token}}`;

    component.textColor = to;
    changes.push({
      componentName: currentPair.componentName,
      property: 'textColor',
      from,
      to,
      reason: candidate.color
        ? 'Derived an accessible text token without changing the background token.'
        : 'Reused an existing accessible text token without changing the background token.',
      beforeRatio: currentPair.ratio,
      afterRatio: candidate.ratio,
      minimumRatio: currentPair.minimumRatio,
    });
  });

  const auditAfter = auditDesignMdContrast(designTokens);
  const unresolved = auditAfter.pairs.filter(pair => !pair.pass);

  return {
    applied: changes.length > 0,
    mode: 'safe',
    designTokens,
    auditBefore,
    auditAfter,
    changes,
    unresolved,
    warnings: unresolved.map(pair => `wcag.contrast.repair.unresolved.${pair.componentName}: ${pair.ratio.toFixed(2)} contrast ratio remains below WCAG 2.1 AA minimum ${pair.minimumRatio.toFixed(1)}.`),
  };
}

/** @hidden */
export function createNoopContrastRepairResult (
  designTokens: DesignMdGenerationTokens,
  audit: DesignMdContrastAuditResult,
): DesignMdContrastRepairResult {
  return {
    applied: false,
    mode: 'safe',
    designTokens,
    auditBefore: audit,
    auditAfter: audit,
    changes: [],
    unresolved: audit.pairs.filter(pair => !pair.pass),
    warnings: [],
  };
}

function bestTextColorCandidate (
  designTokens: DesignMdGenerationTokens,
  pair: DesignMdContrastAuditPair,
): Candidate | undefined {
  const existing = existingTextTokenCandidates(designTokens, pair)
    .map(token => evaluateCandidate(designTokens, pair.componentName, token))
    .find(candidate => candidate.pass);

  if (existing) {
    return existing;
  }

  const derivedToken = uniqueTokenName(designTokens.colors, accessibleTokenName(pair));

  return ['#000000', '#FFFFFF']
    .map(color => evaluateCandidate(designTokens, pair.componentName, derivedToken, color))
    .filter(candidate => candidate.pass)
    .sort((a, b) => b.ratio - a.ratio || a.color!.localeCompare(b.color!))[0];
}

function existingTextTokenCandidates (
  designTokens: DesignMdGenerationTokens,
  pair: DesignMdContrastAuditPair,
): string[] {
  const colors = designTokens.colors;
  const roleCandidates = pair.backgroundToken
    ? [
      `on-${pair.backgroundToken}`,
      pair.backgroundToken.endsWith('-container')
        ? `on-${pair.backgroundToken}`
        : `on-${pair.backgroundToken}-container`,
      'on-surface',
      'on-background',
      'inverse-on-surface',
    ]
    : ['on-surface', 'on-background', 'inverse-on-surface'];

  return unique([
    ...roleCandidates,
    ...Object.keys(colors).filter(token => token.startsWith('on-')),
  ]).filter(token => token !== pair.textToken && Boolean(colors[token]));
}

function evaluateCandidate (
  designTokens: DesignMdGenerationTokens,
  componentName: string,
  token: string,
  color?: string,
): Candidate {
  const nextDesignTokens = cloneDesignTokens(designTokens);

  if (color) {
    nextDesignTokens.colors[token] = color;
  }
  if (nextDesignTokens.components?.[componentName]) {
    nextDesignTokens.components[componentName].textColor = `{colors.${token}}`;
  }
  const pair = findPair(auditDesignMdContrast(nextDesignTokens), componentName);

  return {
    token,
    ...(color ? { color } : {}),
    ratio: pair?.ratio ?? 0,
    pass: pair?.pass ?? false,
  };
}

function findPair (
  audit: DesignMdContrastAuditResult,
  componentName: string,
): DesignMdContrastAuditPair | undefined {
  return audit.pairs.find(pair => pair.componentName === componentName);
}

function accessibleTokenName (pair: DesignMdContrastAuditPair): string {
  const base = pair.backgroundToken || pair.componentName;

  return `${base.replace(/^on-/, '')}-accessible-text`;
}

function uniqueTokenName (colors: Record<string, string>, base: string): string {
  if (!colors[base]) {
    return base;
  }
  let index = 2;

  while (colors[`${base}-${index}`]) {
    index += 1;
  }

  return `${base}-${index}`;
}

function cloneDesignTokens (designTokens: DesignMdGenerationTokens): DesignMdGenerationTokens {
  return {
    ...designTokens,
    colors: { ...designTokens.colors },
    typography: { ...designTokens.typography },
    ...(designTokens.rounded ? { rounded: { ...designTokens.rounded } } : {}),
    ...(designTokens.spacing ? { spacing: { ...designTokens.spacing } } : {}),
    ...(designTokens.components
      ? {
        components: Object.fromEntries(
          Object.entries(designTokens.components).map(([component, values]) => [component, { ...values }]),
        ),
      }
      : {}),
  };
}

function unique<T> (items: T[]): T[] {
  return Array.from(new Set(items));
}
