import { describe, expect, test, vi } from 'vitest';

import {
  applyDesignSystemRuntimePayloadToDocument,
  applyOrDispatchDesignSystemRuntimePayload,
  buildDesignSystemRuntimePayload,
  buildDesignSystemRuntimePayloadFromReport,
  generateThemeFromSeed,
  parseDesignMd,
  patchHtmlDesignSystemPayload,
  updateThemeColor,
} from './index';
import type { DesignMdLintArtifact } from './index';

const lint: DesignMdLintArtifact = {
  summary: { errors: 0, warnings: 0, infos: 0 },
  sections: [],
  documentSections: [],
  tokens: {
    name: 'Runtime test',
    colors: { primary: '#345DFF' },
    typography: {
      heading: { fontFamily: 'Inter', fontSize: '32px' },
      body: { fontFamily: 'Inter', fontSize: '16px' },
    },
    rounded: { DEFAULT: '12px', md: '12px' },
    spacing: {},
    components: {},
  },
  tailwindConfig: null,
};

describe('Tailwind-only design system runtime', () => {
  test('builds concrete Tailwind values without runtime variable tokens', () => {
    const parsed = parseDesignMd(lint);
    const theme = generateThemeFromSeed({
      seedColor: '#08A750',
      typographyProfile: { tone: 'vintage', familyPreference: 'serif' },
      cornerRadius: { md: '2px' },
    });
    const payload = buildDesignSystemRuntimePayload(
      parsed,
      theme,
    );
    const serialized = JSON.stringify(payload);

    expect(payload.tailwindConfig?.theme.extend.colors?.hm).toBeUndefined();
    expect(payload.tailwindConfig?.theme.extend.fontFamily?.['hm-headline']).toBeUndefined();
    expect(payload.tailwindConfig?.theme.extend.fontFamily?.heading).toBeDefined();
    expect(payload.tailwindConfig?.theme.extend.borderRadius?.['hm-md']).toBeUndefined();
    expect(serialized).toContain('2px');
    expect(serialized).toContain('Noto Serif SC');
  });

  test('replaces stale root semantics when a bright primary color is applied', () => {
    const parsed = parseDesignMd(lint);
    const generated = generateThemeFromSeed({ seedColor: '#FFD100', typographyTheme: 'futuristic' });
    const theme = updateThemeColor({ theme: generated, colorKey: 'primary', color: '#FFD100' });
    const payload = buildDesignSystemRuntimePayload(parsed, theme);
    const extend = payload.tailwindConfig?.theme.extend;

    expect(extend?.colors?.primary).toBe('#ffd100');
    expect(extend?.colors?.['on-primary']).toBe('#0a0d12');
    expect(extend?.colors?.hm).toBeUndefined();
    expect(extend?.fontFamily?.heading).toContain('ZCOOL QingKe HuangYou');
  });

  test('normalizes report Tailwind config', () => {
    const payload = buildDesignSystemRuntimePayloadFromReport({
      tailwindConfig: { theme: { extend: { colors: { primary: '#345DFF' } } } },
    });

    expect(payload.tailwindConfig).toMatchObject({ darkMode: 'class' });
    const extend = payload.tailwindConfig?.theme.extend;

    expect(extend?.colors?.hm).toBeUndefined();
    expect(extend?.fontFamily?.['hm-headline']).toBeUndefined();
    expect(extend?.borderRadius?.['hm-md']).toBeUndefined();
  });

  test('patches the canonical Tailwind config and theme mode', () => {
    const payload = buildDesignSystemRuntimePayloadFromReport({
      tailwindConfig: { theme: { extend: { colors: { primary: '#08A750' } } } },
    });
    const result = patchHtmlDesignSystemPayload(
      '<!doctype html><html class="dark"><head><script id="tailwind-config"></script><script src="https://cdn.tailwindcss.com"></script></head><body></body></html>',
      payload,
    );

    expect(result.html).toContain('window.tailwind.config');
    expect(result.html).toContain('#08A750');
    expect(result.html).toContain('<html class="light">');
  });

  test('applies to a same-origin document and only falls back to postMessage when unavailable', () => {
    const payload = buildDesignSystemRuntimePayloadFromReport({
      tailwindConfig: { theme: { extend: {} } },
    });
    const elements = new Map<string, { id: string; textContent: string }>();

    elements.set('tailwind-config', { id: 'tailwind-config', textContent: '' });
    const head = { appendChild: (element: { id: string; textContent: string }) => elements.set(element.id, element) };
    const root = {
      classList: { add: vi.fn(), remove: vi.fn() },
      setAttribute: vi.fn(),
    };
    const document = {
      createElement: () => ({ id: '', textContent: '' }),
      documentElement: root,
      getElementById: (id: string) => elements.get(id) ?? null,
      head,
      getElementsByTagName: () => [],
      querySelectorAll: () => [],
    } as unknown as Document;
    const postMessage = vi.fn();

    expect(applyOrDispatchDesignSystemRuntimePayload(document, { postMessage } as unknown as Window, payload)).toBe(true);
    expect(elements.get('tailwind-config')?.textContent).toContain('window.tailwind.config');
    expect(postMessage).not.toHaveBeenCalled();

    expect(applyOrDispatchDesignSystemRuntimePayload(undefined, { postMessage } as unknown as Window, payload)).toBe(true);
    expect(postMessage).toHaveBeenCalledOnce();
  });

  test('synchronizes managed font stylesheets during live runtime updates', () => {
    const links: {
      attributes: Record<string, string>;
      getAttribute: (name: string) => string | null;
      parentNode?: { removeChild: (element: unknown) => void };
      setAttribute: (name: string, value: string) => void;
    }[] = [];
    const head = {
      appendChild: (element: (typeof links)[number]) => {
        element.parentNode = {
          removeChild: () => {
            const index = links.indexOf(element);

            if (index >= 0) {
              links.splice(index, 1);
            }
          },
        };
        links.push(element);
      },
    };
    const document = {
      createElement: () => {
        const attributes: Record<string, string> = {};

        return {
          attributes,
          getAttribute: (name: string) => attributes[name] ?? null,
          setAttribute: (name: string, value: string) => {
            attributes[name] = value;
          },
        };
      },
      documentElement: {
        classList: { add: vi.fn(), remove: vi.fn() },
        setAttribute: vi.fn(),
      },
      getElementById: () => null,
      getElementsByTagName: () => [],
      head,
      querySelectorAll: () => links,
    } as unknown as Document;

    const firstUrl = 'https://fonts.example.com/first.css';
    const secondUrl = 'https://fonts.example.com/second.css';

    applyDesignSystemRuntimePayloadToDocument(document, {
      fontStylesheets: [firstUrl, firstUrl, 'javascript:alert(1)'],
      tailwindConfig: null,
      themeMode: 'light',
    });
    expect(links.map(link => link.attributes.href)).toEqual([firstUrl]);

    applyDesignSystemRuntimePayloadToDocument(document, {
      fontStylesheets: [secondUrl],
      tailwindConfig: null,
      themeMode: 'light',
    });
    expect(links.map(link => link.attributes.href)).toEqual([secondUrl]);
    expect(links[0]?.attributes['data-hm-font-stylesheet']).toBe('');
    expect(links[0]?.attributes.rel).toBe('stylesheet');
  });
});
