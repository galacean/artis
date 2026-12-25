// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RenameProjectDialog } from './rename-project-dialog';

it('allows renaming with 200 combined emoji and rejects the 201st grapheme', async () => {
  const root = createRoot(document.createElement('div'));
  const rename = vi.fn().mockResolvedValue(undefined);
  const title = '👨‍👩‍👧‍👦'.repeat(200);
  const project = { id: 'p', title: '', titleSource: 'default' as const, canvasVersion: 0, createdAt: '', updatedAt: '' };

  try {
    act(() => root.render(<RenameProjectDialog project={project} onCancel={vi.fn()} onRename={rename} />));
    const input = document.querySelector<HTMLInputElement>('#rename-project-input')!;
    const form = input.form!;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const enterTitle = (value: string): void => {
      setValue.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    expect(input.hasAttribute('maxlength')).toBe(false);
    act(() => enterTitle(title + 'a'));
    expect(submit.disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    act(() => enterTitle(title));
    expect(submit.disabled).toBe(false);
    await act(async () => submit.click());
    expect(rename).toHaveBeenCalledWith(title);
  } finally {
    act(() => root.unmount());
  }
});
