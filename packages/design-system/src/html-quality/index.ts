import { inspectElementAccessibility, inspectMainLandmark } from './accessibility-rules';
import { HtmlQualityCollector, normalizeText } from './collector';
import { inspectElementCopy } from './content-rules';
import { inspectCssQuality } from './css-rules';
import { HtmlDocumentIndex } from './dom';
import type { HtmlQualityFinding, InspectHtmlQualityInput } from './types';
import { validateHtmlDocument } from './validation';

export { HTML_QUALITY_RULE_IDS, HTML_QUALITY_RULESET_VERSION } from './types';
export type {
  HtmlQualityFinding,
  HtmlQualityRuleId,
  HtmlQualitySeverity,
  HtmlValidationErrorCode,
  HtmlValidationIssue,
  InspectHtmlQualityInput,
  ValidateHtmlDocumentInput,
} from './types';
export { validateHtmlDocument };

/** Extract quality suggestions from the source code without considering browser layout or visual score. */
export function inspectHtmlQuality ({ html, tokenCSS, knownCopy = '' }: InspectHtmlQualityInput): HtmlQualityFinding[] {
  const index = new HtmlDocumentIndex(html);
  const collector = new HtmlQualityCollector();

  inspectCssQuality(index, tokenCSS, collector);
  inspectMainLandmark(index, collector);

  const suppliedCopy = normalizeText(knownCopy);

  for (const element of index.visibleElements) {
    const text = normalizeText(index.textOf(element));

    inspectElementCopy(element, text, suppliedCopy, index, collector);
    inspectElementAccessibility(element, text, index, collector);
  }

  return collector.findings;
}
