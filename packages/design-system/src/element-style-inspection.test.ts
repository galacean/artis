// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectElementStyleValue } from './element-style-inspection';
import { createElementMutationSession } from './element-mutation-session';
import { createHtmlStyleReadScope } from './html-style-authoring';

afterEach(() => {
  vi.restoreAllMocks();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.documentElement.style.cssText = '';
});
const context = { breakpoint: 'base' as const, state: 'default' as const };

function setup () {
  document.documentElement.style.fontSize = '16px';
  const element = document.createElement('div');

  element.style.width = '24px';
  element.style.fontSize = '12px';
  document.body.append(element);

  return element;
}
describe('authored value, computed result and token inspection', () => {
  it('expires a retained render scope before a later control-only render', async () => {
    const element = setup();
    const options = { readScope: createHtmlStyleReadScope() };

    expect(inspectElementStyleValue(element, 'width', '24px', options).computedValue).toBe('24px');
    await Promise.resolve();
    element.style.width = '48px';
    expect(inspectElementStyleValue(element, 'width', '48px', options).computedValue).toBe('48px');
  });
  it('shares computed reads in one pass and reads changed variables in the next pass', () => {
    const element = setup();

    element.style.height = '32px';
    element.style.setProperty('--space', '24px');
    const spy = vi.spyOn(window, 'getComputedStyle');
    const options = { readScope: createHtmlStyleReadScope() };

    expect(inspectElementStyleValue(element, 'width', 'var(--space)', options).resolved).toBe(true);
    expect(inspectElementStyleValue(element, 'height', '32px', options).computedValue).toBe('32px');
    expect(spy).toHaveBeenCalledTimes(1);
    element.style.width = '48px';
    element.style.removeProperty('--space');
    const next = { readScope: createHtmlStyleReadScope() };

    expect(inspectElementStyleValue(element, 'width', 'var(--space)', next).resolved).toBe(false);
    expect(inspectElementStyleValue(element, 'width', '48px', next).computedValue).toBe('48px');
  });
  it('restores a dynamic inline expression after subsequent token and literal edits',()=>{
    const element=setup();

element.style.width='calc(100% - 32px)';
    const session=createElementMutationSession(element);
    const binding={kind:'style' as const,property:'width'};
    const options={dialect:'tailwind-v3' as const,tailwindConfig:{theme:{spacing:{lg:'24px'}}}};

    session.apply([{binding,value:'368px',options}]);
    session.apply([{binding,value:'24px',options:{...options,tailwindClassToken:'w-lg'}}]);
    session.apply([{binding,value:'24px',options:{...options,detachToken:true}}]);
    session.reset([{binding,options}]);
    expect(element.style.width).toBe('calc(100% - 32px)');
    expect(element.getAttribute('class')).toBeNull();
    expect(session.isDirty).toBe(false);
  });
  it('offers all exact token matches without choosing a same-valued token automatically', () => {
    const element = setup();
    const before = element.outerHTML;
    const result = inspectElementStyleValue(element, 'width', '24px', {
      context,
      tailwindConfig: { theme: { spacing: { lg: '1.5rem', alias: '24px', em: '2em', near: '25px' } } },
    });

    expect(result.token).toBeUndefined();
    expect(result.matchingTokens.map(token => token.token)).toEqual(['lg', 'alias', 'em']);
    expect(result.computedValue).toBe('24px');
    expect(element.outerHTML).toBe(before);
  });
  it('distinguishes named token bindings from arbitrary Tailwind values', () => {
    const element = setup();

    element.style.removeProperty('width');
    element.className = 'w-lg';
    const options = { dialect: 'tailwind-v3' as const, context, tailwindConfig: { theme: { spacing: { lg: '24px' } } } };

    expect(inspectElementStyleValue(element, 'width', '24px', options).token?.token).toBe('lg');
    element.className = 'w-[24px]';
    expect(inspectElementStyleValue(element, 'width', '24px', options).token).toBeUndefined();
  });
  it('does not misreport a missing variable as the browser fallback size', () => {
    const element = setup();
    const missing = inspectElementStyleValue(element, 'width', 'var(--missing)');

    expect(missing.resolved).toBe(false);
    expect(missing.computedValue).toBeUndefined();
    expect(inspectElementStyleValue(element, 'width', 'var(--missing, 24px)').resolved).toBe(true);
  });
  it('recognizes an explicit variable token and reports an unresolved reference without replacing it', () => {
    const element = setup();

    element.style.setProperty('--spacing-lg', '24px');
    const options = { tailwindConfig: { theme: { spacing: { 'spacing-lg': '24px' } } } };

    expect(inspectElementStyleValue(element, 'width', 'var(--spacing-lg)', options).token?.token).toBe('spacing-lg');
    element.style.removeProperty('--spacing-lg');
    expect(inspectElementStyleValue(element, 'width', 'var(--spacing-lg)', options).resolved).toBe(false);
  });
  it('binds inline values to a named class and restores both sources on reset and history', () => {
    const element = setup();

    element.setAttribute('style','width:24px !important; font-size:12px');
    const before = element.outerHTML;
    const session = createElementMutationSession(element);
    const binding = { kind: 'style' as const, property: 'width' };
    const options = { dialect: 'tailwind-v3' as const, tailwindConfig: { theme: { spacing: { lg: '24px' } } } };
    const bound = session.apply([{ binding, value: '24px', options: { ...options, tailwindClassToken: 'w-lg' } }]);

    expect(element.className).toBe('w-lg');
    expect(element.style.width).toBe('');
    bound.undo();
    expect(element.outerHTML).toBe(before);
    bound.redo();
    expect(element.className).toBe('w-lg');
    session.reset([{ binding, options }]);
    expect(element.style.width).toBe('24px');
    expect(element.style.getPropertyPriority('width')).toBe('important');
    expect(element.style.fontSize).toBe('12px');
    expect(element.getAttribute('class')).toBeNull();
    expect(session.isDirty).toBe(false);
  });
  it('explicitly detaches a same-value token and supports undo and reset back to its binding', () => {
    const element = setup();

    element.style.removeProperty('width');
    element.className = 'w-lg';
    const session = createElementMutationSession(element);
    const binding = { kind: 'style' as const, property: 'width' };
    const options = { dialect: 'tailwind-v3' as const, tailwindConfig: { theme: { spacing: { lg: '24px' } } } };
    const fixed = session.apply([{ binding, value: '24px', options: { ...options, detachToken: true } }]);

    expect(fixed.changed).toBe(true);
    expect(element.className).toBe('w-[24px]');
    fixed.undo();
    expect(element.className).toBe('w-lg');
    fixed.redo();
    expect(element.className).toBe('w-[24px]');
    session.reset([{ binding, options }]);
    expect(element.className).toBe('w-lg');
  });
});
