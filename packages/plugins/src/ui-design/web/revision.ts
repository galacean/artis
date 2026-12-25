import type { RunTask } from '@galacean/artis-app-protocol';
import type { HtmlQualityFinding, HtmlQualityRuleId, UIArtifactSummary } from '../protocol.js';
import type { StaticTranslationKey, Translate } from './messages.js';

/** @hidden */
export const QUALITY_RULE_KEYS: Record<HtmlQualityRuleId, StaticTranslationKey> = {
  'filler-copy': 'chat:quality.filler-copy',
  'metric-source': 'chat:quality.metric-source',
  'image-alt': 'chat:quality.image-alt',
  'control-label': 'chat:quality.control-label',
  'main-landmark': 'chat:quality.main-landmark',
  'heading-font': 'chat:quality.heading-font',
  'token-colors': 'chat:quality.token-colors',
  'cjk-leading': 'chat:quality.cjk-leading',
  'css-syntax': 'chat:quality.css-syntax',
};

/** Build change requests/tasks from selected checks. Source evidence locates issues but is not confirmed fact by itself. */
export function uiQualityRevision (t: Translate,
  artifact: UIArtifactSummary,
  viewport: { width: number; height: number },
  workflowId: string,
  findings: HtmlQualityFinding[],
): { message: string; task: RunTask } {
  const quality = artifact.quality;
  const findingIndexes = quality
    ? (() => {
      const used = new Set<number>();

      return findings.flatMap(finding => {
        const index = quality.findings.findIndex((source, candidate) => !used.has(candidate) &&
          source.ruleId === finding.ruleId &&
          source.evidence.file === finding.evidence.file &&
          source.evidence.snippet === finding.evidence.snippet);

        if (index < 0) { return []; }
        used.add(index);

        return [index];
      });
    })()
    : [];

  return {
    message: [
      t('chat:quality.revisionRequest', { title: artifact.title, revision: artifact.revision }),
      ...findings.map((finding, index) => `${index + 1}. ${t(QUALITY_RULE_KEYS[finding.ruleId])}`),
    ].join('\n\n'),
    task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: {
      output: 'html',
      device: viewport.width < 768 ? 'mobile' : 'desktop',
      viewport,
      targetArtifact: { id: artifact.id, revision: artifact.revision },
      sourceWorkflowId: workflowId,
      revisionMode: 'replace-selected',
      ...(quality ? {
        designSystem: quality.designSystem,
        qualityRevision: {
          sourceHash: quality.sourceHash,
          findingIndexes,
        },
      } : {}),
    } },
  };
}
