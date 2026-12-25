/** The version of the quality check rules to be used when generating a report, written into the release quality evidence to distinguish different detection standards; the version should be incremented when there is a semantic change in the detection. */
export const HTML_QUALITY_RULESET_VERSION = '1';

/** List of quality checks supported by the system. */
export const HTML_QUALITY_RULE_IDS = [
  'filler-copy',
  'metric-source',
  'image-alt',
  'control-label',
  'main-landmark',
  'heading-font',
  'token-colors',
  'cjk-leading',
  'css-syntax',
] as const;

/** Identify the checks that trigger quality recommendations. */
export type HtmlQualityRuleId = (typeof HTML_QUALITY_RULE_IDS)[number];

/** The impact of quality issues on the page. */
export type HtmlQualitySeverity = 'warning' | 'suggestion';

/** A quality HTML recommendation with location information. */
export type HtmlQualityFinding = {
  ruleId: HtmlQualityRuleId;
  severity: HtmlQualitySeverity;
  message: string;
  suggestion: string;
  evidence: { file: string; snippet: string };
}

/** HTML, theme styles, and optional known text to inspect. */
export type InspectHtmlQualityInput = {
  html: string;
  tokenCSS: string;
  /** The user-provided text and the confirmed briefing facts. Do not consider the self-generated statements by the model as confirmed information. */
  knownCopy?: string;
}

/** Distinguish between HTML structure or syntax errors. */
export type HtmlValidationErrorCode =
  | 'html-syntax'
  | 'unclosed-raw-tag'
  | 'css-syntax'
  | 'empty-document';

/** There are issues in the documentation that need to be addressed before release. */
export type HtmlValidationIssue = {
  code: HtmlValidationErrorCode;
  message: string;
  snippet?: string;
}

/** Before publishing, verify the HTML document and its constraints. */
export type ValidateHtmlDocumentInput = {
  html: string;
}
