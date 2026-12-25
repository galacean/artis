// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareElementFont } from './element-font';

afterEach(() => {
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});
function setup () {
  const element = document.createElement('p');

  element.textContent = 'Hello 字体';
  document.body.append(element);
  const load = vi.fn().mockResolvedValue([{}]);

  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });

  return { element, load };
}
const resolveStylesheets = () => ['https://example.com/font.css'];

describe('element font dependencies', () => {
  it('loads in the edited iframe document and keeps dependencies through serialization and history', async () => {
    const { element, load } = setup();
    const pending = prepareElementFont(element, 'Roboto, sans-serif', { resolveStylesheets });
    const link = document.querySelector('link')!;

    expect(link.ownerDocument).toBe(element.ownerDocument);
    expect(load).not.toHaveBeenCalled();
    link.dispatchEvent(new Event('load'));
    const resources = await pending;

    expect(load).toHaveBeenCalledWith(expect.stringContaining('"Roboto"'), expect.stringContaining('字体'));
    expect(document.documentElement.outerHTML).toContain('https://example.com/font.css');
    resources.undo();
    expect(link.isConnected).toBe(false);
    resources.redo();
    expect(link.isConnected).toBe(true);
    resources.undo();
  });
  it('retains a shared dependency until the last edit is undone', async () => {
    const { element } = setup();
    const first = prepareElementFont(element, 'Roboto', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('load'));
    const a = await first;
    const b = await prepareElementFont(element, 'Roboto', { resolveStylesheets });

    expect(document.querySelectorAll('link')).toHaveLength(1);
    a.undo();
    expect(document.querySelector('link')).not.toBeNull();
    b.undo();
    expect(document.querySelector('link')).toBeNull();
  });
  it('removes failed resources and allows retry without changing the font style', async () => {
    const { element } = setup();
    const before = element.outerHTML;
    const first = prepareElementFont(element, 'Roboto', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('error'));
    await expect(first).rejects.toThrow('加载失败');
    expect(element.outerHTML).toBe(before);
    expect(document.querySelector('link')).toBeNull();
    const retry = prepareElementFont(element, 'Roboto', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('load'));
    const resources = await retry;

    resources.undo();
  });
  it('reports a font file failure even after its stylesheet loads', async () => {
    const { element, load } = setup();

    load.mockResolvedValue([]);
    const pending = prepareElementFont(element, 'Roboto', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow('未能加载');
    expect(document.querySelector('link')).toBeNull();
  });
  it('does not request web resources for system font stacks', async () => {
    const { element, load } = setup();

    await prepareElementFont(element, 'system-ui, sans-serif', { resolveStylesheets });
    expect(load).not.toHaveBeenCalled();
    expect(document.querySelector('link')).toBeNull();
  });
  it('loads every catalog family in a variable stack and leaves the variable untouched', async () => {
    const { element, load } = setup();

    element.style.setProperty('--body-font', 'Roboto, "Noto Sans SC", sans-serif');
    element.style.fontFamily = 'var(--body-font)';
    const resolver = vi.fn(plan => plan.families.map((font: { family: string }) => `https://example.com/${encodeURIComponent(font.family)}.css`));
    const pending = prepareElementFont(element, 'var(--body-font)', { resolveStylesheets: resolver });

    expect(resolver.mock.calls[0][0].families.map((font: { family: string }) => font.family)).toEqual(['Noto Sans SC', 'Roboto']);
    expect(document.querySelectorAll('link')).toHaveLength(2);
    document.querySelectorAll('link').forEach(link => link.dispatchEvent(new Event('load')));
    const resources = await pending;

    expect(load).toHaveBeenCalledTimes(2);
    expect(element.style.fontFamily).toBe('var(--body-font)');
    expect(document.documentElement.outerHTML).toContain('Noto%20Sans%20SC.css');
    resources.undo();
    expect(document.querySelector('link')).toBeNull();
    resources.redo();
    expect(document.querySelectorAll('link')).toHaveLength(2);
  });
  it('uses a variable fallback but rejects a missing or cyclic font without rewriting it', async () => {
    const { element } = setup();
    const pending = prepareElementFont(element, 'var(--missing, Roboto)', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('load'))
    ;(await pending).undo();
    element.style.setProperty('--loop', 'var(--loop)');
    await expect(prepareElementFont(element, 'var(--loop)', { resolveStylesheets })).rejects.toThrow('无法读取字体');
    await expect(prepareElementFont(element, 'var(--missing)', { resolveStylesheets })).rejects.toThrow('无法读取字体');
    expect(document.querySelector('link')).toBeNull();
  });
  it('rejects an unavailable custom family but permits page-provided font faces', async () => {
    const { element, load } = setup();

    await expect(prepareElementFont(element, 'Company Font, sans-serif', { resolveStylesheets })).rejects.toThrow('页面未提供字体资源');
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load, forEach: (callback: (font: { family: string }) => void) => callback({ family: 'Company Font' }) } });
    await prepareElementFont(element, 'Company Font, sans-serif', { resolveStylesheets: () => [] });
    expect(load).toHaveBeenCalledWith(expect.stringContaining('"Company Font"'), expect.any(String));
    expect(document.querySelector('link')).toBeNull();
  });
  it('rolls back the whole stack if any family fails, including its fallback', async () => {
    const { element, load } = setup();

    load.mockImplementation((font: string) => Promise.resolve(font.includes('Noto Sans SC') ? [] : [{}]));
    const pending = prepareElementFont(element, 'Roboto, Noto Sans SC', { resolveStylesheets });

    document.querySelector('link')!.dispatchEvent(new Event('load'));
    await expect(pending).rejects.toThrow('Noto Sans SC');
    expect(document.querySelector('link')).toBeNull();
    expect(element.style.fontFamily).toBe('');
  });
});
