import type { HtmlQualityFinding, HtmlQualityRuleId, HtmlQualitySeverity } from './types';

const MAX_FINDINGS_PER_RULE = 3;
const MAX_SNIPPET_LENGTH = 240;

export function normalizeText (text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export class HtmlQualityCollector {
  private readonly items: HtmlQualityFinding[] = [];

  add (
    ruleId: HtmlQualityRuleId,
    severity: HtmlQualitySeverity,
    message: string,
    suggestion: string,
    file: string,
    snippet: string,
  ): void {
    const excerpt = normalizeText(snippet).slice(0, MAX_SNIPPET_LENGTH);
    const sameRule = this.items.filter(finding => finding.ruleId === ruleId);

    if (sameRule.length < MAX_FINDINGS_PER_RULE && !sameRule.some(finding => finding.evidence.snippet === excerpt)) {
      this.items.push({ ruleId, severity, message, suggestion, evidence: { file, snippet: excerpt } });
    }
  }

  get findings (): HtmlQualityFinding[] {
    return this.items;
  }
}
