import { createHash } from 'node:crypto';
import { HTML_QUALITY_RULESET_VERSION, inspectHtmlQuality, validateHtmlDocument } from '@galacean/design-system/html-quality';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type { UIHTMLQualityReport } from '../protocol.js';
import { isUIAgentAction } from './action-registry.js';
import { UIFileFormatError } from './file-system.js';
import type { UIWorkflowState } from './project-file-store.js';

const MAX_QUALITY_SOURCE_COPY_LENGTH = 64_000;

export function assertValidHTMLBeforePublish (body: string): void {
  const issues = validateHtmlDocument({
    html: `<!doctype html><html><body>${body}</body></html>`,
  });

  if (issues.length === 0) {
    return;
  }
  const summary = issues
    .slice(0, 3)
    .map(issue => (issue.snippet ? `[${issue.code}] ${issue.message} Near: ${issue.snippet}` : `[${issue.code}] ${issue.message}`))
    .join(' ');

  throw new UIFileFormatError(
    `HTML validation failed before publish (${issues.length} blocking issue(s)): ${summary} Fix the HTML/CSS syntax errors and resubmit using the same actionId and stateVersion.`,
  );
}

export function hashHTMLQualitySources (html: string, tokenCSS: string): string {
  return createHash('sha256').update(canonicalSerialize({ html, tokenCSS })).digest('hex');
}

export function extractQualitySourceCopy (workflow: UIWorkflowState): string {
  if (workflow.htmlPublication) { return workflow.htmlPublication.knownCopy; }
  const context = isUIAgentAction(workflow.pendingAction) ? workflow.pendingAction.context : {};
  const facts = workflow.creativeExecution?.confirmedFacts ?? [];

  return [
    typeof context.request === 'string' ? context.request : '',
    ...facts.filter(fact => !fact.needsConfirmation && (fact.source === 'user-explicit' || fact.source === 'user-answer'))
      .flatMap(fact => typeof fact.value === 'string' ? [fact.value] : Array.isArray(fact.value) ? fact.value.filter((item): item is string => typeof item === 'string') : []),
  ].join('\n').slice(0, MAX_QUALITY_SOURCE_COPY_LENGTH);
}

export function createHTMLQualityReport (
  workflow: UIWorkflowState,
  html: string,
  tokenCSS: string,
): UIHTMLQualityReport {
  if (!workflow.designSystemSnapshot) {
    throw new UIFileFormatError('HTML publication requires a pinned design-system snapshot.');
  }

  return {
    schemaVersion: 1,
    rulesetVersion: HTML_QUALITY_RULESET_VERSION,
    sourceHash: hashHTMLQualitySources(html, tokenCSS),
    designSystem: workflow.designSystemSnapshot,
    findings: inspectHtmlQuality({
      html,
      tokenCSS,
      knownCopy: extractQualitySourceCopy(workflow),
    }),
  };
}
