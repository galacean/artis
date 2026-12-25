// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { CreativeInteractionSnapshot, InteractionResponse } from '@galacean/artis-app-protocol';
import { InteractionCard } from './interaction-card';

describe('InteractionCard', () => {
  it('submits the selected option with current interaction and brief versions', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onSubmit = vi.fn(async () => {});
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-1', interactionVersion: 2,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 3, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'direction', factKey: 'visualDirection', label: 'Visual direction', required: true,
          type: 'single-select', options: [{ id: 'photo', label: 'Product photography' }],
        }] }],
      },
      state: 'pending',
    };

    await act(async () => { root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />); });
    await act(async () => {
      host.querySelector('input[type="radio"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent === '确认')?.click();
    });

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      interactionId: 'interaction-1', expectedInteractionVersion: 2, expectedBriefVersion: 3,
      action: 'submit', answers: [{ fieldId: 'direction', value: { kind: 'option', optionId: 'photo' } }],
    }));
    act(() => root.unmount());
  });

  it('shows a recommendation without preselecting it as the user answer', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onSubmit = vi.fn(async () => {});
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-recommended', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'direction', factKey: 'visualDirection', label: 'Visual direction', required: true,
          type: 'single-select', options: [
            { id: 'minimal', label: 'Minimal', recommended: true },
            { id: 'warm', label: 'Warm' },
          ],
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />));

    expect(host.textContent).toContain('建议');
    expect([...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].every(radio => !radio.checked)).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it('renders interaction labels containing markup as text, not DOM elements', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-markup-label', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'direction', factKey: 'visualDirection', label: 'Direction', required: true,
          type: 'single-select', options: [{ id: 'literal', label: '<b>Literal label</b>' }],
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={async () => {}} />));

    expect(host.querySelector('b')).toBeNull();
    expect(host.textContent).toContain('<b>Literal label</b>');
    act(() => root.unmount());
  });

  it('keeps required fields local, announces the error, and focuses the first missing answer', async () => {
    const host = document.createElement('div');

    document.body.append(host);
    const root = createRoot(host);
    const onSubmit = vi.fn(async () => {});
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-required', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'direction', factKey: 'visualDirection', label: 'Visual direction', required: true,
          type: 'single-select', options: [{ id: 'minimal', label: 'Minimal' }],
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />));
    const firstOption = host.querySelector<HTMLInputElement>('input[type="radio"]');

    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent === '确认')?.click();
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('请填写此项。');
    expect(firstOption?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(firstOption);
    act(() => root.unmount());
    host.remove();
  });

  it('treats whitespace-only required text as missing', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onSubmit = vi.fn(async () => {});
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-required-text', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Add a note', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'note', factKey: 'contentFocus', label: 'Note', required: true, type: 'text', maxLength: 100,
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />));
    const input = host.querySelector<HTMLInputElement>('.interaction-field input')!;

    act(() => {
      Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value')!.set!.call(input, '   ');
      input.dispatchEvent(new input.ownerDocument.defaultView!.Event('input', { bubbles: true }));
    });
    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent === '确认')?.click();
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('请填写此项。');
    act(() => root.unmount());
  });

  it('accepts false as an explicit answer to a required boolean field', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const onSubmit = vi.fn(async () => {});
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-required-boolean', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Add a feature', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'feature', factKey: 'constraints', label: 'Add the feature?', required: true, type: 'boolean',
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />));
    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

    act(() => checkbox.click());
    act(() => checkbox.click());
    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent === '确认')?.click();
    });

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'submit', answers: [{ fieldId: 'feature', value: { kind: 'boolean', value: false } }],
    }));
    act(() => root.unmount());
  });

  it('retries a failed continuation with the exact accepted response', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    let shouldFail = true;
    const onSubmit = vi.fn(async (_response: InteractionResponse) => {
      if (shouldFail) {
        shouldFail = false;
        throw new Error('Canvas snapshot does not match the project file. Save the canvas and retry.');
      }
    });
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-retry', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'direction', factKey: 'visualDirection', label: 'Visual direction', required: true,
          type: 'single-select', options: [{ id: 'minimal', label: 'Minimal' }],
        }] }],
      },
      state: 'pending',
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={onSubmit} />));
    act(() => host.querySelector<HTMLInputElement>('input[type="radio"]')?.click());
    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent === '确认')?.click();
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Canvas snapshot');
    const acceptedResponse = onSubmit.mock.calls[0][0];

    act(() => root.render(<InteractionCard snapshot={{ ...snapshot, state: 'answered', response: acceptedResponse }} onSubmit={onSubmit} />));
    await act(async () => {
      [...host.querySelectorAll('button')].find(button => button.textContent?.includes('重试继续'))?.click();
    });

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1][0]).toEqual(acceptedResponse);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    act(() => root.unmount());
  });

  it('renders resolved answers using question and option labels instead of protocol IDs', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const snapshot: CreativeInteractionSnapshot = {
      request: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-answered', interactionVersion: 1,
        sessionId: 'creative-1', projectId: 'project-1', conversationId: 'conversation-1', sourceRunId: 'run-1',
        briefVersion: 1, title: 'Choose a direction', kind: 'collect',
        pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'visual-direction-internal', factKey: 'visualDirection', label: '视觉方向', required: true,
          type: 'single-select', options: [{ id: 'minimal-id', label: '简约现代' }],
        }] }],
      },
      state: 'answered',
      response: {
        protocol: 'artis-interaction', version: 1, interactionId: 'interaction-answered',
        expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'response-1', action: 'submit',
        answers: [{ fieldId: 'visual-direction-internal', value: { kind: 'option', optionId: 'minimal-id' } }],
      },
    };

    act(() => root.render(<InteractionCard snapshot={snapshot} onSubmit={async () => {}} />));

    expect(host.textContent).toContain('视觉方向');
    expect(host.textContent).toContain('简约现代');
    expect(host.querySelector('.interaction-fields')).toBeNull();
    expect(host.querySelector('.interaction-confirmation')).not.toBeNull();
    expect(host.textContent).not.toContain('visual-direction-internal');
    expect(host.textContent).not.toContain('minimal-id');
    act(() => root.unmount());
  });
});
