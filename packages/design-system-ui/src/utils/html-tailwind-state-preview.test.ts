// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import {
  clearHtmlTailwindStatePreview,
  HTML_TAILWIND_STATE_PREVIEW_CLASS,
  renderHtmlTailwindContextPreview,
} from './html-tailwind-state-preview';

describe('HTML Tailwind state preview', () => {
  it('leaves the natural responsive cascade untouched in the default context', () => {
    document.head.innerHTML = '<style>.text-lg{font-size:18px}@media(min-width:768px){.md\\:text-6xl{font-size:60px}}</style>';
    const element = document.createElement('h1');

    element.className = 'text-lg md:text-6xl';
    document.body.append(element);
    const original = element.outerHTML;

    renderHtmlTailwindContextPreview(element, { breakpoint: 'base', state: 'default' });

    expect(element.outerHTML).toBe(original);
    expect(document.getElementById('artis-html-tailwind-state-preview-style')).toBeNull();
  });

  it('removes an explicit preview when returning to the natural default context', () => {
    document.head.innerHTML = '<style>.text-lg{font-size:18px}@media(min-width:768px){.md\\:text-6xl{font-size:60px}}</style>';
    const element = document.createElement('h1');

    element.className = 'text-lg md:text-6xl';
    document.body.append(element);
    renderHtmlTailwindContextPreview(element, { breakpoint: 'md', state: 'default' });
    expect(element.classList.contains(HTML_TAILWIND_STATE_PREVIEW_CLASS)).toBe(true);

    renderHtmlTailwindContextPreview(element, { breakpoint: 'base', state: 'default' });

    expect(element.className).toBe('text-lg md:text-6xl');
    expect(document.getElementById('artis-html-tailwind-state-preview-style')).toBeNull();
  });

  it('forces and clears an authored hover utility', () => {
    document.head.innerHTML = '<style>.hover\\:text-red:hover{color:rgb(255,0,0)}</style>';
    const element = document.createElement('div');

    element.className = 'hover:text-red';
    document.body.append(element);

    renderHtmlTailwindContextPreview(element, { breakpoint: 'base', state: 'hover' });

    expect(element.classList.contains(HTML_TAILWIND_STATE_PREVIEW_CLASS)).toBe(true);
    expect(document.getElementById('artis-html-tailwind-state-preview-style')?.textContent)
      .toContain(`.hover\\:text-red.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);

    clearHtmlTailwindStatePreview(element);
    expect(element.className).toBe('hover:text-red');
    expect(document.getElementById('artis-html-tailwind-state-preview-style')).toBeNull();
  });

  it('forces a responsive utility outside its media query', () => {
    document.head.innerHTML = '<style>@media (min-width:768px){.md\\:text-blue{color:blue}}</style>';
    const element = document.createElement('div');

    element.className = 'text-red md:text-blue';
    document.body.append(element);

    renderHtmlTailwindContextPreview(element, {
      breakpoint: 'md',
      state: 'default',
    });

    const css = document.getElementById('artis-html-tailwind-state-preview-style')?.textContent ?? '';

    expect(css).toContain(`.md\\:text-blue.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).not.toContain('@media');
  });

  it('forces the exact breakpoint and state combination', () => {
    document.head.innerHTML = [
      '<style>',
      '.hover\\:text-red:hover{color:red}',
      '@media (min-width:768px){.md\\:hover\\:text-blue:hover{color:blue}}',
      '</style>',
    ].join('');
    const element = document.createElement('div');

    element.className = 'hover:text-red md:hover:text-blue';
    document.body.append(element);

    renderHtmlTailwindContextPreview(element, {
      breakpoint: 'md',
      state: 'hover',
    });

    const css = document.getElementById('artis-html-tailwind-state-preview-style')?.textContent ?? '';

    expect(css).toContain(`.md\\:hover\\:text-blue.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).toContain(`.hover\\:text-red.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).not.toContain('@media');
  });

  it('forces the complete responsive cascade through the selected breakpoint', () => {
    document.head.innerHTML = [
      '<style>',
      '.text-red{color:red}',
      '@media (min-width:640px){.sm\\:text-green{color:green}}',
      '@media (min-width:768px){.md\\:text-blue{color:blue}}',
      '@media (min-width:1024px){.lg\\:text-black{color:black}}',
      '</style>',
    ].join('');
    const element = document.createElement('div');

    element.className = 'text-red sm:text-green md:text-blue lg:text-black dark:text-white';
    document.body.append(element);

    renderHtmlTailwindContextPreview(element, {
      breakpoint: 'md',
      state: 'default',
    });

    const css = document.getElementById('artis-html-tailwind-state-preview-style')?.textContent ?? '';

    expect(css).toContain(`.text-red.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).toContain(`.sm\\:text-green.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).toContain(`.md\\:text-blue.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
    expect(css).not.toContain('.lg\\:text-black');
    expect(css).not.toContain('.dark\\:text-white');
    expect(css).not.toContain('@media');
  });

  it('retries after the Tailwind runtime generates a new utility', async () => {
    document.head.innerHTML = '';
    const element = document.createElement('div');

    element.className = 'md:hover:text-blue';
    document.body.append(element);

    renderHtmlTailwindContextPreview(element, {
      breakpoint: 'md',
      state: 'hover',
    });
    expect(document.getElementById('artis-html-tailwind-state-preview-style')).toBeNull();

    const style = document.createElement('style');

    style.textContent = '@media (min-width:768px){.md\\:hover\\:text-blue:hover{color:blue}}';
    document.head.append(style);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(document.getElementById('artis-html-tailwind-state-preview-style')?.textContent)
      .toContain(`.md\\:hover\\:text-blue.${HTML_TAILWIND_STATE_PREVIEW_CLASS}`);
  });
});
