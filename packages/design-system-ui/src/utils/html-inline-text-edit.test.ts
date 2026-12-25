// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { startHtmlInlineTextEdit } from './html-inline-text-edit';

describe('HTML inline text edit', () => {
  it('commits text while preserving existing br attributes', () => {
    const element = document.createElement('h1');

    element.innerHTML = '第一行<br class="hidden md:block">第二行';
    document.body.append(element);
    const onCommit = vi.fn();
    const session = startHtmlInlineTextEdit(element, { onCommit });

    element.textContent = '新第一行\n新第二行';

    session.commit();

    expect(element.innerHTML).toBe('新第一行<br class="hidden md:block">新第二行');
    expect(element.hasAttribute('contenteditable')).toBe(false);
    expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({
      beforeHtml: '第一行<br class="hidden md:block">第二行',
      value: '新第一行\n新第二行',
    }));
  });

  it('restores original HTML on Escape', () => {
    const element = document.createElement('p');

    element.innerHTML = '<strong>原文</strong>';
    document.body.append(element);
    const session = startHtmlInlineTextEdit(element);

    element.textContent = '修改中';

    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(session.isActive()).toBe(false);
    expect(element.innerHTML).toBe('<strong>原文</strong>');
  });

  it('restores pre-existing editing attributes after commit', () => {
    const element = document.createElement('p');

    element.setAttribute('contenteditable', 'plaintext-only');
    element.setAttribute('spellcheck', 'true');
    element.textContent = '原文';
    document.body.append(element);

    startHtmlInlineTextEdit(element).commit();

    expect(element.getAttribute('contenteditable')).toBe('plaintext-only');
    expect(element.getAttribute('spellcheck')).toBe('true');
  });
});
