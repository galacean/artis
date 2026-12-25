// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorkResults } from '@galacean/artis-app-protocol';
import type { RunSSEEvent } from '@galacean/artis-app-protocol';
import { WorkResultsCard } from './work-results-card';
import { foldAgentEvents } from './model/fold-agent-events';
import { translate as t } from '../../shared/i18n';
import { AssistantMessage } from './assistant-message';

const results: WorkResults = { confirmed: true, items: [
  { workId: 'budget', title: 'Budget', status: 'saved', generationId: 'g-1', revision: 2, itemIds: ['node-budget'], hasSavedVersion: true, diagnostics: [] },
  { workId: 'page', title: 'Activity page', status: 'invalid', itemIds: [], hasSavedVersion: true, diagnostics: [{ code: 'MISSING', file: 'output/page/index.html', message: 'Missing scripts/main.js' }] },
] };
const cleanups: (() => void)[] = [];

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });
function render(value = results, onLocate = vi.fn(() => true), canvasReady = true) {
  const host = document.createElement('div');
  const root = createRoot(host);

  document.body.append(host);
  act(() => root.render(<WorkResultsCard results={value} onLocate={onLocate} canvasReady={canvasReady} />));
  cleanups.push(() => { act(() => root.unmount()); host.remove(); });

  return { host, onLocate };
}

it('shows partial results, expands existing diagnostics, and locates only a saved work', () => {
  const { host, onLocate } = render();

  expect(host.textContent).toContain('Budget');
  expect(host.textContent).toContain(t('chat:workResults.previousSaved'));
  expect(host.querySelectorAll('button')).toHaveLength(1);
  act(() => host.querySelector('button')!.click());
  expect(onLocate).toHaveBeenCalledWith(['node-budget']);
  const details = host.querySelector('details')!;

  expect(details.textContent).toContain('Missing scripts/main.js');
  expect(details.querySelector('code')?.textContent).toBe('output/page/index.html');
});

it('reports a missing canvas item without creating anything, and disables location while the canvas loads', () => {
  const missing = render(results, vi.fn(() => false));

  act(() => missing.host.querySelector('button')!.click());
  expect(missing.host.querySelector('[role=status]')?.textContent).toBe(t('chat:workResults.missing'));
  expect(render(results, vi.fn(), false).host.querySelector('button')?.disabled).toBe(true);
});

it('omits an empty successful result and explains an unavailable state without inventing failed works', () => {
  expect(render({ confirmed: true, items: [] }).host.childElementCount).toBe(0);
  const { host } = render({ confirmed: false, items: [] });

  expect(host.querySelector('[role=status]')?.textContent).toBe(t('chat:workResults.unconfirmed'));
  expect(host.querySelectorAll('li')).toHaveLength(0);
});

it('replays the latest host result once while retaining unrelated text', () => {
  const event = (eventId: number, value: WorkResults): RunSSEEvent => ({ protocolVersion: 1, runId: 'run', eventId, occurredAt: 'now', type: 'agent', payload: { type: 'work_results', results: value } });
  const blocks = foldAgentEvents([event(2, results), event(1, { confirmed: false, items: [] })]);

  expect(blocks).toEqual([{ id: 'work-results', type: 'work-results', results }]);
});

it('shows host results only when the task ends, including when replaying a stopped task', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const event: RunSSEEvent = { protocolVersion: 1, runId: 'run', eventId: 1, occurredAt: '2026-12-16T10:00:00Z', type: 'agent', payload: { type: 'work_results', results } };
  const message = { id: 'reply', conversationId: 'conversation', role: 'assistant' as const, content: '', runId: 'run', events: [event], position: 1, createdAt: event.occurredAt, updatedAt: event.occurredAt };

  cleanups.push(() => act(() => root.unmount()));
  act(() => root.render(<AssistantMessage message={{ ...message, runStatus: 'running' }} />));
  expect(host.querySelector('.work-results-card')).toBeNull();
  for (const runStatus of ['completed', 'failed', 'canceled', 'suspended'] as const) {
    act(() => root.render(<AssistantMessage message={{ ...message, runStatus }} />));
    expect(host.querySelectorAll('.work-results-card')).toHaveLength(1);
    expect(host.textContent).toContain('Budget');
  }
});
