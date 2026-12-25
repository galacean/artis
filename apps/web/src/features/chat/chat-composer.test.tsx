// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ChatComposer as Input } from './chat-composer';
import type { ChatComposerProps } from './chat-composer';
import { designComposer } from '../plugins/design-composer';
import type { DesignSession } from '../plugins/design-composer';

function ChatComposer(props: Omit<ChatComposerProps, 'slots'> & DesignSession) {
  return <Input {...props} {...designComposer!.designSession(props, () => {}).composer(props)} />;
}

describe('ChatComposer UI design shortcut', () => {
  it('resumes or abandons a paused workflow by its exact workflow id', async () => {
    const host = document.createElement('div');

    document.body.append(host);
    const root = createRoot(host);
    const onSend = vi.fn(async () => {});
    const onAbandonUIWorkflow = vi.fn(async () => {});
    const workflow = {
      workflowId: 'ui-paused-1', output: 'html' as const, device: 'desktop' as const,
      stage: 'write_html_chunk', draftCursor: 1, updatedAt: '2026-10-29T10:00:00.000Z',
    };

    act(() => root.render(<ChatComposer
      active={false}
      canvasElementRefs={[]}
      canSend
      execution={{ runtimeId: 'codex', runtimes: [], providerProfiles: [], daemonOnline: true, onRuntimeChange: () => {}, onProviderProfileChange: () => {}, onRefreshRuntimes: async () => {}, onOpenSettings: () => {} }}
      onRemoveCanvasElementRef={() => {}}
      composerMode='agent'
      uiDesignDraft={{ output: 'html', device: 'desktop' }}
      uiDesignSystems={[]}
      recoverableUIWorkflows={[workflow]}
      onAbandonUIWorkflow={onAbandonUIWorkflow}
      uiDesignLoading={false}
      onCancel={() => {}}
      onModeChange={() => {}}
      onUIDesignDraftChange={() => {}}
      onSend={onSend}
    />));

    const recoveryButtons = [...host.querySelectorAll<HTMLButtonElement>('.composer-ui-recovery-item button')];

    await act(async () => { recoveryButtons.find(button => button.textContent === '继续')?.click(); });
    expect(onSend).toHaveBeenCalledWith('继续未完成的 UI 设计草稿', [], {
      kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: workflow.workflowId,
     } });
    await act(async () => { recoveryButtons.find(button => button.textContent === '放弃')?.click(); });
    expect(onAbandonUIWorkflow).toHaveBeenCalledExactlyOnceWith(workflow.workflowId);

    act(() => root.unmount());
    host.remove();
  });

  it('sends the UI design request immediately with the selected design system', async () => {
    const host = document.createElement('div');

    document.body.append(host);
    const root = createRoot(host);
    const onSend = vi.fn(async () => {});

    act(() => root.render(<ChatComposer
      active={false}
      canvasElementRefs={[]}
      canSend
      execution={{ runtimeId: 'codex', runtimes: [], providerProfiles: [], daemonOnline: true, onRuntimeChange: () => {}, onProviderProfileChange: () => {}, onRefreshRuntimes: async () => {}, onOpenSettings: () => {} }}
      onRemoveCanvasElementRef={() => {}}
      composerMode='ui-design'
      uiDesignDraft={{
        output: 'html',
        device: 'mobile',
        viewport: { width: 390, height: 844 },
        designSystem: { id: 'system-1', revision: 3, contentHash: 'a'.repeat(64) },
      }}
      uiDesignSystems={[]}
      recoverableUIWorkflows={[]}
      onAbandonUIWorkflow={async () => {}}
      uiDesignLoading={false}
      onCancel={() => {}}
      onModeChange={() => {}}
      onUIDesignDraftChange={() => {}}
      onSend={onSend}
    />));

    const message = host.querySelector<HTMLTextAreaElement>('#agent-message')!;
    const textareaPrototype = message.ownerDocument.defaultView!.HTMLTextAreaElement.prototype;

    await act(async () => {
      Object.getOwnPropertyDescriptor(textareaPrototype, 'value')!.set!.call(message, 'Build a mobile storefront.');
      message.dispatchEvent(new message.ownerDocument.defaultView!.Event('input', { bubbles: true }));
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.send-button')?.click();
    });

    expect(onSend).toHaveBeenCalledOnce();
    expect(document.body.textContent).not.toContain('确认 UI 设计方案');
    expect(onSend).toHaveBeenCalledWith('Build a mobile storefront.', [], { kind: 'agent', pluginPreferences: { 'ui-design': {
      output: 'html', device: 'mobile', viewport: { width: 390, height: 844 },
      designSystem: { id: 'system-1', revision: 3, contentHash: 'a'.repeat(64) },
    } } });

    act(() => root.unmount());
    host.remove();
  });

  it('keeps the draft and shows an inline error when starting the UI run fails', async () => {
    const host = document.createElement('div');

    document.body.append(host);
    const root = createRoot(host);
    const onSend = vi.fn(async () => { throw new Error('run unavailable'); });

    act(() => root.render(<ChatComposer
      active={false}
      canvasElementRefs={[]}
      canSend
      execution={{ runtimeId: 'codex', runtimes: [], providerProfiles: [], daemonOnline: true, onRuntimeChange: () => {}, onProviderProfileChange: () => {}, onRefreshRuntimes: async () => {}, onOpenSettings: () => {} }}
      onRemoveCanvasElementRef={() => {}}
      composerMode='ui-design'
      uiDesignDraft={{ output: 'html', device: 'mobile' }}
      uiDesignSystems={[]}
      recoverableUIWorkflows={[]}
      onAbandonUIWorkflow={async () => {}}
      uiDesignLoading={false}
      onCancel={() => {}}
      onModeChange={() => {}}
      onUIDesignDraftChange={() => {}}
      onSend={onSend}
    />));
    const message = host.querySelector<HTMLTextAreaElement>('#agent-message')!;
    const textareaPrototype = message.ownerDocument.defaultView!.HTMLTextAreaElement.prototype;

    await act(async () => {
      Object.getOwnPropertyDescriptor(textareaPrototype, 'value')!.set!.call(message, 'Keep this draft.');
      message.dispatchEvent(new message.ownerDocument.defaultView!.Event('input', { bubbles: true }));
    });
    await act(async () => { host.querySelector<HTMLButtonElement>('.send-button')?.click(); });

    expect(onSend).toHaveBeenCalledOnce();
    expect(onSend).toHaveBeenCalledWith('Keep this draft.', [], { kind: 'agent', pluginPreferences: { 'ui-design': {
      output: 'html', device: 'mobile', viewport: { width: 390, height: 844 },
    } } });
    expect(document.body.textContent).toContain('run unavailable');
    expect(document.body.textContent).not.toContain('确认 UI 设计方案');
    expect(message.value).toBe('Keep this draft.');

    act(() => root.unmount());
    host.remove();
  });
});
