/** Shared serialization rules for host hit detection and iframe element selection. */
export type HtmlElementSelectionPolicy = {
  /** Matchable namespace. */
  namespace?: 'html' | 'svg' | 'all';
  /** Allowable CSS selectors. */
  includeSelector?: string;
  /** Exclude matching CSS selectors. */
  excludeSelector?: string;
}

/** Match the actual node without walking across a rejected namespace or subtree.
 * @param element Candidate DOM element
 * @param policy Namespace and selector restrictions
 */
export function matchesElementSelectionPolicy (element: Element, policy: HtmlElementSelectionPolicy): boolean {
  if (policy.namespace === 'html' && element.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
    return false;
  }
  if (policy.namespace === 'svg' && element.namespaceURI !== 'http://www.w3.org/2000/svg') {
    return false;
  }
  try {
    if (policy.excludeSelector && element.closest(policy.excludeSelector)) {
      return false;
    }

    return !policy.includeSelector || element.matches(policy.includeSelector);
  } catch {
    return false;
  }
}
