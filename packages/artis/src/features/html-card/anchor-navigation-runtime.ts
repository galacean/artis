/**
 * @internal
 * Default guard for card document links to prevent navigation away from the current content.
 * @param html Inject the HTML document or fragment into the guard.
 * @param allowAnchorNavigation Set to true to preserve the original navigation behavior when explicitly setting the link to true.
 * @returns Inject HTML after the body or in the body itself.
 */
export function withCardHTMLAnchorNavigationGuard (html: string, allowAnchorNavigation?: boolean): string {
  if (allowAnchorNavigation === true) {
    return html;
  }

  const script = `
<script data-artis-card-html-anchor-navigation-guard>
(() => {
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const anchor = target.closest('a[href]');
    if (!anchor) {
      return;
    }

    event.preventDefault();
  }, true);
})();
</script>`;

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${script}</body>`);
  }

  return `${html}${script}`;
}
