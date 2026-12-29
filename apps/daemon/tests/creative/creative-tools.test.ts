import { designScenario } from '@galacean/artis-plugins/ui-design/server/scenario';
import { uiDesign } from '@galacean/artis-plugins/ui-design/manifest';
import { describe, expect, it } from 'vitest';
import { Ajv } from 'ajv';
import { classifyCreativeError } from '@galacean/artis-app-server/creative/creative-session-service';
import { createCreativeTools, CREATIVE_TOOL_RECOVERY_INSTRUCTION, normalizeCreativeToolInput } from '@galacean/artis-app-server/runtimes/creative-tools';

describe('creative tool schemas', () => {
  it('derives scenario metadata from the required brief instead of duplicating required arguments', () => {
    const brief = { schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1, facts: [
      { key: 'goal', value: 'Design a coffee page', source: 'user-explicit', needsConfirmation: false },
    ] };
    const updateTool = createCreativeTools().find(item => (item.function as { name: string }).name === 'creative_update_brief')!.function as {
      description: string;
      parameters: { required: string[]; properties: Record<string, unknown> };
    };

    expect(updateTool.parameters.required).toEqual(['brief']);
    expect(updateTool.parameters.properties).not.toHaveProperty('scenarioId');
    expect(updateTool.description).toContain('scenarioId and scenarioVersion are derived from it');
    expect(normalizeCreativeToolInput('creative_update_brief', { brief })).toEqual({
      brief, scenarioId: 'ui-design', scenarioVersion: 1,
    });
  });

  it('rejects image-only fact keys in a UI brief at the tool schema boundary', () => {
    const updateTool = createCreativeTools([{ id: uiDesign.id, ...uiDesign.creativeScenario!, factSchemas: designScenario.factSchemas }]).find(item => (item.function as { name: string }).name === 'creative_update_brief')!.function as {
      parameters: { properties: { brief: Record<string, unknown> } };
    };
    const validateBrief = new Ajv().compile(updateTool.parameters.properties.brief);
    const base = {
      schemaVersion: 1,
      scenarioVersion: 1,
      facts: [{ key: 'subject', value: 'Illustrated T-shirt', source: 'user-explicit', needsConfirmation: false }],
    };

    expect(validateBrief({ ...base, scenarioId: 'image' })).toBe(true);
    const device = (value: string) => ({ ...base, scenarioId: 'ui-design', facts: [{ ...base.facts[0], key: 'ui.device', value }] });

    expect(validateBrief(device('mobile'))).toBe(true);
    expect(validateBrief(device('wrong'))).toBe(false);
    expect(validateBrief({ ...base, scenarioId: 'ui-design' })).toBe(false);
    expect(validateBrief({
      schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1,
      facts: [{ key: 'purpose', value: 'T-shirt product detail page', source: 'user-explicit', needsConfirmation: false }],
    })).toBe(true);
  });

  it('keeps interaction argument requirements on the tool definition', () => {
    const interactionTool = createCreativeTools().find(item => (item.function as { name: string }).name === 'interaction_request')!.function as {
      description: string;
      parameters: { required: string[]; properties: { request: Record<string, unknown> } };
    };
    const validateRequest = new Ajv().compile(interactionTool.parameters.properties.request);

    expect(interactionTool.parameters.required).toEqual(['sessionId', 'request']);
    expect(interactionTool.description).toContain('request as a JSON object');
    expect(interactionTool.description).toContain('Never use empty field objects');
    expect(interactionTool.description).toContain('"type":"single-select"');
    expect(validateRequest({
      kind: 'collect',
      title: '确定商品详情页方向',
      pages: [{ pageId: 'page-1', fields: [] }],
    })).toBe(false);
    expect(validateRequest({
      kind: 'collect',
      title: '确定商品详情页方向',
      pages: [{
        pageId: 'page-1',
        fields: [{
          fieldId: 'style',
          factKey: 'visualDirection',
          label: '视觉风格',
          required: true,
          type: 'single-select',
          options: [{ id: 'minimal', label: '极简质感' }],
        }],
      }],
    })).toBe(true);
  });

  it('keeps only runtime-specific tool recovery guidance outside the built-in skills', () => {
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).toContain('Correct an INTERACTION_INVALID request once');
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).toContain('CREATIVE_SESSION_NOT_FOUND');
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).toContain('Never submit empty field objects');
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).toContain('stop without replacing it with prose');
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).not.toContain('CreativeBrief is');
    expect(CREATIVE_TOOL_RECOVERY_INSTRUCTION).not.toContain('purpose, audience');
  });

  it('classifies missing creative sessions and interactions as 404 errors', () => {
    expect(classifyCreativeError(new Error('Creative session not found.'))).toMatchObject({
      status: 404,
      code: 'CREATIVE_SESSION_NOT_FOUND',
    });
    expect(classifyCreativeError(new Error('Interaction not found.'))).toEqual({
      status: 404,
      code: 'INTERACTION_NOT_FOUND',
      message: 'Interaction not found.',
    });
  });
});
