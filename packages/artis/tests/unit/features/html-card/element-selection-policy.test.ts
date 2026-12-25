// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { HtmlElementTargeting } from '../../../../src/features/html-card/element-targeting-runtime';
import { matchesElementSelectionPolicy } from '../../../../src/features/html-card/element-selection-policy';

describe('business element selection policies', () => {
  it('excludes the entire SVG subtree in HTML editing, including foreignObject HTML', () => {
    const host = document.createElement('div');

    host.innerHTML = '<p>Text</p><svg><g><path/></g><foreignObject><div>HTML</div></foreignObject></svg>';
    const html = {namespace:'html' as const,excludeSelector:'svg'};

    expect(matchesElementSelectionPolicy(host.querySelector('p')!,html)).toBe(true);
    for (const element of host.querySelectorAll('svg, svg *')) {
      expect(matchesElementSelectionPolicy(element,html)).toBe(false);
    }
    const svg = {namespace:'svg' as const,excludeSelector:'defs'};

    expect(matchesElementSelectionPolicy(host.querySelector('path')!,svg)).toBe(true);
    expect(matchesElementSelectionPolicy(host.querySelector('p')!,svg)).toBe(false);
  });
  it('rejects excluded direct selections and forged runtime selections', () => {
    const iframe = document.createElement('iframe');

    document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML='<p id="html">Text</p><svg id="svg"><path id="path"/></svg>';
    const session = new HtmlElementTargeting(iframe,{namespace:'html',excludeSelector:'svg',selectableRoot:'body',sourceFile:'test.html'});

    session.attach();
    const selected = vi.fn();

    session.on('selectionchange',selected);
    expect(session.selectElement(iframe.contentDocument!.getElementById('html')!)).toBe(true);
    expect(session.selectElement(iframe.contentDocument!.getElementById('svg')!)).toBe(false);
    expect(session.selectElement(iframe.contentDocument!.getElementById('path')!)).toBe(false);
    expect(session.selectElement(document.body)).toBe(false);
    window.dispatchEvent(new MessageEvent('message',{source:iframe.contentWindow,data:{source:'artis-html-element-targeting-runtime',type:'html-element-targeting-select',target:{selector:'#path'}}}));
    expect(session.getSelection()).toBeNull();
    expect(selected).toHaveBeenLastCalledWith(null);
    session.destroy();iframe.remove();
  });
  it('allows a separate SVG-only session without making HTML selectable', () => {
    const iframe = document.createElement('iframe');

document.body.append(iframe);
    iframe.contentDocument!.body.innerHTML='<p id="html">Text</p><svg><defs><path id="definition"/></defs><path id="path"/></svg>';
    const session = new HtmlElementTargeting(iframe,{namespace:'svg',excludeSelector:'defs',selectableRoot:'body',sourceFile:'test.html'});

    expect(session.selectElement(iframe.contentDocument!.getElementById('html')!)).toBe(false);
    expect(session.selectElement(iframe.contentDocument!.getElementById('definition')!)).toBe(false);
    expect(session.selectElement(iframe.contentDocument!.getElementById('path')!)).toBe(true);
    iframe.remove();
  });
});
