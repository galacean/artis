import type { Element } from 'domhandler';
import postcss from 'postcss';
import type { Declaration } from 'postcss';
import type { HtmlQualityCollector } from './collector';
import { HEADING_TAG } from './dom';
import type { HtmlDocumentIndex } from './dom';

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const HEX = /#[\da-f]{3,8}\b/gi;
const MAX_UNTOKENIZED_COLORS = 12;

type HeadingDeclaration = {
  declaration: Declaration;
  headings: Element[];
}

function normalizeFont (value: string): string {
  return value.toLowerCase().replace(/["'\s]/g, '');
}

export function inspectCssQuality (
  index: HtmlDocumentIndex,
  tokenCSS: string,
  collector: HtmlQualityCollector,
): void {
  const pinnedTokens = new Map<string, string>();
  const rawColors = new Set<string>();
  const headingDeclarations: HeadingDeclaration[] = [];

  const parseStylesheet = (css: string, file: string, pinned = false, inline?: Element): void => {
    try {
      const root = postcss.parse(inline ? `x { ${css} }` : css, { from: file });

      root.walkRules(rule => {
        if (pinned) {
          rule.walkDecls(declaration => {
            if (declaration.prop.startsWith('--')) {
              pinnedTokens.set(declaration.prop, declaration.value);
            }
          });

          return;
        }
        const relevant: Declaration[] = [];

        for (const node of rule.nodes) {
          if (node.type !== 'decl') { continue; }
          for (const color of node.value.match(HEX) ?? []) {
            rawColors.add(color.toLowerCase());
          }
          if (node.prop === 'font-family' || node.prop === 'line-height') {
            relevant.push(node);
          }
        }
        if (relevant.length === 0) { return; }
        const headings = inline
          ? (HEADING_TAG.test(inline.name) ? [inline] : [])
          : index.selectHeadings(rule.selector);

        if (headings.length === 0) { return; }
        for (const declaration of relevant) {
          headingDeclarations.push({ declaration, headings });
        }
      });
    } catch {
      collector.add('css-syntax', 'warning', 'A stylesheet could not be parsed.', 'Repair the CSS syntax, then inspect the rendered page.', file, css);
    }
  };

  parseStylesheet(tokenCSS, 'styles/tokens.css', true);
  for (const styleText of index.styleBlocks()) {
    parseStylesheet(styleText, 'index.html');
  }
  for (const element of index.visibleElements) {
    if (element.attribs.style) {
      parseStylesheet(element.attribs.style, 'index.html', false, element);
    }
  }

  const headingFont = pinnedTokens.get('--ui-font-heading');
  const pinnedColors = new Set(
    [...pinnedTokens.values()].flatMap(value => value.match(HEX) ?? []).map(value => value.toLowerCase()),
  );
  const drift = [...rawColors].filter(value => !pinnedColors.has(value));

  if (drift.length > MAX_UNTOKENIZED_COLORS) {
    collector.add(
      'token-colors',
      'suggestion',
      'Many literal colors fall outside the supplied tokens.',
      'Review the color roles and reuse design-system tokens where appropriate.',
      'index.html',
      drift.join(', '),
    );
  }

  // Audit authored declarations without claiming to resolve specificity, media queries, or inheritance.
  for (const { declaration, headings } of headingDeclarations) {
    const { prop, value } = declaration;

    if (
      prop === 'font-family'
      && headingFont !== undefined
      && headingFont.length > 0
      && !value.includes('var(')
      && normalizeFont(value) !== normalizeFont(headingFont)
    ) {
      collector.add(
        'heading-font',
        'suggestion',
        'A heading declares a font outside the pinned heading role.',
        'Review whether the override is intentional; otherwise use var(--ui-font-heading).',
        'index.html',
        declaration.toString(),
      );
    }
    if (
      prop === 'line-height'
      && /^(?:0?\.\d+|1(?:\.\d+)?)$/.test(value)
      && Number(value) < 1.3
      && headings.some(element => CJK.test(index.textOf(element)))
    ) {
      collector.add(
        'cjk-leading',
        'suggestion',
        'A CJK heading declares tight line spacing.',
        'Inspect wrapping at the target viewport; start with line-height 1.3 for multiline CJK headings.',
        'index.html',
        declaration.toString(),
      );
    }
  }
}
