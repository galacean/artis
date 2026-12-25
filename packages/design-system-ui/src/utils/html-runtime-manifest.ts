export type HtmlRuntimeArtifactPlacement = 'head' | 'body'

export type HtmlRuntimeArtifact = {
  attributeName?: string;
  elementId?: string;
  name: string;
  placement: HtmlRuntimeArtifactPlacement;
  preserveAcrossDocumentOpen: boolean;
  selector: string;
  sourcePattern?: RegExp;
  stripFromCanonical: boolean;
  tagName: string;
}

export const HTML_RUNTIME_ARTIFACTS: readonly HtmlRuntimeArtifact[] = [
  { name: 'preview-base', placement: 'head', preserveAcrossDocumentOpen: true, selector: 'base[data-artis-html-preview-base]', sourcePattern: /<base\b/i, stripFromCanonical: true, tagName: 'base', attributeName: 'data-artis-html-preview-base' },
  { name: 'preview-viewport', placement: 'head', preserveAcrossDocumentOpen: true, selector: 'style[data-artis-ds-ui-html-preview-viewport]', sourcePattern: /data-artis-ds-ui-html-preview-viewport/i, stripFromCanonical: true, tagName: 'style', attributeName: 'data-artis-ds-ui-html-preview-viewport' },
  { name: 'card-viewport', placement: 'head', preserveAcrossDocumentOpen: true, selector: 'style[data-artis-html-viewport]', sourcePattern: /data-artis-html-viewport/i, stripFromCanonical: true, tagName: 'style', attributeName: 'data-artis-html-viewport' },
  { name: 'auto-height', placement: 'body', preserveAcrossDocumentOpen: true, selector: 'script[data-artis-card-html-auto-height]', sourcePattern: /data-artis-card-html-auto-height/i, stripFromCanonical: true, tagName: 'script', attributeName: 'data-artis-card-html-auto-height' },
  { name: 'anchor-navigation', placement: 'body', preserveAcrossDocumentOpen: true, selector: 'script[data-artis-card-html-anchor-navigation-guard]', sourcePattern: /data-artis-card-html-anchor-navigation-guard/i, stripFromCanonical: true, tagName: 'script', attributeName: 'data-artis-card-html-anchor-navigation-guard' },
  { name: 'card-runtime-context', placement: 'head', preserveAcrossDocumentOpen: true, selector: 'script[data-artis-card-html-runtime-context]', sourcePattern: /data-artis-card-html-runtime-context/i, stripFromCanonical: true, tagName: 'script', attributeName: 'data-artis-card-html-runtime-context' },
  { name: 'patch-base-style', placement: 'head', preserveAcrossDocumentOpen: false, selector: 'style#hm-base-style', stripFromCanonical: true, tagName: 'style', elementId: 'hm-base-style' },
  { name: 'stream-runtime-script', placement: 'body', preserveAcrossDocumentOpen: false, selector: 'script[data-hm-stream-runtime]', stripFromCanonical: true, tagName: 'script', attributeName: 'data-hm-stream-runtime', elementId: 'hm-html-prototype-patch-runtime' },
  { name: 'stream-runtime-style', placement: 'head', preserveAcrossDocumentOpen: false, selector: 'style[data-hm-stream-runtime]', stripFromCanonical: true, tagName: 'style', attributeName: 'data-hm-stream-runtime' },
  { name: 'stream-runtime-visual', placement: 'body', preserveAcrossDocumentOpen: false, selector: 'div[data-hm-stream-runtime]', stripFromCanonical: true, tagName: 'div', attributeName: 'data-hm-stream-runtime' },
];

export function collectPreservedHtmlRuntimeArtifacts (
  elements: readonly Element[],
  { sourceHtml }: { sourceHtml: string },
): { body: string; head: string } {
  const result = { body: '', head: '' };

  HTML_RUNTIME_ARTIFACTS
    .filter(artifact => artifact.preserveAcrossDocumentOpen)
    .forEach(artifact => {
      if (artifact.sourcePattern?.test(sourceHtml)) {
        return;
      }
      const element = elements.find(candidate => candidate.matches(artifact.selector));

      if (element) {
        result[artifact.placement] += element.outerHTML;
      }
    });

  return result;
}

export function htmlRuntimeArtifactStripOptions (): {
  elementAttributes: { attributeName: string; tagName: string }[];
  elementIds: { id: string; tagName: string }[];
  } {
  return {
    elementAttributes: HTML_RUNTIME_ARTIFACTS.flatMap(artifact => artifact.stripFromCanonical && artifact.attributeName
      ? [{ attributeName: artifact.attributeName, tagName: artifact.tagName }]
      : []),
    elementIds: HTML_RUNTIME_ARTIFACTS.flatMap(artifact => artifact.stripFromCanonical && artifact.elementId
      ? [{ id: artifact.elementId, tagName: artifact.tagName }]
      : []),
  };
}

export function preservedHtmlRuntimeArtifactSelector (): string {
  return HTML_RUNTIME_ARTIFACTS
    .filter(artifact => artifact.preserveAcrossDocumentOpen)
    .map(artifact => artifact.selector)
    .join(',');
}
