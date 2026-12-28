import type { DocumentContext } from '@galacean/artis-app-client/renderer';
import type { PluginManifest } from '@galacean/artis-app-protocol';
import type { DocumentRendererPlugin } from '@galacean/artis-app-client/renderer';
import { locales } from './locales.js';
import type { CanvasActionProvider } from '../canvas-actions.js';

/** Declare a list of plugins for presentation tools, skills, and types of slides.deck documents. */
export const slides: PluginManifest = {
  description: locales.en.description, descriptionKey: 'description', locales,
  apiVersion: 1, id: 'slides', label: 'SVG Slides', version: '1.0.0',
  skills: ['slides'],
  tools: [{ name: 'slides_publish', scopes: ['slides:write'] }],
  instructions: 'For slides, presentations, PPT or an exported svg_final folder, read the slides Skill. Use slides_publish once to create one paginated work. Skip planning files and routine confirmations. Do not create separate cards for the pages.',
  views: [{
    type: 'slides.deck', entryTypes: ['application/json'],
    example: 'export default <Document id="deck" type="slides.deck" src="output/deck/deck.json" root="output/deck" />;\ndeck.json: {"slides":[{"src":"svg_final/01.svg"}]}',
    resources: { list: 'slides', path: 'src', mediaTypes: ['image/svg+xml'] },
  }],
};

async function slidePages({ document, resources, signal }: DocumentContext): Promise<string[]> {
  const deck = JSON.parse(await resources.readText(document.entry, signal)) as { slides: { src: string }[] };
  const pages = deck.slides.map(page => document.entry.slice(0, document.entry.lastIndexOf('/') + 1) + page.src.replace(/^\.\//, ''));

  if (!pages.length || pages.some(name => !document.files.some(file => file.path === name && file.mediaType === 'image/svg+xml'))) {
    throw new Error('Invalid presentation resources');
  }

  return pages;
}

export const slideActions: CanvasActionProvider = item => {
  const work = item.extension?.artisWorkspace as { viewType?: string } | undefined;

  if (work?.viewType !== 'slides.deck') { return []; }

  return (['PPTX', 'ZIP'] as const).map(format => ({
    id: format.toLowerCase(), label: format, icon: format === 'PPTX' ? 'export' : 'zip', group: 'export',
    placements: ['toolbar', 'context-menu'],
    async run(context) {
      const document = context.document();
      const { signal, resources, archive } = document;
      const title = document.document.title;

      if (format === 'ZIP' && !archive) { throw new Error('Archive unavailable'); }
      const blob = format === 'ZIP' ? await archive!(signal) :
        await (await import('./export.js')).exportPresentation(title, await slidePages(document), resources, signal);

      context.download(title.replace(/[\\/:*?"<>|]/g, '-') + '.' + format.toLowerCase(), blob);
    },
  }));
};

/** Load the entry list for the slideshow and display the SVG pages of the reading plugin in sequence. */
export const slidesReader: DocumentRendererPlugin = {
  id: 'slides.reader', label: slides.label, source: 'official', priority: 100,
  target: 'document', viewTypes: ['slides.deck'], mediaTypes: [], capabilities: { read: true, edit: false },
  load: async () => ({ render: async ({ document, resources, signal, reportError, annotation }) => {
    const pages = await slidePages({ document, resources, signal });

    return { kind: 'dom', mount(container) {
      const doc = container.ownerDocument;
      const frame = doc.createElement('section');
      const controller = new AbortController();
      const lifetime = AbortSignal.any([signal, controller.signal]);

      frame.dataset.slideDeck = document.documentId;
      const image = doc.createElement('img');
      const nav = doc.createElement('nav');
      const counter = doc.createElement('output');
      const button = (label: string, step: number) => {
        const element = doc.createElement('button');

        element.type = 'button';
        element.textContent = label;
        element.className = 'secondary-button';
        element.onclick = () => show(index + step);

        return element;
      };
      let index = 0;
      let request = 0;
      const prev = button('←', -1);
      const next = button('→', 1);
      const show = (current: number): void => {
        index = Math.max(0, Math.min(current, pages.length - 1));
        const token = ++request;

        void resources.readText(pages[index], lifetime).then(source => {
          if (token !== request || lifetime.aborted) { return; }
          image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source);
        }).catch(error => {
          if (!lifetime.aborted && token === request) { reportError?.(error instanceof Error ? error : new Error(String(error))); }
        });
        image.alt = document.title + ' ' + (index + 1);
        counter.textContent = (index + 1) + ' / ' + pages.length;
        prev.disabled = index === 0;
        next.disabled = index === pages.length - 1;
        prev.setAttribute('aria-label', `← ${Math.max(1, index)} / ${pages.length}`);
        next.setAttribute('aria-label', `→ ${Math.min(pages.length, index + 2)} / ${pages.length}`);
      };

      image.onerror = () => { if (!lifetime.aborted) { reportError?.(new Error('Invalid SVG image.')); } };
      counter.setAttribute('aria-live', 'polite');
      frame.style.cssText = 'display:grid;grid-template-rows:minmax(0,1fr) auto;width:100%;height:100%;background:var(--panel)';
      image.style.cssText = 'width:100%;height:100%;object-fit:contain';
      nav.style.cssText = 'display:flex;align-items:center;gap:8px;justify-content:center;padding:6px;flex-wrap:wrap;direction:ltr';
      nav.append(prev, counter, next);
      const pageTarget = () => ({
        id: 'page-' + (index + 1), label: image.alt.slice(0, 200), role: 'slide',
        metadata: { page: index + 1, ...(pages[index].length <= 256 ? { source: pages[index] } : {}) },
      });
      const registration = annotation?.registerSurface({
        id: 'slides.page',
        hitTest: ([, y]) => y * frame.clientHeight < image.clientHeight ? pageTarget() : undefined,
      });

      if (registration && annotation) {
        const annotate = doc.createElement('button');

        annotate.type = 'button';
        annotate.className = 'secondary-button';
        annotate.textContent = annotation.label;
        annotate.onclick = () => { registration.request({ target: pageTarget() }); };
        nav.append(annotate);
      }
      if (frame.requestFullscreen) {
        const expand = doc.createElement('button');

        expand.type = 'button';
        expand.className = 'secondary-button';
        expand.textContent = '⛶';
        expand.setAttribute('aria-label', document.title + ' ⛶');
        expand.onclick = () => {
          const action = doc.fullscreenElement === frame ? doc.exitFullscreen() : frame.requestFullscreen();

          void action.then(() => frame.focus()).catch(() => { expand.disabled = true; });
        };
        nav.append(expand);
      }
      frame.append(image, nav);
      frame.tabIndex = 0;
      frame.onkeydown = event => {
        const jump: Record<string, number> = { ArrowLeft: index - 1, PageUp: index - 1, ArrowRight: index + 1, PageDown: index + 1, Home: 0, End: pages.length - 1 };

        if (!Object.hasOwn(jump, event.key)) { return; }
        event.preventDefault();
        event.stopPropagation();
        show(jump[event.key]);
      };
      show(0);
      container.append(frame);

      return () => { registration?.dispose(); controller.abort(); frame.remove(); };
    } };
  } }),
};
