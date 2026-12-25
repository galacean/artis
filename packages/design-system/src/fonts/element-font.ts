import { createWebFontLoadPlan } from './load-plan';
import { getFontFamily } from './catalog';
import type { WebFontLoadPlan } from './types';
import { splitFontFamilies } from './font-stack';
import { resolveElementCssVariables } from '../element-style-inspection';

/** The resource is editable to restore the style when the font is changed, allowing for undo and redo operations. */
export type ElementFontResources = { undo: () => void; redo: () => void }
type FontStylesheet = { link: HTMLLinkElement; ready: Promise<void>; users: number; owned: boolean }
const registries = new WeakMap<Document, Map<string, FontStylesheet>>();

/** Load the font in the document that contains the target element, preserving the style sheet dependencies that can be undone or redone by the user. */
export async function prepareElementFont (
  element: Element,
  fontStack: string,
  options: { resolveStylesheets: (plan: WebFontLoadPlan) => readonly string[]; timeoutMs?: number },
): Promise<ElementFontResources> {
  const targetDocument = element.ownerDocument;
  const resolved = resolveElementCssVariables(fontStack, element)?.trim();

  if (!resolved) {
    throw new Error('无法读取字体设置，请更换字体或检查设计规范');
  }
  const families = splitFontFamilies(resolved);
  const fonts = families.flatMap(family => {
    const font = getFontFamily(family);

    return font ? [font] : [];
  });
  const primary = families[0];
  const system = /^(?:system-ui|sans-serif|serif|monospace|cursive|fantasy|ui-\w+|emoji|math|fangsong|Arial|Helvetica(?: Neue)?|Times New Roman|Georgia|Verdana|Tahoma|Courier New|PingFang SC|Microsoft YaHei|Songti SC|SimSun|STSong|STHeiti|-apple-system|BlinkMacSystemFont|Segoe UI)$/i;
  const existingFaces: string[] = [];

  targetDocument.fonts?.forEach?.(face => existingFaces.push(...splitFontFamilies(face.family)));
  if (primary && !getFontFamily(primary) && !system.test(primary) && !existingFaces.some(family => family.toLowerCase() === primary.toLowerCase())) {
    throw new Error(`字体“${primary}”不在字库中，且页面未提供字体资源，请选择其它字体`);
  }
  if (!fonts.length && (!primary || system.test(primary))) {
    return { undo: () => undefined, redo: () => undefined };
  }
  const fontSet = targetDocument.fonts;

  if (!fontSet) {
    throw new Error('当前文档不支持字体加载');
  }
  const plan = createWebFontLoadPlan(fonts.map(font => ({ family: font.family, role: 'body', weights: font.weights, styles: font.styles })));
  const urls = [...new Set(options.resolveStylesheets(plan))].map(url => {
    const href = new URL(url, targetDocument.baseURI);

    if (!['https:', 'http:'].includes(href.protocol)) {
      throw new Error('无效的字体资源地址');
    }

    return href;
  });

  if (fonts.length && !urls.length) {
    throw new Error('未配置字体资源地址');
  }
  let registry = registries.get(targetDocument);

  if (!registry) {
    registry = new Map();
    registries.set(targetDocument, registry);
  }
  const entries: FontStylesheet[] = [];
  let active = true;
  const undo = () => {
    if (!active) {
      return;
    }
    active = false;
    entries.forEach(entry => {
      entry.users -= 1;
      if (!entry.users && entry.owned) {
        entry.link.remove();
        if (registry?.get(entry.link.href) === entry) {
          registry.delete(entry.link.href);
        }
      }
    });
  };
  const redo = () => {
    if (active) {
      return;
    }
    active = true;
    entries.forEach((entry, index) => {
      const current = registry?.get(entry.link.href) ?? entry;

      entries[index] = current;
      registry?.set(current.link.href, current);
      current.users += 1;
      if (!current.link.isConnected) {
        targetDocument.head.append(current.link);
      }
    });
  };

  try {
    for (const href of urls) {
      let entry = registry.get(href.href);

      if (!entry) {
        const existing = Array.from(targetDocument.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find(
          link => link.href === href.href,
        );
        const link = existing ?? targetDocument.createElement('link');
        const ready = existing?.sheet
          ? Promise.resolve()
          : new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => {
              finish(new Error('字体加载超时，请重试'));
            }, options.timeoutMs ?? 15000);
            const onLoad = () => {
              finish();
            };
            const onError = () => {
              finish(new Error('字体资源加载失败，请重试'));
            };
            const finish = (error?: Error) => {
              clearTimeout(timer);
              link.removeEventListener('load', onLoad);
              link.removeEventListener('error', onError);
              if (error) {
                reject(error);
              } else {
                resolve();
              }
            };

            link.addEventListener('load', onLoad);
            link.addEventListener('error', onError);
          });

        entry = { link, ready, users: 0, owned: !existing };
        registry.set(href.href, entry);
        if (!existing) {
          link.rel = 'stylesheet';
          link.href = href.href;
          link.setAttribute('data-element-editor-font', families.join(', '));
          targetDocument.head.append(link);
        }
      }
      entry.users += 1;
      entries.push(entry);
      if (!entry.link.isConnected) {
        targetDocument.head.append(entry.link);
      }
    }
    const load = async () => {
      await Promise.all(entries.map(entry => entry.ready));
      const style = targetDocument.defaultView?.getComputedStyle(element);
      const loadFamilies = [...new Set([...fonts.map(font => font.family), ...families.filter(family => existingFaces.includes(family))])];

      await Promise.all(loadFamilies.map(async family => {
        const faces = await fontSet.load(
          `${style?.fontStyle === 'italic' ? 'italic' : 'normal'} ${style?.fontWeight || '400'} 16px ${JSON.stringify(family)}`,
          `${element.textContent ?? ''} Aa`,
        );

        if (!faces.length) {
          throw new Error(`字体“${family}”未能加载，请重试`);
        }
      }));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      await Promise.race([
        load(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error('字体加载超时，请重试'));
          }, options.timeoutMs ?? 15000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }

    return { undo, redo };
  } catch (error) {
    undo();
    entries.forEach(entry => {
      if (!entry.users) {
        registry?.delete(entry.link.href);
      }
    });
    throw error;
  }
}
