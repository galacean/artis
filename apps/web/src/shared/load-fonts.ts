/** Optional remote fonts must not block module execution or local pairing. */
export function loadFonts(): void {
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[data-artis-font]')) {
    const activate = (): void => { link.media = 'all'; };

    if (link.sheet) { activate(); } else { link.addEventListener('load', activate, { once: true }); }
  }
}
