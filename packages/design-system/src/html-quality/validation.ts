import { selectAll } from 'css-select';
import { isTag, isText } from 'domhandler';
import type { AnyNode, Element } from 'domhandler';
import { parse } from 'parse5';
import type { ParserError } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';
import postcss from 'postcss';
import { isEligibleElement } from './dom';
import type { HtmlValidationIssue, ValidateHtmlDocumentInput } from './types';

const BLOCKING_PARSE5_ERROR_CODES = new Set([
  'eof-in-tag',
  'eof-in-comment',
  'eof-in-script-html-comment-like-text',
  'missing-end-tag-name',
  'unexpected-question-mark-instead-of-tag-name',
  'invalid-first-character-of-tag-name',
  'unexpected-character-in-attribute-name',
  'unexpected-solidus-in-tag',
]);

const MAX_ISSUES = 8;
const MAX_SNIPPET_LENGTH = 160;

function clipSnippet (value: string): string {
  const compact = value.replace(/\s+/g, ' ').trim();

  return compact.length <= MAX_SNIPPET_LENGTH ? compact : `${compact.slice(0, MAX_SNIPPET_LENGTH - 1)}…`;
}

function excerptAround (source: string, offset: number): string {
  const start = Math.max(0, offset - 60);
  const end = Math.min(source.length, offset + 60);

  return clipSnippet(source.slice(start, end));
}

function checkUnclosedRawTags (html: string, issues: HtmlValidationIssue[]): void {
  for (const tag of ['style', 'script'] as const) {
    const openMatches = [...html.matchAll(new RegExp(`<${tag}(?=[\\s/>])[^>]*>`, 'gi'))];
    const closeMatches = [...html.matchAll(new RegExp(`</${tag}\\s*>`, 'gi'))];

    if (openMatches.length > closeMatches.length) {
      const lastOpen = openMatches.at(-1);

      issues.push({
        code: 'unclosed-raw-tag',
        message: `Unclosed <${tag}> tag: found ${openMatches.length} opening tag(s) and ${closeMatches.length} closing tag(s).`,
        ...(lastOpen?.index !== undefined ? { snippet: excerptAround(html, lastOpen.index) } : {}),
      });
    }
  }
}

function hasVisibleBodyContent (bodyElements: Element[]): boolean {
  return bodyElements.some(element => element.name !== 'body' && isEligibleElement(element));
}

/** Check for structural and semantic issues that may affect rendering before publishing. The general design recommendation is to use `inspectHtmlQuality`. */
export function validateHtmlDocument ({ html }: ValidateHtmlDocumentInput): HtmlValidationIssue[] {
  const issues: HtmlValidationIssue[] = [];
  const pushIssue = (issue: HtmlValidationIssue): void => {
    if (issues.length < MAX_ISSUES) {
      issues.push(issue);
    }
  };

  checkUnclosedRawTags(html, issues);

  const parseErrors: ParserError[] = [];
  const document = parse(html, {
    treeAdapter: adapter,
    onParseError: error => {
      if (BLOCKING_PARSE5_ERROR_CODES.has(error.code) && parseErrors.length < MAX_ISSUES) {
        parseErrors.push(error);
      }
    },
  });

  for (const error of parseErrors) {
    pushIssue({
      code: 'html-syntax',
      message: `HTML syntax error (${error.code}) at line ${error.startLine}, column ${error.startCol}.`,
      snippet: excerptAround(html, error.startOffset),
    });
  }

  const allElements = selectAll('*', document.children as AnyNode[]).filter(isTag);
  const body = allElements.find(element => element.name === 'body');
  const bodyElements = body ? selectAll('*', body.children).filter(isTag) : allElements;

  if (!hasVisibleBodyContent(bodyElements)) {
    pushIssue({
      code: 'empty-document',
      message: 'HTML document contains no visible body elements.',
    });
  }

  for (const element of allElements) {
    if (element.name === 'style') {
      const css = element.children.filter(isText).map(node => node.data).join('');

      try {
        postcss.parse(css, { from: 'index.html' });
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Invalid CSS syntax.';

        pushIssue({
          code: 'css-syntax',
          message: `Invalid CSS inside <style>: ${reason}`,
          snippet: clipSnippet(css),
        });
      }
    }
    if (element.attribs.style) {
      const inlineCss = element.attribs.style;

      try {
        postcss.parse(`x { ${inlineCss} }`, { from: 'index.html' });
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Invalid inline CSS syntax.';

        pushIssue({
          code: 'css-syntax',
          message: `Invalid inline style attribute on <${element.name}>: ${reason}`,
          snippet: clipSnippet(inlineCss),
        });
      }
    }
  }

  return issues;
}
