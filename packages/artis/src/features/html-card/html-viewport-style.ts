/**
 * @internal
 * Inject viewport styles into card HTML: use an existing head, create one within html if absent, or wrap in a complete document otherwise.
 * @param html A raw HTML document fragment or an entire document string.
 * @returns Inject the viewport style into the HTML string.
 */
export function withCardHTMLViewportStyle (html: string): string {
  const viewportStyle = '<style data-artis-html-viewport>html,body{width:100%;height:100%;margin:0;}*,*::before,*::after{box-sizing:border-box;}</style>';

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${viewportStyle}`);
  }

  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${viewportStyle}</head>`);
  }

  return `<!doctype html><html><head>${viewportStyle}</head><body>${html}</body></html>`;
}
