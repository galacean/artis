export type SlidePage = { name: string; svg: string };

export const PAGE_LIMIT = 96;
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

export function orderedNames(files: string[], order?: string[]): string[] {
  const names = files.filter(name => /\.svg$/i.test(name));

  if (!names.length || names.length > PAGE_LIMIT || new Set(names).size !== names.length ||
      names.some(name => !/^[^/\\\p{Cc}]+\.svg$/iu.test(name) || name.startsWith('.') || name.length > 192)) {
    throw new Error(`Expected 1–${PAGE_LIMIT} distinct SVG pages directly inside the folder.`);
  }
  if (order) {
    if (order.length !== names.length || new Set(order).size !== names.length || order.some(name => !names.includes(name))) {
      throw new Error('The page order must list every SVG filename exactly once.');
    }

    return order;
  }
  const collator = new Intl.Collator('en', { numeric: true });

  return names.sort((a, b) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** Organize the validated and ordered SVG pages into a slideshow that can be read in sections. */
export function createSlidesWork(id: string, title: string, pages: SlidePage[]) {
  if (!ID_PATTERN.test(id) || !title.trim() || title.length > 160 || /\p{Cc}/u.test(title)) { throw new Error('Invalid deck ID or title.'); }
  const root = 'output/' + id;
  const names = pages.map(page => page.name);

  orderedNames(names, names);
  const slides = names.map(name => ({ src: 'svg_final/' + name }));
  const files: Record<string, string> = {};

  pages.forEach((page, index) => { files[root + '/' + slides[index].src] = page.svg; });
  files[root + '/deck.json'] = JSON.stringify({ slides }, null, 2) + '\n';
  files['works/' + id + '.tsx'] = `export default <Document id="${id}" title={${JSON.stringify(title.trim())}} type="slides.deck" root="${root}" src="${root}/deck.json" />;\n`;

  return files;
}
