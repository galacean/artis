// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createElementMutationSession } from './element-mutation-session';

describe('shared element mutation transactions', () => {
  it('treats equivalent CSS color notation as the same value and restores the initial declaration', () => {
    const element=document.createElement('div');

element.style.color='rgb(255, 0, 0)';element.style.width='20px';
    const original=element.getAttribute('style');
    const session=createElementMutationSession(element);

    expect(session.apply([{binding:{kind:'style',property:'color'},value:'#ff0000'}]).changed).toBe(false);
    session.apply([{binding:{kind:'style',property:'color'},value:'blue'}]);
    session.apply([{binding:{kind:'style',property:'color'},value:'#ff0000'}]);
    expect(session.isDirty).toBe(false);
    expect(element.getAttribute('style')).toBe(original);
  });
  it('does not rewrite a named Tailwind utility or track unchanged attributes', () => {
    const element = document.createElement('div');

    element.className = 'w-4';
    const session = createElementMutationSession(element);
    const result = session.apply([
      { binding: { kind: 'style', property: 'width' }, value: '1rem', options: { dialect: 'tailwind-v3' } },
    ]);

    expect(result.changed).toBe(false);
    expect(element.className).toBe('w-4');
    expect(session.getOriginalStyle('width')).toBeUndefined();
    expect(session.reset()).toBeNull();
  });
  it('rolls back failed batches and does not retain a failed original value', () => {
    const element = document.createElement('div');

    element.className = 'original';
    const session = createElementMutationSession(element);

    expect(() =>
      session.apply([
        { binding: { kind: 'style', property: 'color' }, value: 'red' },
        { binding: { kind: 'attribute', name: 'invalid name' }, value: 'bad' },
      ]),
    ).toThrow();
    expect(element.outerHTML).toBe('<div class="original"></div>');
    expect(session.getOriginalStyle('color')).toBeUndefined();
    expect(session.reset()).toBeNull();
  });

  it('validates destructive bindings before the first write', () => {
    const element = document.createElement('div');

    element.innerHTML = '<span>keep</span>';
    const child = element.firstChild;
    const session = createElementMutationSession(element);

    expect(() =>
      session.apply([
        { binding: { kind: 'attribute', name: 'title' }, value: 'new' },
        { binding: { kind: 'text' }, value: 'bad' },
      ]),
    ).toThrow('子元素');
    expect(element.firstChild).toBe(child);
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('takes transient class rules from the host and keeps current selection on undo', () => {
    const element = document.createElement('div');

    element.className = 'business editing-current';
    const session = createElementMutationSession(element, { transientClasses: ['editing-current'] });
    const transaction = session.apply([{ binding: { kind: 'style', property: 'color' }, value: 'red' }]);

    element.classList.remove('editing-current');
    transaction.undo();
    expect(element.className).toBe('business');
    element.classList.add('editing-current');
    transaction.redo();
    expect(element.className).toBe('business editing-current');
    expect(element.style.color).toBe('red');
  });

  it('resets only requested properties while preserving later unrelated edits', () => {
    const element = document.createElement('div');

    element.style.color = 'black';
    const session = createElementMutationSession(element);

    session.apply([{ binding: { kind: 'style', property: 'color' }, value: 'red' }]);
    session.apply([{ binding: { kind: 'style', property: 'width' }, value: '30px' }]);
    element.setAttribute('data-business', 'keep');
    const reset = session.reset([{ binding: { kind: 'style', property: 'color' } }]);

    expect(element.style.color).toBe('black');
    expect(element.style.width).toBe('30px');
    expect(element.getAttribute('data-business')).toBe('keep');
    reset?.undo();
    expect(element.style.color).toBe('red');
  });

  it('restores the original text node identity', () => {
    const element = document.createElement('span');
    const original = document.createTextNode('before');

    element.append(original);
    const transaction = createElementMutationSession(element).apply([{ binding: { kind: 'text' }, value: 'after' }]);

    transaction.undo();
    expect(element.firstChild).toBe(original);
    expect(original.nodeValue).toBe('before');
    transaction.redo();
    expect(element.textContent).toBe('after');
  });
});
