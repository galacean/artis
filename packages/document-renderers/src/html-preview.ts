import { createDocumentFileUrlFactory, normalizeDocumentFiles, transformHTMLDocument } from '@galacean/artis-app-client/renderer';
/** Generate an HTML preview document from a virtual file collection, removing script and inline event contents from the input document, and rewriting resource references. Pass `selectionToken` to inject a selector script. The host should use an isolated preview environment. */
export function buildHTMLPreview(entry: string, files: Record<string, string>, daemonOrigin: string, selectionToken?: string): string {
  const source = files[entry] ?? '';
  const parsed = new DOMParser().parseFromString(source, 'text/html');

  parsed.querySelectorAll('meta[http-equiv],base,iframe,object,embed,script').forEach(element => element.remove());
  for (const element of parsed.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name)) {
        element.removeAttribute(attribute.name);
      }
    }
    if (selectionToken) {
      const segments: string[] = [];
      let current: Element | null = element;

      while (current && current.tagName !== 'HTML') {
        const tag = current.tagName.toLowerCase();
        const siblings = current.parentElement ? [...current.parentElement.children].filter(value => value.tagName === current!.tagName) : [current];

        segments.unshift(`${tag}:nth-of-type(${siblings.indexOf(current) + 1})`);
        current = current.parentElement;
      }
      element.setAttribute('data-artis-source-selector', segments.join(' > '));
    }
  }
  const factory = createDocumentFileUrlFactory(normalizeDocumentFiles(files));
  const resolve = (value: string, from: string): string => {
    try {
      const path = decodeURIComponent(new URL(value, `https://document.invalid/${from}`).pathname.slice(1));

      if (files[path]?.startsWith('data:')) {
        return files[path];
      }
    } catch { /* Fall back to the native document transformer. */ }

    return factory(value, from);
  };
  const html = transformHTMLDocument(entry, parsed.documentElement.outerHTML, resolve);
  const policy = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' data:; img-src data: blob: ${daemonOrigin}; font-src data: ${daemonOrigin}; media-src data: ${daemonOrigin}; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const picker = selectionToken ? `<script>document.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();var t=e.target.closest('[data-artis-source-selector]');if(!t)return;document.querySelectorAll('[data-artis-selected]').forEach(function(v){v.style.outline='';v.removeAttribute('data-artis-selected')});t.setAttribute('data-artis-selected','');t.style.outline='2px solid #16825a';parent.postMessage({token:${JSON.stringify(selectionToken)},selector:t.getAttribute('data-artis-source-selector'),text:t.children.length===0?t.textContent:null},'*')},true)</script>` : '';

  return html.replace(/<head[^>]*>/i, value => `${value}<meta http-equiv="Content-Security-Policy" content="${policy}">${picker}`);
}
