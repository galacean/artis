import { describe, expect, it } from 'vitest';

import { acquireFontStylesheets } from './use-font-stylesheets';

describe('font stylesheet lifecycle', () => {
  it('deduplicates shared URLs and removes the link after the final release', () => {
    const links: { dataset: Record<string, string>; href: string; rel: string; remove: () => void }[] = [];
    const document = {
      createElement: () => {
        const link = {
          dataset: {},
          href: '',
          rel: '',
          remove: () => {
            const index = links.indexOf(link);

            if (index >= 0) {
              links.splice(index, 1);
            }
          },
        };

        return link;
      },
      head: { appendChild: (link: typeof links[number]) => links.push(link) },
    } as unknown as Document;

    const releaseFirst = acquireFontStylesheets(['https://font.test/a.css'], document);
    const releaseSecond = acquireFontStylesheets(['https://font.test/a.css'], document);

    expect(links).toHaveLength(1);
    releaseFirst();
    expect(links).toHaveLength(1);
    releaseSecond();
    expect(links).toHaveLength(0);
  });

  it('keeps custom stylesheet URLs as string values', () => {
    const links: { dataset: Record<string, string>; href: string; rel: string; remove: () => void }[] = [];
    const document = {
      createElement: () => {
        const link = {
          dataset: {},
          href: '',
          rel: '',
          remove: () => links.splice(links.indexOf(link), 1),
        };

        return link;
      },
      head: { appendChild: (link: typeof links[number]) => links.push(link) },
    } as unknown as Document;
    const url = 'https://fonts.example.test/css2?family=Noto+Sans+SC:wght@400;700&display=swap';

    const release = acquireFontStylesheets([url, url], document);

    expect(links).toHaveLength(1);
    expect(links[0]?.href).toBe(url);
    release();
    expect(links).toHaveLength(0);
  });
});
