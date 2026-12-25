import { parseDesignSystemMarkdown } from '@galacean/design-system';

const sources = import.meta.glob<string>('../design-md/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export const DESIGN_MD_SAMPLES = Object.entries(sources)
  .map(([path, source]) => {
    const filename = path.slice(path.lastIndexOf('/') + 1);

    return {
      id: filename.replace(/\.md$/i, ''),
      label: parseDesignSystemMarkdown(source).title,
      filename,
      source,
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label));
