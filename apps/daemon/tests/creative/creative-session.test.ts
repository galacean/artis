import { designScenario } from '@galacean/artis-plugins/ui-design/server/scenario';
import { DesignConsultation } from '@galacean/artis-plugins/ui-design/server/consultation';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { ConversationStore } from '@galacean/artis-app-server/storage/conversation-store';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { ProjectStore } from '@galacean/artis-app-server/storage/project-store';
import { CreativeSessionConflictError, CreativeSessionService } from '@galacean/artis-app-server/creative/creative-session-service';
import { MediaTaskStore } from '@galacean/artis-app-server/storage/media-task-store';
import { RuntimeRegistry } from '@galacean/artis-app-server/runtimes/registry';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtimes/types';
import { InMemoryRunStore, RunDirectoryStore } from '@galacean/artis-app-server/runs/run-store';
import { RunService } from '@galacean/artis-app-server/runs/run-service';
import { loadBuiltInSkills } from '@galacean/artis-app-server/skills/built-in-skills';

describe('CreativeSessionService', () => {
  const directories: string[] = [];
  const databases: AgentDatabase[] = [];

  afterEach(async () => {
    databases.splice(0).forEach(database => database.close());
    await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
  });

  async function setup () {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-creative-'));
    const database = new AgentDatabase(directory);

    directories.push(directory);
    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'user', title: 'Creative test' });
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const service = new CreativeSessionService(database);

    service.registerScenario('ui-design', designScenario);
    const session = service.createSession({
      projectId: project.id,
      conversationId: conversation.id,
      scenarioId: 'ui-design',
      scenarioVersion: 1,
      initialBrief: {
        schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1,
        facts: [{ key: 'goal', value: 'Create a storefront home page', source: 'user-explicit', needsConfirmation: false }],
      },
    });

    return { directory, database, project, conversation, service, session };
  }

  function collectRequest () {
    return {
      kind: 'collect' as const,
      title: 'Choose a direction',
      pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'direction', factKey: 'visualDirection', label: 'Visual direction', required: true,
        type: 'single-select' as const, options: [{ id: 'photo', label: 'Product photography' }],
      }] }],
    };
  }

  it('commits answers and one continuation atomically and replays the same request idempotently', async () => {
    const { database, project, conversation, service, session } = await setup();
    const interaction = service.requestInteraction({ sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1', request: collectRequest() });
    const response = {
      protocol: 'artis-interaction' as const, version: 1 as const, interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion, expectedBriefVersion: interaction.briefVersion,
      clientRequestId: 'answer-1', action: 'submit' as const,
      answers: [{ fieldId: 'direction', value: { kind: 'option' as const, optionId: 'photo' } }],
    };

    const first = service.submitResponse(project.id, conversation.id, response);
    const replay = service.submitResponse(project.id, conversation.id, response);

    expect(first).toMatchObject({ state: 'answered', replayed: false });
    expect(replay).toMatchObject({ responseId: first.responseId, continuationId: first.continuationId, replayed: true });
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM interaction_responses').get()).toEqual({ count: 1 });
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM continuation_outbox').get()).toEqual({ count: 1 });
    expect(service.markContinuationDelivered(first.continuationId!)).toBe(true);
    expect(service.markContinuationDelivered(first.continuationId!)).toBe(false);
    expect(() => service.submitResponse(project.id, conversation.id, { ...response, answers: [] })).toThrow(CreativeSessionConflictError);
  });

  it('folds ui-design answers into the brief and starts execution without a second confirmation step', async () => {
    const { project, conversation, service, session } = await setup();
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: {
        kind: 'collect', title: 'Choose a target',
        pages: [{ pageId: 'page-1', fields: [
          { fieldId: 'device', factKey: 'ui.device', label: 'Device', required: true, type: 'single-select', options: [{ id: 'mobile', label: 'Mobile H5' }, { id: 'desktop', label: 'Desktop web' }] },
          { fieldId: 'style', factKey: 'visualDirection', label: 'Style', required: true, type: 'single-select', options: [{ id: 'warm', label: 'Warm and friendly' }] },
          { fieldId: 'quantity', factKey: 'quantity', label: 'Quantity', required: true, type: 'number', min: 1, max: 10 },
          { fieldId: 'responsive', factKey: 'constraints', label: 'Responsive layout', required: true, type: 'boolean' },
        ] }],
      },
    });
    const result = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-device', action: 'submit',
      answers: [
        { fieldId: 'device', value: { kind: 'option', optionId: 'mobile' } },
        { fieldId: 'style', value: { kind: 'option', optionId: 'warm' } },
        { fieldId: 'quantity', value: { kind: 'number', value: 1 } },
        { fieldId: 'responsive', value: { kind: 'boolean', value: true } },
      ],
    });
    const job = service.getContinuationJob(result.continuationId!)!;
    const [snapshot] = service.listSessions(project.id, conversation.id);

    expect(job).toMatchObject({ sessionId: session.sessionId, sessionState: 'executing', briefVersion: 2 });
    expect(snapshot.brief.facts).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'ui.device', value: 'mobile', source: 'user-answer' }),
      expect.objectContaining({ key: 'visualDirection', value: 'Warm and friendly' }),
      expect.objectContaining({ key: 'quantity', value: 1, source: 'user-answer' }),
      expect.objectContaining({ key: 'constraints', value: ['Responsive layout: 是'], source: 'user-answer' }),
    ]));
    expect(result).not.toHaveProperty('authorizationId');
  });

  it('binds an agent-started HTML workflow to a reusable UI session and revives it after failure', async () => {
    const { database, project, conversation, service, session } = await setup();
    const create = { clientRequestId: 'agent-ui-1', message: 'Create a product page.', request: { output: 'html' as const, device: 'mobile' as const } };
    const reused = new DesignConsultation(database, service).ensureUIExecutionContext({ projectId: project.id, conversationId: conversation.id, create });

    expect(reused?.sessionId).toBe(session.sessionId);
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('executing');
    expect(service.completeExecution(reused!, 'failed')).toBe('failed');
    expect(new DesignConsultation(database, service).ensureUIExecutionContext({ projectId: project.id, conversationId: conversation.id, sessionId: session.sessionId })?.sessionId)
      .toBe(session.sessionId);
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('executing');
    expect(new DesignConsultation(database, service).ensureUIExecutionContext({ projectId: project.id, conversationId: conversation.id, sessionId: 'session-missing' })).toBeUndefined();
  });

  it('carries completed image-session assets into a new HTML session', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const imageSession = service.createSession({
      projectId: project.id,
      conversationId: conversation.id,
      scenarioId: 'image',
      scenarioVersion: 1,
      initialBrief: {
        schemaVersion: 1,
        scenarioId: 'image',
        scenarioVersion: 1,
        facts: [
          { key: 'goal', value: 'Create product detail images', source: 'user-explicit', needsConfirmation: false },
          { key: 'quantity', value: 4, source: 'user-answer', needsConfirmation: false, responseId: 'answer-1' },
        ],
      },
    });

    database.db.prepare(`UPDATE creative_sessions SET state = 'executing' WHERE id = ?`).run(imageSession.sessionId);
    const mediaTasks = new MediaTaskStore(database, '/tmp/artis-html-reference-assets-test');
    const expectedAssets = [
      { assetName: '白底平铺主图', path: 'artis-resource:894322a0f6706c565c97291cfc3ab12391fc18616f084ffba7d116d6b1797aa3.png' },
      { assetName: '面料与工艺细节图', path: 'artis-resource:6de88c149d04ee4bb97b5bbb322aee331765c7923e7fb47e9b46d47af5068f14.png' },
      { assetName: '尺码与版型排版图', path: 'artis-resource:464727920ee95d306663b5ce4af63112d3b8fbdc45940f64752840cd4de3a65e.png' },
      { assetName: '穿着场景氛围图', path: 'artis-resource:1140910288af1845dae7c686a167c31ea842a023582922e553ea5e9cd86799cc.png' },
    ];

    for (const [index, asset] of expectedAssets.entries()) {
      const task = mediaTasks.create(project.id, {
        protocolVersion: PROTOCOL_VERSION,
        clientRequestId: `html-reference-${index}`,
        surface: 'image',
        providerId: 'custom-image',
        model: 'configured-image',
        prompt: asset.assetName,
        assetName: asset.assetName,
      }, { sessionId: imageSession.sessionId, briefVersion: 1 })!.task;

      mediaTasks.setStatus(task.id, 'done', { file: { path: asset.path, mimeType: 'image/png', size: 12 } });
    }
    expect(service.completeExecution({ sessionId: imageSession.sessionId, briefVersion: 1 }, 'delivered')).toBe('delivered');

    const uiSession = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'html-after-images',
      message: 'Create a product detail page.',
      request: { output: 'html', device: 'mobile' },
    });

    expect(uiSession.uiReferenceAssets).toEqual(expectedAssets);
    expect(new DesignConsultation(database, service).ensureUIExecutionContext({ projectId: project.id, conversationId: conversation.id, sessionId: uiSession.sessionId }))
      .toMatchObject({ uiReferenceAssets: expectedAssets });
  });

  it('creates an agent-inferred UI session when none exists and lets it ask for the image policy', async () => {
    const { database, project, service } = await setup();
    const other = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const context = new DesignConsultation(database, service).ensureUIExecutionContext({
      projectId: project.id,
      conversationId: other.id,
      create: { clientRequestId: 'agent-ui-2', message: 'Create a product page.', request: { output: 'html', device: 'mobile' } },
    })!;
    const [snapshot] = service.listSessions(project.id, other.id);

    expect(snapshot).toMatchObject({ sessionId: context.sessionId, scenarioId: 'ui-design', state: 'executing' });
    expect(snapshot.brief.facts).toContainEqual(expect.objectContaining({ key: 'goal', source: 'agent-inferred', needsConfirmation: true }));
    expect(() => service.requestInteraction({
      sessionId: context.sessionId, projectId: project.id, conversationId: other.id, sourceRunId: 'run-1',
      request: {
        kind: 'collect', title: 'Images',
        pages: [{ pageId: 'p', fields: [{
          fieldId: 'policy', factKey: 'ui.imagePolicy', label: 'Images', required: true, type: 'single-select',
          options: [{ id: 'generate', label: 'Generate' }, { id: 'placeholder', label: 'Placeholder' }],
        }] }],
      },
    })).not.toThrow();
  });

  it('starts execution after an image-policy answer even when the UI brief has no device fact', async () => {
    const { project, conversation, service, session } = await setup();
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: {
        kind: 'collect', title: 'Images',
        pages: [{ pageId: 'p', fields: [{
          fieldId: 'policy', factKey: 'ui.imagePolicy', label: 'Images', required: true, type: 'single-select',
          options: [{ id: 'generate', label: 'Generate' }, { id: 'placeholder', label: 'Placeholder' }],
        }] }],
      },
    });
    const result = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-policy', action: 'submit',
      answers: [{ fieldId: 'policy', value: { kind: 'option', optionId: 'placeholder' } }],
    });

    expect(service.getContinuationJob(result.continuationId!)).toMatchObject({ sessionState: 'executing' });
  });

  it('records an image-generation choice through an interaction during UI execution', async () => {
    const { database, project, conversation, service } = await setup();
    const session = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'ui-image-policy',
      message: 'Create a product detail page with a gallery.',
      request: { output: 'html', device: 'desktop' },
    });
    const interaction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-plan',
      request: {
        kind: 'collect',
        title: '商品配图',
        pages: [{ pageId: 'images', fields: [{
          fieldId: 'image-policy',
          factKey: 'ui.imagePolicy',
          label: '图片怎么处理？',
          required: true,
          type: 'single-select',
          options: [
            { id: 'generate', label: '生成配图' },
            { id: 'placeholder', label: '使用占位图' },
          ],
        }] }],
      },
    });

    const result = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction',
      version: 1,
      interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion,
      expectedBriefVersion: interaction.briefVersion,
      clientRequestId: 'answer-image-policy',
      action: 'submit',
      answers: [{ fieldId: 'image-policy', value: { kind: 'option', optionId: 'placeholder' } }],
    });

    expect(result.state).toBe('answered');
    expect(service.findCreativeExecutionContext(project.id, conversation.id)).toMatchObject({
      sessionId: session.sessionId,
      briefVersion: 2,
      uiImagePolicy: 'placeholder',
    });
    expect(service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)?.brief.facts)
      .toContainEqual(expect.objectContaining({ key: 'ui.imagePolicy', value: 'placeholder', source: 'user-answer', needsConfirmation: false }));
  });

  it('binds a design-system interaction option to an available project reference', async () => {
    const { database, project, conversation, service } = await setup();
    const session = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'ui-design-system-choice',
      message: 'Create a product page.',
      request: { output: 'html', device: 'desktop' },
    });
    const standard = { id: 'builtin:artis-standard', revision: 1, contentHash: 'a'.repeat(64) };
    const linear = { id: 'builtin:linear', revision: 1, contentHash: 'b'.repeat(64) };
    const runtimeContext = { pluginData: { 'ui-design': { designSystems: [{ reference: standard, name: 'Artis Standard' }, { reference: linear, name: 'Linear' }] } } };
    const request = {
      kind: 'collect' as const,
      title: 'Choose a design system',
      pages: [{ pageId: 'system', fields: [{
        fieldId: 'design-system', factKey: 'ui.designSystem', label: 'Design system', required: true,
        type: 'single-select' as const,
        options: [
          { id: 'standard', label: 'Artis Standard', value: standard },
          { id: 'linear', label: 'Linear', value: linear, recommended: true },
        ],
      }] }],
    };

    expect(() => service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-plan',
      request: { ...request, pages: [{ ...request.pages[0], fields: [{
        ...request.pages[0].fields[0], options: [{ id: 'invented', label: 'Invented', value: { ...linear, contentHash: 'c'.repeat(64) } }],
      }] }] },
      runtimeContext,
    })).toThrow('Design-system choices must come from the available UI project systems.');

    const interaction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-plan',
      request,
      runtimeContext,
    });
    const result = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion, expectedBriefVersion: interaction.briefVersion,
      clientRequestId: 'answer-design-system', action: 'submit',
      answers: [{ fieldId: 'design-system', value: { kind: 'option', optionId: 'linear' } }],
    });

    expect(result.state).toBe('answered');
    expect(service.findCreativeExecutionContext(project.id, conversation.id)).toMatchObject({
      uiDesignSystem: linear,
      confirmedFacts: expect.arrayContaining([expect.objectContaining({ key: 'ui.designSystem', value: linear, source: 'user-answer' })]),
    });
  });

  it('validates and binds ui.designSystem when merged into the initial discovering consultation', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const session = service.createSession({
      projectId: project.id,
      conversationId: conversation.id,
      scenarioId: 'ui-design',
      scenarioVersion: 1,
      initialBrief: {
        schemaVersion: 1,
        scenarioId: 'ui-design',
        scenarioVersion: 1,
        facts: [{ key: 'goal', value: 'Product page', source: 'user-explicit', needsConfirmation: false }],
      },
    });
    const standard = { id: 'builtin:artis-standard', revision: 1, contentHash: 'a'.repeat(64) };
    const notion = { id: 'builtin:notion', revision: 1, contentHash: 'd'.repeat(64) };
    const runtimeContext = { pluginData: { 'ui-design': { designSystems: [{ reference: standard, name: 'Artis Standard' }, { reference: notion, name: 'Notion' }] } } };
    const request = {
      kind: 'collect' as const,
      title: 'Confirm delivery and design system',
      pages: [{
        pageId: 'initial',
        fields: [
          {
            fieldId: 'output', factKey: 'ui.output', label: 'Output', required: true,
            type: 'single-select' as const,
            options: [{ id: 'html', label: 'HTML' }, { id: 'image', label: 'Image' }],
          },
          {
            fieldId: 'device', factKey: 'ui.device', label: 'Device', required: true,
            type: 'single-select' as const,
            options: [{ id: 'desktop', label: 'Desktop' }, { id: 'mobile', label: 'Mobile' }],
          },
          {
            fieldId: 'design-system', factKey: 'ui.designSystem', label: 'Design system', required: true,
            type: 'single-select' as const,
            options: [
              { id: 'standard', label: 'Artis Standard', value: standard },
              { id: 'notion', label: 'Notion', value: notion, recommended: true },
            ],
          },
        ],
      }],
    };

    expect(() => service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-initial',
      request: {
        ...request,
        pages: [{
          ...request.pages[0],
          fields: [
            ...request.pages[0].fields.slice(0, 2),
            {
              ...request.pages[0].fields[2],
              options: [{ id: 'fake', label: 'Fake', value: { ...notion, contentHash: 'f'.repeat(64) } }],
            },
          ],
        }],
      },
      runtimeContext,
    })).toThrow('Design-system choices must come from the available UI project systems.');

    const interaction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-initial',
      request,
      runtimeContext,
    });
    const result = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion, expectedBriefVersion: interaction.briefVersion,
      clientRequestId: 'answer-initial-merged', action: 'submit',
      answers: [
        { fieldId: 'output', value: { kind: 'option', optionId: 'html' } },
        { fieldId: 'device', value: { kind: 'option', optionId: 'desktop' } },
        { fieldId: 'design-system', value: { kind: 'option', optionId: 'notion' } },
      ],
    });

    expect(result.state).toBe('answered');
    expect(service.findCreativeExecutionContext(project.id, conversation.id)).toMatchObject({
      sessionId: session.sessionId,
      uiDesignSystem: notion,
      confirmedFacts: expect.arrayContaining([expect.objectContaining({ key: 'ui.designSystem', value: notion, source: 'user-answer' })]),
    });
  });

  it('derives image quantity from submitted shot selections instead of unconfirmed recommendations', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const session = service.createSession({
      projectId: project.id, conversationId: conversation.id, scenarioId: 'image', scenarioVersion: 1,
      initialBrief: {
        schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
        facts: [
          { key: 'quantity', value: 4, source: 'agent-recommended', needsConfirmation: true },
          { key: 'inputAssetIds', value: ['artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png'], source: 'user-explicit', needsConfirmation: false },
        ],
      },
    });
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: { kind: 'collect', title: 'Choose quantity', pages: [{ pageId: 'page-1', fields: [
        { fieldId: 'shots', factKey: 'contentFocus', label: 'Product shots', required: true, type: 'multi-select', minSelected: 2, maxSelected: 5,
          options: [{ id: 'main', label: 'Main image' }, { id: 'detail', label: 'Print detail' }, { id: 'fabric', label: 'Fabric detail' }, { id: 'fit', label: 'Fit' }] },
      ] }] },
    });
    const response = {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-shots-3', action: 'submit',
      answers: [{ fieldId: 'shots', value: { kind: 'options', optionIds: ['main', 'detail', 'fabric'] } }],
    } as const;

    service.submitResponse(project.id, conversation.id, response);

    const snapshot = service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)!;
    const execution = { sessionId: session.sessionId, briefVersion: 2, scenarioId: 'image' as const, requiredInputAssetPaths: ['artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png'] };
    const tasks = new MediaTaskStore(database, '/tmp/artis-image-batch-test');

    expect(snapshot.state).toBe('executing');
    expect(service.findCreativeExecutionContext(project.id, conversation.id)).toEqual(execution);
    expect(snapshot.brief.facts).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'contentFocus', value: ['Main image', 'Print detail', 'Fabric detail'], source: 'user-answer' }),
      expect.objectContaining({ key: 'quantity', value: 3, source: 'user-answer', needsConfirmation: false }),
    ]));
    for (let index = 0; index < 3; index += 1) {
      const request = {
        protocolVersion: PROTOCOL_VERSION,
        clientRequestId: `shot-${index}`,
        surface: 'image' as const,
        providerId: 'custom-image' as const,
        model: 'configured-image',
        prompt: `Product shot ${index}`,
        assetName: `Product shot ${index}`,
      };
      const task = tasks.create(project.id, request, execution)!.task;

      tasks.setStatus(task.id, index === 0 ? 'failed' : 'done', index === 0
        ? { error: { code: 'FAILED', message: 'Provider failed.' } }
        : { file: { path: `artis-resource:${String(index).padStart(64, 'a')}.png`, mimeType: 'image/png', size: 12 } });
      const finalized = service.completeExecution(execution, 'delivered');

      if (index < 2) {
        expect(finalized).toBe(false);
        expect(service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)?.state).toBe('executing');
      } else {
        expect(finalized).toBe('failed');
      }
    }

    expect(service.listSessions(project.id, conversation.id)[0].executionProgress).toMatchObject({
      requestedCount: 3, completedCount: 2, remainingCount: 1,
    });
    const resumed = service.findCreativeExecutionContext(project.id, conversation.id)!;

    expect(resumed).toEqual(execution);
    const retry = tasks.create(project.id, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'shot-retry', surface: 'image',
      providerId: 'custom-image', model: 'configured-image', prompt: 'Retry shot', assetName: 'Retry shot',
    }, resumed)!.task;

    tasks.setStatus(retry.id, 'done', { file: { path: 'artis-resource:107b1fe56ce01bd6d678c58f38eec2dcfe0b225465aada77e07bdb4e2b20173d.png', mimeType: 'image/png', size: 12 } });
    expect(service.completeExecution(resumed, 'delivered')).toBe('delivered');
    expect(service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)?.state).toBe('delivered');
  });

  it('does not derive image quantity from a single-select shot bundle', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const session = service.createSession({
      projectId: project.id, conversationId: conversation.id, scenarioId: 'image', scenarioVersion: 1,
      initialBrief: {
        schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
        facts: [{ key: 'quantity', value: 4, source: 'agent-recommended', needsConfirmation: true }],
      },
    });
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: { kind: 'collect', title: 'Choose product set', pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'shots', factKey: 'contentFocus', label: 'Product set', required: true, type: 'single-select',
        options: [{ id: 'flat-multi', label: 'Flat lay + front + back + detail (4 shots)' }],
      }] }] },
    });

    service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-shot-bundle', action: 'submit',
      answers: [{ fieldId: 'shots', value: { kind: 'option', optionId: 'flat-multi' } }],
    });

    let snapshot = service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)!;

    expect(snapshot.state).toBe('discovering');
    expect(snapshot.brief.facts).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'contentFocus', value: ['Flat lay + front + back + detail (4 shots)'], source: 'user-answer' }),
      expect.objectContaining({ key: 'quantity', value: 4, source: 'agent-recommended', needsConfirmation: true }),
    ]));
    expect(snapshot.brief.facts).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'quantity', value: 1, source: 'user-answer' }),
    ]));

    const quantityInteraction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-2',
      request: { kind: 'collect', title: 'Confirm image count', pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'quantity', factKey: 'quantity', label: 'Number of images', required: true, type: 'number', min: 1, max: 100,
      }] }] },
    });

    service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: quantityInteraction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 2, clientRequestId: 'answer-quantity-4', action: 'submit',
      answers: [{ fieldId: 'quantity', value: { kind: 'number', value: 4 } }],
    });

    snapshot = service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)!;
    expect(snapshot.state).toBe('executing');
    expect(snapshot.brief.facts).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'quantity', value: 4, source: 'user-answer', needsConfirmation: false }),
    ]));
  });

  it('restores remaining image work from task records after a premature session close', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const session = service.createSession({
      projectId: project.id, conversationId: conversation.id, scenarioId: 'image', scenarioVersion: 1,
      initialBrief: { schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1, facts: [] },
    });
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: { kind: 'collect', title: 'Choose product shots', pages: [{ pageId: 'page-1', fields: [{
        fieldId: 'shots', factKey: 'contentFocus', label: 'Product shots', required: true, type: 'multi-select', minSelected: 2, maxSelected: 5,
        options: [{ id: 'main', label: 'Main image' }, { id: 'detail', label: 'Print detail' }, { id: 'fabric', label: 'Fabric detail' }],
      }] }] },
    });
    const response = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-recoverable-shots', action: 'submit',
      answers: [{ fieldId: 'shots', value: { kind: 'options', optionIds: ['main', 'detail', 'fabric'] } }],
    });
    const execution = { sessionId: session.sessionId, briefVersion: 2, scenarioId: 'image' as const };

    const mediaRequest = {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'completed-main-shot', surface: 'image' as const,
      providerId: 'custom-image' as const, model: 'configured-image', prompt: 'Main image', assetName: 'T-shirt main image',
    };

    const tasks = new MediaTaskStore(database, '/tmp/artis-media-recovery-test');
    const task = tasks.create(project.id, mediaRequest, execution)!.task;

    tasks.setStatus(task.id, 'done', { file: { path: 'artis-resource:e8816c435029a8216a929a119fdcbab333cb6f6067e4b7916a65c3b8baa4ad36.png', mimeType: 'image/png', size: 12 } });
    database.db.prepare(`UPDATE creative_sessions SET state = 'delivered', updated_at = ? WHERE id = ?`)
      .run(Date.now(), session.sessionId);

    const [closed] = service.listSessions(project.id, conversation.id);

    expect(closed.executionProgress).toEqual({
      requestedCount: 3,
      completedCount: 1,
      remainingCount: 2,
      completedAssets: [{ assetName: 'T-shirt main image', path: 'artis-resource:e8816c435029a8216a929a119fdcbab333cb6f6067e4b7916a65c3b8baa4ad36.png' }],
    });
    expect(service.findCreativeExecutionContext(project.id, conversation.id)).toEqual(execution);
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('executing');
    expect(database.db.prepare(`SELECT COUNT(*) AS count FROM media_tasks
      WHERE creative_session_id = ? AND creative_brief_version = 2 AND status = 'done'`).get(session.sessionId)).toEqual({ count: 1 });
    expect(response).not.toHaveProperty('authorizationId');
  });

  it('rejects interaction fields whose answer types cannot be folded into the brief', async () => {
    const { project, conversation, service, session } = await setup();

    expect(() => service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1',
      request: { kind: 'collect', title: 'Choose a device', pages: [{ pageId: 'page-1', fields: [
        { fieldId: 'device', factKey: 'ui.device', label: 'Device', required: true, type: 'text' },
      ] }] },
    })).toThrow('cannot be represented');
  });

  it('accepts only one concurrent response from tabs using the same interaction version', async () => {
    const { database, project, conversation, service, session } = await setup();
    const interaction = service.requestInteraction({ sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1', request: collectRequest() });
    const makeResponse = (clientRequestId: string) => ({
      protocol: 'artis-interaction' as const,
      version: 1 as const,
      interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion,
      expectedBriefVersion: interaction.briefVersion,
      clientRequestId,
      action: 'submit' as const,
      answers: [{ fieldId: 'direction', value: { kind: 'option' as const, optionId: 'photo' } }],
    });
    const results = await Promise.allSettled([
      Promise.resolve().then(() => service.submitResponse(project.id, conversation.id, makeResponse('tab-a'))),
      Promise.resolve().then(() => service.submitResponse(project.id, conversation.id, makeResponse('tab-b'))),
    ]);

    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toMatchObject([{ reason: expect.any(CreativeSessionConflictError) }]);
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM interaction_responses').get()).toEqual({ count: 1 });
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM continuation_outbox').get()).toEqual({ count: 1 });
  });

  it('increments brief versions and invalidates pending interactions and issued authorizations', async () => {
    const { project, conversation, service, session } = await setup();
    const interaction = service.requestInteraction({ sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, sourceRunId: 'run-1', request: collectRequest() });

    expect(service.updateBrief({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      expectedBriefVersion: 1,
      content: {
        schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1,
        facts: [{ key: 'goal', value: 'Updated storefront', source: 'user-answer', needsConfirmation: false }],
      },
    }).briefVersion).toBe(2);
    expect(service.getInteraction(project.id, conversation.id, interaction.interactionId)?.state).toBe('superseded');
    expect(() => service.updateBrief({ sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id, expectedBriefVersion: 1, content: {} })).toThrow(CreativeSessionConflictError);
  });

  it('creates one idempotent creative session from explicit UI shortcut fields', async () => {
    const { database, service, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const direct = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'shortcut-request-1',
      message: 'Build a mobile storefront.',
      request: { output: 'html', device: 'mobile', viewport: { width: 390, height: 844 } },
    });
    const replay = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'shortcut-request-1',
      message: 'Build a mobile storefront.',
      request: { output: 'html', device: 'mobile', viewport: { width: 390, height: 844 } },
    });

    expect(direct).toMatchObject({ briefVersion: 1, briefHash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(replay).toEqual(direct);
    expect(database.db.prepare('SELECT COUNT(*) AS count FROM creative_sessions').get()).toEqual({ count: 2 });
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('executing');
    expect(() => new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'shortcut-request-1',
      message: 'Build a mobile storefront.',
      request: { output: 'image', device: 'mobile', viewport: { width: 390, height: 844 } },
    })).toThrow(CreativeSessionConflictError);
  });

  it('supersedes a stale direct UI session before starting regeneration', async () => {
    const { database, service, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const request = { output: 'html' as const, device: 'mobile' as const, viewport: { width: 390, height: 844 } };

    const first = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'shortcut-request-1',
      message: 'Build a mobile storefront.',
      request,
    });
    const second = new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'shortcut-request-2',
      message: 'Regenerate the storefront.',
      request,
    });

    expect(second).not.toEqual(first);
    expect(database.db.prepare(`SELECT state FROM creative_sessions WHERE id = ?`).get(first.sessionId)).toEqual({ state: 'canceled' });
    expect(database.db.prepare(`SELECT state FROM creative_sessions WHERE id = ?`).get(second.sessionId)).toEqual({ state: 'executing' });
  });

  it('supersedes pending interactions and cancels media when replacing an active UI session', async () => {
    const { database, project, conversation, session } = await setup();
    const cancelMediaTasks = vi.fn();
    const service = new CreativeSessionService(database, cancelMediaTasks);

    service.registerScenario('ui-design', designScenario);
    const firstInteraction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-pending-ui',
      request: collectRequest(),
    });

    service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: firstInteraction.interactionId,
      expectedInteractionVersion: firstInteraction.interactionVersion, expectedBriefVersion: 1,
      clientRequestId: 'answer-before-replacement', action: 'submit',
      answers: [{ fieldId: 'direction', value: { kind: 'option', optionId: 'photo' } }],
    });

    const interaction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'run-pending-ui-2',
      request: collectRequest(),
    });

    new DesignConsultation(database, service).createDirectUISession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'replace-pending-ui',
      message: 'Create a new product page.',
      request: { output: 'html', device: 'desktop' },
    });

    expect(service.listSessions(project.id, conversation.id).find(item => item.sessionId === session.sessionId)?.state).toBe('canceled');
    expect(service.getInteraction(project.id, conversation.id, interaction.interactionId)?.state).toBe('superseded');
    expect(cancelMediaTasks).toHaveBeenCalledExactlyOnceWith(session.sessionId, interaction.briefVersion);
    expect(service.listPendingContinuations()).toHaveLength(0);
    expect(() => service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: interaction.interactionVersion, expectedBriefVersion: interaction.briefVersion,
      clientRequestId: 'stale-after-replacement', action: 'submit',
      answers: [{ fieldId: 'direction', value: { kind: 'option', optionId: 'photo' } }],
    })).toThrow(CreativeSessionConflictError);
  });

  it('rejects direct UI creation while another scenario is active without canceling it', async () => {
    const { database, service, project, conversation, session } = await setup();

    database.db.prepare(`UPDATE creative_sessions SET state = 'canceled' WHERE id = ?`).run(session.sessionId);
    const imageSession = service.createSession({
      projectId: project.id,
      conversationId: conversation.id,
      scenarioId: 'image',
      scenarioVersion: 1,
      initialBrief: { schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1, facts: [] },
    });

    database.db.prepare(`UPDATE creative_sessions SET state = 'executing' WHERE id = ?`).run(imageSession.sessionId);

    let conflict: unknown;

    try {
      new DesignConsultation(database, service).createDirectUISession({
        projectId: project.id,
        conversationId: conversation.id,
        clientRequestId: 'ui-while-image-active',
        message: 'Create a product page.',
        request: { output: 'html', device: 'desktop' },
      });
    } catch (error) {
      conflict = error;
    }

    expect(conflict).toBeInstanceOf(CreativeSessionConflictError);
    expect(conflict).toMatchObject({ code: 'ACTIVE_SESSION_CONFLICT' });
    expect(database.db.prepare(`SELECT state FROM creative_sessions WHERE id = ?`).get(imageSession.sessionId)).toEqual({ state: 'executing' });
    expect(database.db.prepare(`SELECT COUNT(*) AS count FROM creative_sessions WHERE scenario_id = 'ui-design'`).get()).toEqual({ count: 1 });
  });

  it('records direct media execution against its creative session', async () => {
    const { database, service, project } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const request = {
      protocolVersion: 1 as const,
      clientRequestId: 'media-request-1',
      surface: 'image' as const,
      providerId: 'custom-image' as const,
      model: 'configured-image',
      prompt: 'Expand the source image',
      inputAssetPaths: ['artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png'],
      maskAssetPath: 'artis-resource:30645e7f0f0b62d2b60e79b2e85077e45c41e256fdf73855f75b1c274a674ef9.png',
      options: { size: '1024x1024' },
    };
    const execution = service.createDirectMediaSession({
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: request.clientRequestId,
      brief: {
        schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
        facts: [{ key: 'goal', value: request.prompt, source: 'user-explicit', needsConfirmation: false }],
      },
    });
    const tasks = new MediaTaskStore(database, '/tmp/artis-media-session-test');
    const task = tasks.create(project.id, request, execution)!.task;

    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('executing');
    tasks.setStatus(task.id, 'done', { file: { path: 'artis-resource:283139b3d0518057067c46e4e0c4ffd2f26cb1e6b3e1515339f7a61e7365015f.png', mimeType: 'image/png', size: 1 } });
    service.completeExecution(execution, 'delivered');
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('delivered');
  });

  it('replays a continuation after run creation and daemon restart without launching a duplicate run', async () => {
    const { directory, database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const snapshot: CanvasSnapshot = {
      protocolVersion: PROTOCOL_VERSION, canvasRevision: 0, snapshotId: 'snapshot-continuation-restart', capturedAt: new Date().toISOString(),
      document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: true, maxCommands: 0 },
    };
    const session = service.createSession({
      projectId: project.id,
      conversationId: conversation.id,
      scenarioId: 'image',
      scenarioVersion: 1,
      runtimeContext: {
        runtimeId: 'creative-test', task: { kind: 'agent' }, canvasRevision: 0, canvasVersion: 0,
        canvasContentHash: 'a'.repeat(64), canvasSnapshot: snapshot,
      },
      initialBrief: { schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1, facts: [] },
    });
    const interaction = service.requestInteraction({
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      sourceRunId: 'source-run',
      request: collectRequest(),
    });

    const response = service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'durable-answer', action: 'submit',
      answers: [{ fieldId: 'direction', value: { kind: 'option', optionId: 'photo' } }],
    });

    database.close();
    const reopened = new AgentDatabase(directory);

    databases.push(reopened);
    await reopened.initialize();
    const recovered = new CreativeSessionService(reopened).getContinuationJob(response.continuationId!)!;

    expect(recovered).toMatchObject({
      responseId: response.responseId,
      sessionId: session.sessionId,
      projectId: project.id,
      conversationId: conversation.id,
      response: { clientRequestId: 'durable-answer' },
      runtimeContext: { runtimeId: 'creative-test', task: { kind: 'agent' } },
    });
    const runtimeStarts: string[] = [];
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'creative-test', displayName: 'Creative test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'creative-test', available: true }),
      start: async (input, sink) => {
        runtimeStarts.push(input.runId);
        await sink.end('completed');

        return {};
      },
      cancel: async () => {},
    };
    const runStore = new RunDirectoryStore(directory);
    const runs = new RunService(runStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => directory,
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
    });

    await runs.initialize();
    const firstDispatch = await runs.createCreativeContinuation(recovered);

    expect(firstDispatch.created).toBe(true);
    expect(firstDispatch.run.status).toBe('completed');
    expect(reopened.db.prepare('SELECT state FROM continuation_outbox WHERE id = ?').get(recovered.continuationId)).toEqual({ state: 'pending' });
    await runs.close();
    reopened.close();

    const restartedDatabase = new AgentDatabase(directory);

    databases.push(restartedDatabase);
    await restartedDatabase.initialize();
    const restartedSessions = new CreativeSessionService(restartedDatabase);

    restartedSessions.registerScenario('ui-design', designScenario);
    const replayedJob = restartedSessions.listPendingContinuations()[0];
    const restartedRunStore = new RunDirectoryStore(directory);
    const restartedRuns = new RunService(restartedRunStore, new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => directory,
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
    });

    await restartedRuns.initialize();
    const replayedDispatch = await restartedRuns.createCreativeContinuation(replayedJob);

    expect(replayedJob.continuationId).toBe(recovered.continuationId);
    expect(replayedDispatch).toMatchObject({ created: false, run: { runId: firstDispatch.run.runId, status: 'completed' } });
    expect(runtimeStarts).toEqual([firstDispatch.run.runId]);
    expect(await restartedRunStore.list()).toHaveLength(1);
    expect(restartedSessions.markContinuationDelivered(recovered.continuationId)).toBe(true);
    expect(restartedSessions.markContinuationDelivered(recovered.continuationId)).toBe(false);
    expect(restartedDatabase.db.prepare('SELECT state FROM continuation_outbox WHERE id = ?').get(recovered.continuationId)).toEqual({ state: 'delivered' });
  });

  it('consumes one answered-interaction authorization per image in a follow-up run', async () => {
    const { database, project, service } = await setup();
    const conversation = new ConversationStore(database).create(project.id, { titleSource: 'default', title: '' })!;
    const snapshot: CanvasSnapshot = {
      protocolVersion: PROTOCOL_VERSION, canvasRevision: 0, snapshotId: 'snapshot-creative', capturedAt: new Date().toISOString(),
      document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: [], readOnly: false, maxCommands: 0 },
    };
    const brief = {
      schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
      facts: [{ key: 'goal', value: 'Coffee poster', source: 'user-explicit', needsConfirmation: false }],
    };
    const session = service.createSession({
      projectId: project.id, conversationId: conversation.id, scenarioId: 'image', scenarioVersion: 1,
      initialBrief: brief,
      runtimeContext: {
        runtimeId: 'creative-test', canvasRevision: 0, canvasVersion: 0,
        canvasContentHash: 'a'.repeat(64), canvasSnapshot: snapshot,
      },
    });
    const mediaRequest = { surface: 'image' as const, providerId: 'custom-image' as const, model: 'test-model', prompt: 'Coffee poster' };
    const interaction = service.requestInteraction({
      sessionId: session.sessionId, projectId: project.id, conversationId: conversation.id,
      sourceRunId: 'source-run', request: {
        kind: 'collect', title: 'Choose product shots', pages: [{ pageId: 'page-1', fields: [{
          fieldId: 'shots', factKey: 'contentFocus', label: 'Product shots', required: true,
          type: 'multi-select', minSelected: 2, maxSelected: 5,
          options: [{ id: 'main', label: 'Main image' }, { id: 'detail', label: 'Print detail' }],
        }] }],
      },
    });

    service.submitResponse(project.id, conversation.id, {
      protocol: 'artis-interaction', version: 1, interactionId: interaction.interactionId,
      expectedInteractionVersion: 1, expectedBriefVersion: 1, clientRequestId: 'answer-image-1', action: 'submit',
      answers: [{ fieldId: 'shots', value: { kind: 'options', optionIds: ['main', 'detail'] } }],
    });

    let providerCreateCount = 0;
    const executionContexts: { sessionId: string; briefVersion: number }[] = [];
    const taskStore = new MediaTaskStore(database, '/tmp/artis-creative-runtime-test');
    const runtime: AgentRuntimeAdapter = {
      descriptor: { id: 'creative-test', displayName: 'Creative test', protocolVersion: PROTOCOL_VERSION, capabilities: [] },
      detect: async () => ({ runtimeId: 'creative-test', available: true }),
      start: async (_input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, context) => {
        for (let index = 0; index < 2; index += 1) {
          const creativeExecution = await context.getCreativeExecutionContext?.();

          expect(creativeExecution).toBeDefined();
          executionContexts.push(creativeExecution!);
          const task = taskStore.create(project.id, {
            ...mediaRequest, protocolVersion: PROTOCOL_VERSION, clientRequestId: `paid-request-${index}`,
            prompt: `${mediaRequest.prompt} ${index}`, assetName: `Coffee poster ${index}`,
          }, creativeExecution)!.task;

          taskStore.setStatus(task.id, 'done', {
            file: { path: `artis-resource:${String(index).padStart(64, 'b')}.png`, mimeType: 'image/png', size: 12 },
          });
          providerCreateCount += 1;
        }
        await sink.end('completed');

        return {};
      },
      cancel: async () => {},
    };
    const runs = new RunService(new InMemoryRunStore(), new RuntimeRegistry([runtime]), {
      builtInSkills: await loadBuiltInSkills(),
      resolveProjectDirectory: () => '/test-creative-project',
      prepareProjectDirectory: async () => {},
      stageBuiltInSkills: async () => {},
      findCreativeExecutionContext: (projectId, conversationId) => service.findCreativeExecutionContext(projectId, conversationId),
      completeCreativeExecution: (execution, state) => service.completeExecution(execution, state),
    });

    await runs.initialize();
    const continuation = await runs.createRun({
      protocolVersion: PROTOCOL_VERSION,
      projectId: project.id,
      conversationId: conversation.id,
      clientRequestId: 'follow-up-after-form',
      message: '继续',
      runtimeId: 'creative-test',
      agentId: 'agent',
      task: { kind: 'agent' },
      canvasRevision: 0,
      canvasVersion: 0,
      canvasContentHash: 'a'.repeat(64),
      canvasSnapshot: snapshot,
    });

    expect(continuation.run.status).toBe('completed');
    expect(providerCreateCount).toBe(2);
    expect(executionContexts).toEqual([
      { sessionId: session.sessionId, briefVersion: 2, scenarioId: 'image' },
      { sessionId: session.sessionId, briefVersion: 2, scenarioId: 'image' },
    ]);
    expect(service.listSessions(project.id, conversation.id)[0].state).toBe('delivered');
  });
});
