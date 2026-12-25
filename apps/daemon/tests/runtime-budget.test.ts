import { describe, expect, it } from 'vitest';
import {
  estimateRuntimeTokens,
  RuntimeBudget,
  RuntimeBudgetError,
} from '@galacean/artis-app-server/runtimes/runtime-budget';
import type { RuntimeContextMessage } from '@galacean/artis-app-server/runtimes/runtime-budget';

describe('runtime budget', () => {
  it('drops old conversation turns without separating tool calls from their results', () => {
    const current = { role: 'user', content: 'Current request' };
    const old = [
      { role: 'user', content: 'Old request'.repeat(100) },
      { role: 'assistant', content: null, tool_calls: [{ id: 'old-call' }] },
      { role: 'tool', tool_call_id: 'old-call', content: 'Old result' },
    ];
    const system = { role: 'system', content: 'Required instructions' };
    const budget = new RuntimeBudget({ maxInputTokens: 300 });

    expect(budget.fitMessages([system, ...old, current], current)).toEqual([system, current]);
  });

  it('removes only complete older tool groups in the current turn and keeps the latest result', () => {
    const current = { role: 'user', content: 'Current request' };
    const oldest = [
      { role: 'assistant', tool_calls: [{ id: 'first' }], content: 'Large action'.repeat(100) },
      { role: 'tool', tool_call_id: 'first', content: 'Committed' },
    ];
    const latest = [
      { role: 'assistant', tool_calls: [{ id: 'latest' }], content: null },
      { role: 'tool', tool_call_id: 'latest', content: 'Latest result' },
    ];

    expect(new RuntimeBudget({ maxInputTokens: 400 }).fitMessages([current, ...oldest, ...latest], current)).toEqual([current, ...latest]);
  });

  it('fails rather than dropping required instructions or an incomplete tool chain', () => {
    const current = { role: 'user', content: 'Keep me' };
    const incomplete: RuntimeContextMessage[] = [current, { role: 'assistant', tool_calls: [{ id: 'pending' }], content: 'x'.repeat(1000) }];

    expect(() => new RuntimeBudget({ maxInputTokens: 100 }).fitMessages(incomplete, current)).toThrow(RuntimeBudgetError);
    expect(() => new RuntimeBudget({ maxInputTokens: 100 }).fitMessages([{ role: 'system', content: 'x'.repeat(1000) }, current], current)).toThrow('required context');
  });

  it('evicts a tool observation together with its call and result instead of leaving orphaned images', () => {
    const current = { role: 'user', content: 'Current request' };
    const latest = [
      { role: 'assistant', tool_calls: [{ id: 'latest' }] },
      { role: 'tool', tool_call_id: 'latest', content: 'Keep this result' },
    ];
    const messages = [current,
      { role: 'assistant', tool_calls: [{ id: 'render' }] },
      { role: 'tool', tool_call_id: 'render', content: 'Image rendered' },
      { role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,preview' } }] },
      ...latest,
    ];

    expect(new RuntimeBudget({ maxInputTokens: 400 }).fitMessages(messages, current)).toEqual([current, ...latest]);
    expect(() => new RuntimeBudget({ maxInputTokens: 100 }).fitMessages([current, ...latest], current)).toThrow('required context');
  });

  it('reserves image tokens independently of base64 size while enforcing the serialized request limit', () => {
    const makeImage = (size: number) => ({ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${'a'.repeat(size)}` } }] });

    expect(estimateRuntimeTokens(makeImage(10))).toBe(estimateRuntimeTokens(makeImage(10000)));
    expect(estimateRuntimeTokens(makeImage(10))).toBeGreaterThan(4096);
    expect(() => new RuntimeBudget({ maxRequestBytes: 100 }).request(JSON.stringify(makeImage(1000)))).toThrow('request exceeded');
  });

  it('compacts large completed tool results while preserving receipt and workflow references', () => {
    const budget = new RuntimeBudget({ maxInputTokens: 500, maxToolResultBytes: 4096 });
    const current = { role: 'user', content: 'Continue' };
    const largePayload = JSON.stringify({
      proposalId: 'proposal-1', workflowId: 'workflow-1', actionId: 'action-1', stateVersion: 7,
      status: 'applied', receipt: { applied: true }, large: 'x'.repeat(5000),
    });

    const retained = budget.fitMessages([
      { role: 'system', content: 'Required instructions' },
      { role: 'assistant', tool_calls: [{ id: 'call-1' }], content: null },
      { role: 'tool', tool_call_id: 'call-1', content: largePayload },
      current,
    ], current);
    const toolMessage = retained.find(message => message.role === 'tool');

    expect(JSON.parse(String(toolMessage?.content))).toMatchObject({
      toolResultCompacted: true,
      proposalId: 'proposal-1',
      workflowId: 'workflow-1',
      actionId: 'action-1',
      stateVersion: 7,
      status: 'applied',
      receipt: { applied: true },
    });
  });

  it('compacts older completed tool results above 4 KB while keeping the latest tool result intact', () => {
    const budget = new RuntimeBudget({ maxInputTokens: 256_000, maxToolResultBytes: 256 * 1024 });
    const current = { role: 'user', content: 'Continue' };
    const olderPayload = JSON.stringify({ workflowId: 'wf-1', status: 'running', chunk: 'a'.repeat(5000) });
    const latestPayload = JSON.stringify({ workflowId: 'wf-1', status: 'completed', chunk: 'b'.repeat(5000) });

    const retained = budget.fitMessages([
      { role: 'system', content: 'Instructions' },
      { role: 'assistant', tool_calls: [{ id: 'call-1' }], content: null },
      { role: 'tool', tool_call_id: 'call-1', content: olderPayload },
      { role: 'assistant', tool_calls: [{ id: 'call-2' }], content: null },
      { role: 'tool', tool_call_id: 'call-2', content: latestPayload },
      current,
    ], current);
    const toolMessages = retained.filter(message => message.role === 'tool');

    expect(JSON.parse(String(toolMessages[0].content))).toEqual({
      toolResultCompacted: true,
      workflowId: 'wf-1',
      status: 'running',
    });
    expect(String(toolMessages[1].content)).toBe(latestPayload);
  });

  it('limits accumulated UTF-8 output and tool rounds', () => {
    const budget = new RuntimeBudget({ maxToolRounds: 1, maxOutputBytes: 5 });

    budget.toolRound();
    expect(() => budget.toolRound()).toThrow('tool-round limit');
    budget.output('\u754c');
    expect(() => budget.output('\u754c')).toThrow('output byte limit');
  });

  it('marks oversized tool output as omitted instead of returning partial JSON', () => {
    const budget = new RuntimeBudget({ maxToolResultBytes: 32 });

    expect(JSON.parse(budget.toolResult({ large: 'x'.repeat(100) }))).toMatchObject({ outputOmitted: true });
    expect(Buffer.byteLength(budget.toolResult({ large: 'x'.repeat(100) }))).toBeLessThanOrEqual(32);
    expect(JSON.parse(budget.toolResult({ status: 'done' }))).toEqual({ status: 'done' });
    expect(() => new RuntimeBudget({ maxToolRounds: 0 })).toThrow(RangeError);
  });
});
