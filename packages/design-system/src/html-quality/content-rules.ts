import { selectAll } from 'css-select';
import { isTag } from 'domhandler';
import type { Element } from 'domhandler';
import { normalizeText } from './collector';
import type { HtmlQualityCollector } from './collector';
import { isEligibleElement } from './dom';
import type { HtmlDocumentIndex } from './dom';

const COPY_BLOCK = /^(?:p|li|h[1-6]|dt|dd|figcaption|blockquote)$/;
const FILLER = /\b(?:lorem\s+ipsum|placeholder\s+text|sample\s+content|feature\s+(?:one|two|three|[123]))\b|占位文本|示例内容|功能[一二三]/gi;
const METRIC = /\b(?:\d+(?:\.\d+)?%\s+uptime|\d+[×x]\s+(?:faster|more productive))\b|(?:提升|提高|增长)\s*\d+(?:\.\d+)?\s*[%倍]/gi;
const SAMPLE = /\b(?:sample|demo|illustrative|placeholder)\b|示例|演示|模拟|假设|佔位|占位/i;
const SOURCE_HREF = /^(?:https?:\/\/\S+|\/(?!\/)\S*|#[\w-]+|[^:/#\s][^:\s]*)$/i;
const SOURCE_LABEL = /\b(?:source|sla|report|study|data)\b|来源|报告|协议|数据|出典/i;

function isCopyContainer (element: Element, text: string, index: HtmlDocumentIndex): boolean {
  if (text.length === 0) { return false; }

  return COPY_BLOCK.test(element.name)
    || !element.children.some(child => isTag(child) && isEligibleElement(child) && normalizeText(index.textOf(child)).length > 0);
}

export function inspectElementCopy (
  element: Element,
  text: string,
  suppliedCopy: string,
  index: HtmlDocumentIndex,
  collector: HtmlQualityCollector,
): void {
  if (!isCopyContainer(element, text, index)) { return; }

  for (const match of text.matchAll(FILLER)) {
    if (!suppliedCopy.includes(match[0])) {
      collector.add(
        'filler-copy',
        'warning',
        'Possible filler copy appears in visible content.',
        'Use brief-specific copy or clearly label an intentional sample.',
        'index.html',
        text,
      );

      break;
    }
  }

  if (SAMPLE.test(text)) { return; }

  const unconfirmedMetric = [...text.matchAll(METRIC)].some(match => !suppliedCopy.includes(match[0]));

  if (!unconfirmedMetric) { return; }

  // Source links must be local to this copy, not any navigation link elsewhere on the page.
  const context = element.parent && isTag(element.parent) && COPY_BLOCK.test(element.parent.name)
    ? element.parent
    : element;
  const links = selectAll('a[href]', [context]).filter(isTag);
  const attributed = links.some(link => SOURCE_HREF.test(link.attribs.href.trim()) && SOURCE_LABEL.test(index.textOf(link)));

  if (!attributed && !SAMPLE.test(index.textOf(context))) {
    collector.add(
      'metric-source',
      'suggestion',
      'A metric may need source attribution.',
      'Confirm the claim, add its source, or label it as illustrative data.',
      'index.html',
      text,
    );
  }
}
