import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type { CreateMediaTaskRequest, MediaTaskRecord } from '@galacean/artis-app-protocol';
import { loadBuiltInDesignSystems } from '@galacean/artis-plugins/ui-design/server/catalog';
import { UIArtifactFileStore } from '@galacean/artis-plugins/ui-design/server/artifact-file-store';
import { UIDesignSystemFileStore } from '@galacean/artis-plugins/ui-design/server/design-system-file-store';
import { UIProjectFileStore } from '@galacean/artis-plugins/ui-design/server/project-file-store';
import { UIWorkflowService } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import type { UIWorkflowServiceOptions } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import {
  createUIAgentAction,
  isDesignSystemDefinition,
  validateUIAgentResponse,
} from '@galacean/artis-plugins/ui-design/server/action-registry';
import type { UIAgentAction, UIAgentActionType } from '@galacean/artis-plugins/ui-design/server/action-registry';
import { Ajv } from 'ajv';
import { UIFileConflictError, UIFileFormatError } from '@galacean/artis-plugins/ui-design/server/file-system';
import { createHTMLDocumentWithCSS } from '@galacean/artis-plugins/ui-design/server/html-document';
import { uiStorage } from '../ui-storage-fixture.js';

describe('UI HTML document', () => {
  it.each<[UIAgentActionType, unknown]>([
    ['resolve_request', { decision: 'ready', summary: ' ' }],
    ['resolve_request', { decision: 'ready', summary: 'Ready', extra: true }],
    ['plan_page', { title: 'Page', summary: 'Summary', sections: [], imageNeeds: [] }],
    ['define_design_system', { definition: {} }],
    ['define_image_prompt', { prompt: '\t' }],
    ['write_html_chunk', { content: '<main></main>', done: 'true' }],
    ['write_html_chunk', { content: '<img src="ui-media:hero" alt="Headphones">', done: false, media: [{ id: 'Hero', alt: 'Headphones', prompt: 'A studio product image.' }] }],
    ['write_html_chunk', { content: 'a'.repeat(16_001), done: false }],
    ['complete_html', { extra: true }],
  ])('uses the advertised %s schema for rejecting malformed responses', (type, response) => {
    const action = createUIAgentAction('action-test', type, 0);
    const validate = new Ajv().compile(action.responseSchema);

    expect(validate(response)).toBe(false);
    expect(() => validateUIAgentResponse(type, response)).toThrow(UIFileFormatError);
  });

  it.each<[UIAgentActionType, unknown]>([
    ['resolve_request', { decision: 'needs_input', summary: 'Missing context', questions: [] }],
    ['plan_page', { title: 'Page', summary: 'Summary', sections: [
      { id: 'same', title: 'First', description: 'First section' },
      { id: 'same', title: 'Second', description: 'Second section' },
    ], imageNeeds: [] }],
    ['write_html_chunk', { content: '\ud83d\ude00'.repeat(15_001), done: false }],
    ['write_html_chunk', { content: '<!doctype html><main>Hello</main>', done: true }],
    ['write_html_chunk', { content: '<main>Hello</main></body></html>', done: true }],
  ])('preserves the additional %s semantic constraints', (type, response) => {
    expect(() => validateUIAgentResponse(type, response)).toThrow();
  });

  it('allows body-like selectors and custom elements in HTML chunks', () => {
    expect(() => validateUIAgentResponse('write_html_chunk', {
      content: '<style>body { margin: 0; }</style><header>Top</header><body-card>Content</body-card>',
      done: true,
    })).not.toThrow();
  });

  it('requires the primary color declared by the design-system action schema', () => {
    const definition = {
      name: 'Example', description: 'Example system', colors: { strategy: 'fidelity' },
      typography: { tone: 'professional', expression: 'restrained', reading: 'interface' },
      cornerRadius: 'subtle', density: 'compact', productSurface: 'webapp',
      visualDirection: { tone: 'professional', material: 'flat', imagery: 'product', keywords: [], avoid: [] },
      coreModules: [],
    };

    expect(isDesignSystemDefinition(definition)).toBe(false);
    expect(() => validateUIAgentResponse('define_design_system', { definition })).toThrow();
    expect(isDesignSystemDefinition({ ...definition, colors: { ...definition.colors, primary: '#123456' } })).toBe(true);
  });

  it('escapes the title while preserving the body, token CSS, and workflow markers', () => {
    const css = ':root { --ui-color-primary: #123456; }';
    const body = '<main><h1>Keep this markup</h1></main>';
    const document = createHTMLDocumentWithCSS({ workflowId: 'workflow-1', designSystemSnapshotId: 'snapshot-1' }, '<Title> & "quoted"', body, css);

    expect(document.css).toBe(css);
    expect(document.html).toContain('<title>&lt;Title&gt; &amp; &quot;quoted&quot;</title>');
    expect(document.html).toContain('<link rel="stylesheet" href="styles/tokens.css">');
    expect(document.html).toContain('<body data-ui-workflow="workflow-1" data-ui-design-snapshot="snapshot-1">');
    expect(document.html).toContain(body);
  });

  it('omits the design-system marker when no snapshot is pinned', () => {
    const document = createHTMLDocumentWithCSS({ workflowId: 'workflow-1' }, 'Title', '<main></main>', '');

    expect(document.html).toContain('<body data-ui-workflow="workflow-1">');
    expect(document.html).not.toContain('data-ui-design-snapshot');
  });
});

describe('UI workflow service', () => {
  let dataDirectory: string;
  let workflows: UIProjectFileStore;
  let artifacts: UIArtifactFileStore;
  let designSystems: UIDesignSystemFileStore;
  let service: UIWorkflowService;

  beforeEach(async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-workflow-'));
    workflows = new UIProjectFileStore(await uiStorage(dataDirectory));
    artifacts = new UIArtifactFileStore(await uiStorage(dataDirectory));
    designSystems = new UIDesignSystemFileStore(await uiStorage(dataDirectory));
    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
    });
  });

  afterEach(async () => {
    await rm(dataDirectory, { recursive: true, force: true });
  });

  it('lists built-in design systems without a project and marks the default', async () => {
    const catalog = await service.readBuiltInDesignSystems();
    const standard = catalog.designSystems.find(system => system.reference.id === 'builtin:artis-standard');

    expect(catalog.designSystems.every(system => system.source === 'builtin' && system.readOnly)).toBe(true);
    expect(catalog.defaultDesignSystem).toEqual(standard?.reference);
  });

  it('provides the default design system and persists validated project settings and systems', async () => {
    const context = await service.readProjectContext('project-1');
    const standard = context.designSystems.find(system => system.reference.id === 'builtin:artis-standard');

    expect(context.config.configVersion).toBe(0);
    expect(context.config.defaults.designSystem).toEqual(standard?.reference);
    expect(standard?.source).toBe('builtin');
    expect(standard?.readOnly).toBe(true);

    const updated = await service.updateProjectConfig('project-1', 0, {
      output: 'image',
      device: 'mobile',
      designSystem: standard!.reference,
    });

    expect(updated).toMatchObject({
      configVersion: 1,
      defaults: { output: 'image', device: 'mobile', designSystem: standard!.reference },
    });
    await expect(service.updateProjectConfig('project-1', 0, { output: 'html', device: 'desktop' }))
      .rejects.toBeInstanceOf(UIFileConflictError);

    const renamedMarkdown = standard!.markdown.replace('name: Artis Standard', 'name: M10 Clean Theme');
    const imported = await service.saveProjectDesignSystem('project-1', {
      expectedRevision: 0,
      markdown: renamedMarkdown,
    });

    expect(imported.source).toBe('project');
    expect(imported.readOnly).toBe(false);
    expect(imported.name).toBe('M10 Clean Theme');
    expect(imported.reference.revision).toBe(1);
    expect((await service.readProjectContext('project-1')).designSystems
      .find(system => system.reference.id === imported.reference.id)?.name).toBe('M10 Clean Theme');
    await expect(service.saveProjectDesignSystem('project-1', {
      designSystemId: imported.reference.id.slice('project:'.length),
      expectedRevision: 0,
      markdown: imported.markdown,
    })).rejects.toBeInstanceOf(UIFileConflictError);
  });

  it('runs an HTML workflow through immutable artifact publication and receipt replay', async () => {
    const notion = (await service.readProjectContext('project-1')).designSystems.find(system => system.reference.id === 'builtin:notion');
    const startInput = {
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop', viewport: { width: 1280, height: 800 }, designSystem: notion!.reference },
      message: 'Create a compact project dashboard.',
      activationSource: 'explicit-task',
    } as const;
    let result = await service.start(startInput);
    const duplicateStart = await service.start(startInput);

    expect(duplicateStart.workflow.workflowId).toBe(result.workflow.workflowId);
    await expect(service.start({ ...startInput, message: 'Create a different page.' })).rejects.toBeInstanceOf(UIFileConflictError);

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A compact project dashboard.' });
    expect(result.action?.type).toBe('plan_page');
    result = await submit(service, result, 'run-1', {
      title: 'Project dashboard',
      summary: 'A compact dashboard with clear project status.',
      sections: [{ id: 'overview', title: 'Overview', description: 'Status and next steps.' }],
      imageNeeds: [],
    });
    expect(result.action?.type).toBe('write_html_chunk');
    result = await submit(service, result, 'run-1', { content: '<main><h1>Project overview</h1></main>', done: true });
    expect(result.action?.type).toBe('complete_html');

    const completeAction = result.action!;
    const completed = await submit(service, result, 'run-1', {});
    const replay = await service.submitAction(
      'project-1',
      completed.workflow.workflowId,
      'run-1',
      completeAction.actionId,
      completeAction.stateVersion,
      {},
    );

    expect(completed.workflow.status).toBe('completed');
    expect(replay.replayed).toBe(true);
    expect(completed.artifact).toMatchObject({ kind: 'html', renderer: 'html', title: 'Project dashboard', revision: 1 });
    const revision = await artifacts.readRevision('project-1', completed.artifact!.id, 1);
    const document = await service.readProjectArtifactDocument('project-1', completed.artifact!.id, 1);

    expect(revision?.files.get('index.html')?.toString()).toContain('data-ui-workflow');
    expect(revision?.files.get('index.html')?.toString()).toContain('Project overview');
    expect(revision?.files.get('styles/tokens.css')?.toString()).toContain('--ui-color-primary');
    expect(document).toMatchObject({
      artifactRef: { id: completed.artifact!.id, revision: 1 },
      kind: 'html',
      entry: 'index.html',
    });
    expect(document?.files['index.html']).toContain('Project overview');
    expect(completed.artifact?.quality).toMatchObject({ schemaVersion: 1, rulesetVersion: '1', designSystem: notion!.reference, findings: [] });
    expect(document?.quality).toEqual(completed.artifact?.quality);
    expect(revision?.manifest.quality).toEqual(completed.artifact?.quality);
    expect(document?.quality?.sourceHash).toBe(createHash('sha256').update(canonicalSerialize({
      html: document!.files['index.html'], tokenCSS: document!.files['styles/tokens.css'],
    })).digest('hex'));
    expect((await service.listProjectArtifactRevisions('project-1', completed.artifact!.id))[0].quality).toEqual(document?.quality);
    const other = await service.readConversationContext('project-1', 'conversation-2');

    expect(other.recentArtifacts.map(item => item.id)).toContain(completed.artifact!.id);
    expect(other.recoverableWorkflows).toEqual([]);
    const published = await service.publishedFiles('project-1', completed.artifact!.id, 1);

    expect(published.files.has('design-system/DESIGN.md')).toBe(true);
    expect(published.files.get('index.html')?.toString()).toContain('Project overview');
    await expect(service.publishedFiles('project-2', completed.artifact!.id, 1)).rejects.toThrow('not found');
    const restartedArtifacts = new UIArtifactFileStore(await uiStorage(dataDirectory));

    expect((await restartedArtifacts.readRevision('project-1', completed.artifact!.id, 1))?.manifest.quality).toEqual(document?.quality);
    expect((await workflows.getWorkflow('project-1', completed.workflow.workflowId))?.actionReceipts).toHaveProperty(result.action!.actionId);

    const revisionInput = {
      ...startInput,
      request: {
        output: 'html', device: 'desktop', viewport: { width: 1280, height: 800 },
        targetArtifact: { id: completed.artifact!.id, revision: completed.artifact!.revision },
        sourceWorkflowId: completed.workflow.workflowId,
        revisionMode: 'replace-selected',
      },
      message: 'Add a campaign video above the dashboard title.',
    } as const;
    const revised = await service.start(revisionInput);
    const revisedReplay = await service.start(revisionInput);

    expect(revised.workflow.workflowId).not.toBe(completed.workflow.workflowId);
    expect(revised.action?.type).toBe('resolve_request');
    expect(revisedReplay.workflow.workflowId).toBe(revised.workflow.workflowId);

    const variant = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-variant',
      request: {
        output: 'html', device: 'desktop', viewport: { width: 1280, height: 800 },
        targetArtifact: { id: completed.artifact!.id, revision: 1 }, sourceWorkflowId: completed.workflow.workflowId,
        revisionMode: 'new-variant', referenceArtifactIds: [completed.artifact!.id],
      },
      message: 'Regenerate the dashboard.',
      activationSource: 'explicit-task',
    });

    expect(variant.action?.context.sourceWorkflow).toMatchObject({
      workflowId: completed.workflow.workflowId,
      request: startInput.request,
      confirmedSummary: 'A compact project dashboard.',
    });
    expect(variant.workflow.request.designSystem).toEqual(notion?.reference);
    expect(variant.action?.context.designSystem).toMatchObject({ id: 'builtin:notion', revision: notion?.reference.revision });
  });

  it('revises selected source findings, rechecks the result and preserves the original report', async () => {
    let original = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-quality',
      request: { output: 'html', device: 'desktop' }, message: 'Create a product page.', activationSource: 'explicit-task',
    });

    original = await submit(service, original, 'run-quality', { decision: 'ready', summary: 'A product page.' });
    original = await submit(service, original, 'run-quality', {
      title: 'Product', summary: 'Product overview', sections: [{ id: 'product', title: 'Product', description: 'Overview' }], imageNeeds: [],
    });
    original = await submit(service, original, 'run-quality', { content: '<main><p>3x faster</p><img src="product.png"></main>', done: true });
    original = await submit(service, original, 'run-quality', {});
    const source = original.artifact!;

    expect(source.quality?.findings.map(finding => finding.ruleId)).toEqual(expect.arrayContaining(['metric-source', 'image-alt']));
    const revisionRequest = {
      output: 'html', device: 'desktop', targetArtifact: { id: source.id, revision: source.revision },
      sourceWorkflowId: original.workflow.workflowId, revisionMode: 'replace-selected', designSystem: source.quality!.designSystem,
      qualityRevision: { sourceHash: source.quality!.sourceHash, findingIndexes: [source.quality!.findings.findIndex(finding => finding.ruleId === 'image-alt')] },
    } as const;

    for (const invalid of [
      { sourceHash: 'f'.repeat(64), findingIndexes: [0] },
      { sourceHash: source.quality!.sourceHash, findingIndexes: [26] },
      { sourceHash: source.quality!.sourceHash, findingIndexes: [0, 0] },
    ]) {
      await expect(service.start({
        projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-invalid-quality',
        request: { ...revisionRequest, qualityRevision: invalid }, message: 'Apply selected suggestions.', activationSource: 'explicit-task',
      })).rejects.toBeInstanceOf(UIFileConflictError);
    }
    let revised = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-quality-revision',
      request: {
        output: 'html', device: 'desktop', targetArtifact: { id: source.id, revision: source.revision },
        sourceWorkflowId: original.workflow.workflowId, revisionMode: 'replace-selected', designSystem: source.quality!.designSystem,
        qualityRevision: { sourceHash: source.quality!.sourceHash, findingIndexes: [source.quality!.findings.findIndex(finding => finding.ruleId === 'image-alt')] },
      },
      message: 'Apply the image-alt suggestion in targetArtifact.quality.findings. Preserve other content.', activationSource: 'explicit-task',
    });

    expect(revised.action?.context.targetArtifact).toMatchObject({ id: source.id, revision: 1, quality: source.quality });
    expect(revised.action?.context.targetArtifact).toMatchObject({ qualityRevision: {
      findings: [source.quality!.findings.find(finding => finding.ruleId === 'image-alt')],
      instructions: expect.stringContaining('ask for missing information instead of inventing it'),
    } });
    revised = await submit(service, revised, 'run-quality-revision', { decision: 'ready', summary: 'Add alternative text.' });
    revised = await submit(service, revised, 'run-quality-revision', {
      title: 'Product', summary: 'Product overview', sections: [{ id: 'product', title: 'Product', description: 'Overview' }], imageNeeds: [],
    });
    revised = await submit(service, revised, 'run-quality-revision', { content: '<main><p>3x faster</p><img src="product.png" alt="Product photo"></main>', done: true });
    revised = await submit(service, revised, 'run-quality-revision', {});

    expect(revised.artifact).toMatchObject({ id: source.id, revision: 2 });
    expect(revised.artifact?.quality?.findings.map(finding => finding.ruleId)).toContain('metric-source');
    expect(revised.artifact?.quality?.findings.map(finding => finding.ruleId)).not.toContain('image-alt');
    expect(revised.artifact?.quality?.sourceHash).not.toBe(source.quality?.sourceHash);
    expect((await artifacts.readRevision('project-1', source.id, 1))?.manifest.quality).toEqual(source.quality);
    const revisions = await service.listProjectArtifactRevisions('project-1', source.id);

    expect(revisions.map(revision => revision.revision)).toEqual([1, 2]);
    expect(revisions[1].quality).toEqual(revised.artifact?.quality);
    await expect(service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-stale-quality',
      request: { ...revisionRequest, qualityRevision: { ...revisionRequest.qualityRevision, findingIndexes: [...revisionRequest.qualityRevision.findingIndexes] } },
      message: 'Apply selected suggestions.', activationSource: 'explicit-task',
    })).rejects.toThrow('stale');
  });

  it('uses user copy and confirmed facts as metric context, never agent-authored summaries', async () => {
    let result = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-1',
      request: { output: 'html', device: 'desktop' }, message: 'Use our supplied 99.9% uptime claim.', activationSource: 'explicit-task',
      creativeExecution: { sessionId: 'creative-1', briefVersion: 1, confirmedFacts: [
        { key: 'constraints', value: ['Our source says 10x faster.'], source: 'user-answer', needsConfirmation: false },
      ] },
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'We can promise 3x more productive.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product', summary: 'Claims include 3x more productive.',
      sections: [{ id: 'product', title: 'Product', description: 'Claim details.' }], imageNeeds: [],
    });
    result = await submit(service, result, 'run-1', { content: '<main><p>99.9% up', done: false });
    result = await submit(service, result, 'run-1', { content: 'time</p><p>10x faster</p><p>3x more productive</p><p>占位文本</p></main>', done: true });
    const completed = await submit(service, result, 'run-1', {});
    const findings = completed.artifact!.quality!.findings;

    expect(completed.workflow.status).toBe('completed');
    expect(findings.map(finding => finding.ruleId)).toEqual(['metric-source', 'filler-copy']);
    expect(findings[0].evidence.snippet).toBe('3x more productive');
  });

  it('applies an agent-mediated design-system choice to the pending HTML workflow', async () => {
    const projectContext = await service.readProjectContext('project-1');
    const selected = projectContext.designSystems.find(system => system.reference.id === 'builtin:linear')!;
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page; use a refined system that fits the visual direction.',
      activationSource: 'explicit-task',
    });

    expect(result.action?.context.designSystemSelection).toMatchObject({
      source: 'built-in-fallback',
      availableOptions: expect.arrayContaining([expect.objectContaining({ reference: selected.reference, name: selected.name })]),
    });
    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A refined product detail page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'A refined product page with gallery and details.',
      sections: [{ id: 'product', title: 'Product', description: 'Gallery and details.' }],
      imageNeeds: [],
    });
    const previousSnapshotId = result.workflow.designSystemSnapshotId;
    const creativeExecution = {
      sessionId: 'session-system-choice',
      briefVersion: 2,
      uiDesignSystem: selected.reference,
      confirmedFacts: [{
        key: 'ui.designSystem' as const,
        value: selected.reference,
        source: 'user-answer' as const,
        responseId: 'response-system-choice',
        needsConfirmation: false,
      }],
    };
    const resumed = await service.resume('project-1', result.workflow.workflowId, 'run-2', 'conversation-1', creativeExecution);

    expect(resumed.workflow.request.designSystem).toEqual(selected.reference);
    expect(resumed.workflow.designSystemSnapshot).toEqual(selected.reference);
    expect(resumed.workflow.designSystemSnapshotId).not.toBe(previousSnapshotId);
    expect(resumed.action?.context).toMatchObject({
      designSystemConfirmed: true,
      designSystemSelection: { current: selected.reference, source: 'user-answer' },
      designSystem: { id: selected.reference.id },
    });
  });

  it.each(['resume', 'run-completed'] as const)('generates HTML page images in parallel and publishes them on %s', async completion => {
    const image = Buffer.alloc(33);

    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image, 0);
    image.writeUInt32BE(13, 8);
    image.write('IHDR', 12, 'ascii');
    image.writeUInt32BE(1, 16);
    image.writeUInt32BE(1, 20);
    image[24] = 8;
    image[25] = 6;
    const mediaTasks = new Map<string, MediaTaskRecord>();
    const createdRequests: CreateMediaTaskRequest[] = [];
    const waitedTaskIds: string[] = [];
    const media: NonNullable<UIWorkflowServiceOptions['mediaService']> = {
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [],
        models: [{ id: 'image-model', label: 'Image', hint: '', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
      create: (_projectId: string, request: CreateMediaTaskRequest) => {
        createdRequests.push(request);
        const id = `media-task-${createdRequests.length}`;
        const task: MediaTaskRecord = {
          id,
          projectId: 'project-1',
          clientRequestId: request.clientRequestId,
          status: 'queued',
          surface: 'image',
          providerId: 'custom-image',
          model: 'image-model',
          request: { prompt: request.prompt, assetName: request.assetName },
          progress: [],
          startedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        mediaTasks.set(id, task);

        return { protocolVersion: PROTOCOL_VERSION, task, created: true };
      },
      get: taskId => mediaTasks.get(taskId),
      wait: async taskId => {
        waitedTaskIds.push(taskId);

        return mediaTasks.get(taskId);
      },
      readProjectImage: async () => ({ bytes: image, mimeType: 'image/png' }),
      cancelTasksAndWait: async () => [],
    };

    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService: media,
    });
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page with a hero image and a detail image. Use our supplied claim: 10x faster.',
      activationSource: 'explicit-task',
      creativeExecution: { sessionId: 'session-image-policy', briefVersion: 2, uiImagePolicy: 'generate' },
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page with two generated product images.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'A product page with image-led product details.',
      sections: [{ id: 'product', title: 'Product', description: 'Product information and imagery.' }],
      imageNeeds: [
        { id: 'hero', alt: 'Earbuds', description: 'Hero product image.' },
        { id: 'detail', alt: 'Earbud controls', description: 'Close-up of the controls.' },
      ],
    });
    result = await submit(service, result, 'run-1', {
      content: '<main><img src="ui-media:hero" alt="Earbuds"><img src=\'ui-media:detail\' alt=\'Earbud controls\'>',
      done: false,
      media: [
        { id: 'hero', alt: 'Earbuds', prompt: 'A studio hero image of wireless earbuds.' },
        { id: 'detail', alt: 'Earbud controls', prompt: 'A close-up product image of earbud controls.' },
      ],
    });
    expect(result.action?.type).toBe('write_html_chunk');
    expect(createdRequests).toHaveLength(2);
    result = await submit(service, result, 'run-1', { content: '<section><p>99.9% uptime</p><p>10x faster</p><p>占位文本</p></section></main>', done: true });
    result = await submit(service, result, 'run-1', {});

    expect(createdRequests).toHaveLength(2);
    expect(waitedTaskIds).toEqual(['media-task-1', 'media-task-2']);
    expect(result).toMatchObject({ waitingForMedia: true, workflow: { stage: 'waiting_media', htmlMediaTasks: [
      { slotId: 'hero', taskId: 'media-task-1' },
      { slotId: 'detail', taskId: 'media-task-2' },
    ] } });

    for (const [taskId, task] of mediaTasks) {
      mediaTasks.set(taskId, {
        ...task,
        status: 'done',
        file: { path: `artis-resource:${createHash('sha256').update(taskId).digest('hex')}.png`, mimeType: 'image/png', size: image.length },
      });
    }
    const completed = completion === 'resume'
      ? await service.resume('project-1', result.workflow.workflowId, 'run-2', 'conversation-1')
      : await service.terminateForRun('project-1', 'conversation-1', 'run-1', 'completed');

    expect(completed?.artifact).toBeDefined();
    if (!completed?.artifact) {
      throw new Error('HTML images must be published before the run finishes.');
    }
    const artifact = await artifacts.readRevision('project-1', completed.artifact.id, 1);
    const html = artifact?.files.get('index.html')?.toString('utf8');

    expect(completed.workflow.status).toBe('completed');
    expect(html).toContain(`src="artis-resource:${createHash('sha256').update('media-task-1').digest('hex')}.png"`);
    expect(html).toContain(`src="artis-resource:${createHash('sha256').update('media-task-2').digest('hex')}.png"`);
    expect(html).not.toContain('ui-media:');
    expect(completed.artifact?.quality?.findings.map(finding => finding.ruleId)).toEqual(['metric-source', 'filler-copy']);
    expect(artifact?.manifest.quality).toEqual(completed.artifact?.quality);
    const restored = new UIArtifactFileStore(await uiStorage(dataDirectory));

    expect((await restored.readRevision('project-1', completed.artifact.id, 1))?.manifest.quality).toEqual(completed.artifact?.quality);
    expect(artifact?.files.has('assets/images/hero.png')).toBe(false);
    await expect(service.readProjectArtifactDocument('project-1', completed.artifact.id, 1))
      .resolves.toMatchObject({ files: { 'index.html': expect.stringContaining(`artis-resource:${createHash('sha256').update('media-task-1').digest('hex')}.png`) } });
    expect(waitedTaskIds.slice(-2)).toEqual(['media-task-1', 'media-task-2']);
  });

  it('embeds referenced project assets without an image-policy answer and rejects them for image output', async () => {
    const image = Buffer.alloc(33);

    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image, 0);
    image.writeUInt32BE(13, 8);
    image.write('IHDR', 12, 'ascii');
    image.writeUInt32BE(1, 16);
    image.writeUInt32BE(1, 20);
    image[24] = 8;
    image[25] = 6;
    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService: {
        models: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [], models: [] }),
        create: () => undefined,
        get: () => undefined,
        wait: async () => undefined,
        readProjectImage: async (_projectId, assetPath) => assetPath === 'artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png' ? { bytes: image, mimeType: 'image/png' } : undefined,
        cancelTasksAndWait: async () => [],
      },
    });
    await expect(service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-img',
      request: { output: 'image', device: 'desktop', referenceAssetPaths: ['artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png'] },
      message: 'Create a visual.', activationSource: 'explicit-task',
    })).rejects.toBeInstanceOf(UIFileFormatError);
    await expect(service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-missing',
      request: { output: 'html', device: 'mobile', referenceAssetPaths: ['artis-resource:159dddb2f7863d1505dd966cdd883314be93b746251ebc3480357fa98e61d11c.png'] },
      message: 'Create a page.', activationSource: 'explicit-task',
    })).rejects.toBeInstanceOf(UIFileConflictError);

    let result = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-1',
      request: { output: 'html', device: 'mobile' },
      message: 'Create a product page from the existing product image.', activationSource: 'explicit-task',
      creativeExecution: {
        sessionId: 'session-image-assets',
        briefVersion: 1,
        uiReferenceAssets: [{ path: 'artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png', assetName: 'Product main image' }],
      },
    });

    expect(result.workflow.request.referenceAssetPaths).toEqual(['artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png']);
    expect(result.action?.context).toMatchObject({ projectAssets: [{
      id: 'asset-1', path: 'artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png', assetName: 'Product main image', width: 1, height: 1,
    }] });
    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page', summary: 'A product page.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Hero image.' }], imageNeeds: [],
    });
    expect(result.action?.context).toMatchObject({ imageChoiceRequired: false });
    await expect(submit(service, result, 'run-1', { content: '<main><img src="ui-asset:asset-2" alt="x"></main>', done: true }))
      .rejects.toBeInstanceOf(UIFileFormatError);
    await expect(submit(service, result, 'run-1', { content: '<main><img src="ui-asset:unknown" alt="x"></main>', done: true }))
      .rejects.toBeInstanceOf(UIFileFormatError);
    result = await submit(service, result, 'run-1', { content: '<main><img src="ui-asset:asset-1" alt="Product"></main>', done: true });
    const completed = await submit(service, result, 'run-1', {});
    const html = (await artifacts.readRevision('project-1', completed.artifact!.id, 1))?.files.get('index.html')?.toString('utf8');

    expect(html).toContain('src="artis-resource:d198d1de728b4c5df12b1e0504891a361ab50af413ab55a5c215cc93dcfb43d5.png"');
    expect(html).not.toContain('ui-asset:');
  });

  it('fails fast and cancels remaining HTML media tasks when any image fails during complete_html or waiting_media', async () => {
    const mediaTasks = new Map<string, MediaTaskRecord>();
    const cancelledIds: string[] = [];
    const mediaWaiters = new Map<string, (() => void)[]>();
    const notifyWaiters = (taskId: string): void => {
      const list = mediaWaiters.get(taskId);

      mediaWaiters.delete(taskId);
      list?.forEach(resolve => resolve());
    };
    let nextId = 0;

    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService: {
        models: () => ({
          protocolVersion: PROTOCOL_VERSION,
          providers: [],
          models: [{ id: 'configured-image', label: 'Configured image', hint: 'Configured', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
        }),
        create: (projectId, request) => {
          nextId += 1;
          const id = `media-failfast-${nextId}`;
          const now = new Date().toISOString();
          const task: MediaTaskRecord = {
            id, projectId, clientRequestId: request.clientRequestId, status: 'running', surface: 'image',
            providerId: 'custom-image', model: request.model, request: { prompt: request.prompt },
            progress: [], startedAt: now, createdAt: now, updatedAt: now,
          };

          mediaTasks.set(id, task);

          return { protocolVersion: PROTOCOL_VERSION, task, created: true };
        },
        get: id => mediaTasks.get(id),
        wait: async (id, timeoutMs = 0) => {
          const current = mediaTasks.get(id);

          if (!current || current.status !== 'running' || timeoutMs <= 0) {
            return current;
          }
          await new Promise<void>(resolve => {
            const list = mediaWaiters.get(id) ?? [];

            list.push(resolve);
            mediaWaiters.set(id, list);
          });

          return mediaTasks.get(id);
        },
        readProjectImage: async () => undefined,
        cancelTasksAndWait: async ids => {
          cancelledIds.push(...ids);
          for (const id of ids) {
            const task = mediaTasks.get(id);

            if (task && task.status === 'running') {
              mediaTasks.set(id, { ...task, status: 'cancelled' });
              notifyWaiters(id);
            }
          }

          return [];
        },
      },
    });

    // Case 1: one task already failed before complete_html -> fail immediately without entering waiting_media.
    let result = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-failfast-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a page with two images.', activationSource: 'explicit-task',
      creativeExecution: { sessionId: 'session-ff-1', briefVersion: 1, uiImagePolicy: 'generate' },
    });

    result = await submit(service, result, 'run-failfast-1', { decision: 'ready', summary: 'Two images.' });
    result = await submit(service, result, 'run-failfast-1', {
      title: 'Product page', summary: 'Page',
      sections: [{ id: 'hero', title: 'Hero', description: 'Hero' }],
      imageNeeds: [
        { id: 'hero', alt: 'Hero', description: 'Hero' },
        { id: 'detail', alt: 'Detail', description: 'Detail' },
      ],
    });
    result = await submit(service, result, 'run-failfast-1', {
      content: '<main><img src="ui-media:hero" alt="Hero"><img src="ui-media:detail" alt="Detail"></main>',
      done: true,
      media: [
        { id: 'hero', alt: 'Hero', prompt: 'Hero prompt' },
        { id: 'detail', alt: 'Detail', prompt: 'Detail prompt' },
      ],
    });
    mediaTasks.set('media-failfast-2', {
      ...mediaTasks.get('media-failfast-2')!,
      status: 'failed',
      error: { code: 'MEDIA_GENERATION_FAILED', message: 'HTTP 429: rate limit exceeded' },
    });
    const failedAtComplete = await submit(service, result, 'run-failfast-1', {});

    expect(failedAtComplete.workflow.status).toBe('failed');
    expect(failedAtComplete.workflow.mediaTaskId).toBe('media-failfast-2');
    expect(failedAtComplete.error).toEqual({ code: 'MEDIA_GENERATION_FAILED', message: 'HTTP 429: rate limit exceeded' });
    expect(cancelledIds).toContain('media-failfast-1');

    // Case 2: both tasks running at complete_html -> enters waiting_media, then one fails while the other stays running.
    cancelledIds.length = 0;
    let second = await service.start({
      projectId: 'project-1', conversationId: 'conversation-2', runId: 'run-failfast-2',
      request: { output: 'html', device: 'desktop' },
      message: 'Create another page with two images.', activationSource: 'explicit-task',
      creativeExecution: { sessionId: 'session-ff-2', briefVersion: 1, uiImagePolicy: 'generate' },
    });

    second = await submit(service, second, 'run-failfast-2', { decision: 'ready', summary: 'Two images.' });
    second = await submit(service, second, 'run-failfast-2', {
      title: 'Second page', summary: 'Page',
      sections: [{ id: 'hero', title: 'Hero', description: 'Hero' }],
      imageNeeds: [
        { id: 'hero', alt: 'Hero', description: 'Hero' },
        { id: 'detail', alt: 'Detail', description: 'Detail' },
      ],
    });
    second = await submit(service, second, 'run-failfast-2', {
      content: '<main><img src="ui-media:hero" alt="Hero"><img src="ui-media:detail" alt="Detail"></main>',
      done: true,
      media: [
        { id: 'hero', alt: 'Hero', prompt: 'Hero prompt' },
        { id: 'detail', alt: 'Detail', prompt: 'Detail prompt' },
      ],
    });
    second = await submit(service, second, 'run-failfast-2', {});
    expect(second.waitingForMedia).toBe(true);

    const terminationPromise = service.terminateForRun('project-1', 'conversation-2', 'run-failfast-2', 'completed');

    // Fail task 4 while task 3 never finishes on its own; terminateForRun must fail fast and cancel task 3.
    await new Promise(resolve => setTimeout(resolve, 10));
    mediaTasks.set('media-failfast-4', {
      ...mediaTasks.get('media-failfast-4')!,
      status: 'failed',
      error: { code: 'MEDIA_GENERATION_FAILED', message: 'HTTP 429: rate limit exceeded' },
    });
    notifyWaiters('media-failfast-4');

    const terminated = await terminationPromise;

    expect(terminated?.workflow.status).toBe('failed');
    expect(terminated?.workflow.mediaTaskId).toBe('media-failfast-4');
    expect(terminated?.error).toEqual({ code: 'MEDIA_GENERATION_FAILED', message: 'HTTP 429: rate limit exceeded' });
    expect(cancelledIds).toContain('media-failfast-3');
  });

  it('pauses a waiting_media HTML workflow if media is still unfinished when terminateForRun completes', async () => {
    const image = Buffer.alloc(33);

    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image, 0);
    image.writeUInt32BE(13, 8);
    image.write('IHDR', 12, 'ascii');
    image.writeUInt32BE(1, 16);
    image.writeUInt32BE(1, 20);
    image[24] = 8;
    image[25] = 6;
    const waitCalls: { taskId: string; timeoutMs: number | undefined; untilTerminal: boolean | undefined }[] = [];
    const mediaTasks = new Map<string, MediaTaskRecord>();
    const media = {
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [],
        models: [{ id: 'image-model', label: 'Image', hint: '', providerId: 'custom-image' as const, surface: 'image' as const, capabilities: ['t2i' as const] }],
      }),
      create: (_projectId: string, request: CreateMediaTaskRequest) => {
        const task: MediaTaskRecord = {
          id: 'media-timeout-1',
          projectId: 'project-1',
          clientRequestId: request.clientRequestId,
          status: 'running',
          surface: 'image',
          providerId: 'custom-image',
          model: 'image-model',
          request: { prompt: request.prompt, assetName: request.assetName },
          progress: [],
          startedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        mediaTasks.set(task.id, task);

        return { protocolVersion: PROTOCOL_VERSION, task, created: true };
      },
      get: (id: string) => mediaTasks.get(id),
      wait: async (id: string, timeoutMs?: number, options?: { untilTerminal?: boolean }) => {
        waitCalls.push({ taskId: id, timeoutMs, untilTerminal: options?.untilTerminal });

        return mediaTasks.get(id);
      },
      readProjectImage: async () => ({ bytes: image, mimeType: 'image/png' }),
      cancelTasksAndWait: async () => [],
    };

    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService: media,
    });
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-timeout',
      runId: 'run-timeout-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a showcase page with one generated hero image.',
      activationSource: 'explicit-task',
      creativeExecution: { sessionId: 'session-timeout', briefVersion: 1, uiImagePolicy: 'generate' },
    });

    result = await submit(service, result, 'run-timeout-1', { decision: 'ready', summary: 'Showcase page.' });
    result = await submit(service, result, 'run-timeout-1', {
      title: 'Showcase',
      summary: 'Showcase page.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Hero section.' }],
      imageNeeds: [{ id: 'hero', alt: 'Hero', description: 'Hero image.' }],
    });
    result = await submit(service, result, 'run-timeout-1', {
      content: '<main><img src="ui-media:hero" alt="Hero"></main>',
      done: true,
      media: [{ id: 'hero', alt: 'Hero', prompt: 'Hero prompt' }],
    });
    result = await submit(service, result, 'run-timeout-1', {});
    expect(result.waitingForMedia).toBe(true);

    const terminated = await service.terminateForRun('project-1', 'conversation-timeout', 'run-timeout-1', 'completed');

    expect(terminated?.workflow.status).toBe('paused');
    expect(terminated?.workflow.stage).toBe('waiting_media');
    expect(waitCalls.at(-1)).toEqual({ taskId: 'media-timeout-1', timeoutMs: 10 * 60_000, untilTerminal: true });
  });

  it('requires an image-policy answer before HTML generation and blocks media in placeholder mode', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page with a gallery.',
      activationSource: 'explicit-task',
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page with a gallery.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'Product details with a gallery.',
      sections: [{ id: 'gallery', title: 'Gallery', description: 'Product imagery.' }],
      imageNeeds: [{ id: 'hero', alt: 'Product', description: 'Hero product image.' }],
    });

    expect(result.action?.context).toMatchObject({ imageChoiceRequired: true });
    expect(result.action?.instruction).toContain('interaction_request');
    await expect(submit(service, result, 'run-1', { content: '<main>Draft</main>', done: false }))
      .rejects.toThrow('The user must choose generated images or placeholders');

    result = await service.resume('project-1', result.workflow.workflowId, 'run-2', 'conversation-1', {
      sessionId: 'session-image-policy',
      briefVersion: 2,
      uiImagePolicy: 'placeholder',
    });
    expect(result.action?.context).toMatchObject({ imageChoiceRequired: false, uiImagePolicy: 'placeholder' });
    await expect(submit(service, result, 'run-2', {
      content: '<main><img src="ui-media:hero" alt="Product"></main>',
      done: false,
      media: [{ id: 'hero', alt: 'Product', prompt: 'A product image.' }],
    })).rejects.toThrow('Image generation is not allowed by the confirmed UI image policy.');
  });

  it('finalizes a complete saved HTML draft without appending a duplicate chunk', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a login page.',
      activationSource: 'explicit-task',
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A login page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Login page',
      summary: 'A single login page.',
      sections: [{ id: 'login', title: 'Login', description: 'The login form.' }],
      imageNeeds: [],
    });
    await expect(submit(service, result, 'run-1', { content: '', done: true })).rejects.toBeInstanceOf(UIFileFormatError);
    result = await submit(service, result, 'run-1', { content: '<main><h1>Login</h1></main>', done: false });

    expect(result.workflow).toMatchObject({ status: 'running', stage: 'write_html_chunk', draftCursor: 0 });

    result = await submit(service, result, 'run-1', { content: '', done: true });

    expect(result.workflow).toMatchObject({ status: 'running', stage: 'complete_html', draftCursor: 0 });
    expect(result.action?.type).toBe('complete_html');

    const completed = await submit(service, result, 'run-1', {});
    const document = await service.readProjectArtifactDocument('project-1', completed.artifact!.id, 1);

    expect(document?.files['index.html'].match(/<main\b/g)).toHaveLength(1);
    expect(document?.files['index.html']).toContain('<h1>Login</h1>');
    expect((await workflows.readDraftChunks('project-1', completed.workflow.workflowId))).toHaveLength(1);
  });

  it('rejects document shell tags during write_html_chunk without poisoning the draft or advancing to complete_html', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page.',
      activationSource: 'explicit-task',
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'A single product page.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Main product section.' }],
      imageNeeds: [],
    });
    result = await submit(service, result, 'run-1', { content: '<main><h1>Product</h1>', done: false });
    const pendingBeforeFailure = result.action!;

    await expect(submit(service, result, 'run-1', {
      content: '<footer>Done</footer>\n</body>\n</html>',
      done: true,
    })).rejects.toThrow(/document shell/i);

    const afterRejected = await workflows.getWorkflow('project-1', result.workflow.workflowId);

    expect(afterRejected).toMatchObject({
      status: 'running',
      stage: 'write_html_chunk',
      draftCursor: 0,
      stateVersion: pendingBeforeFailure.stateVersion,
      pendingAction: {
        actionId: pendingBeforeFailure.actionId,
        type: 'write_html_chunk',
        stateVersion: pendingBeforeFailure.stateVersion,
      },
    });
    expect(await workflows.readDraftChunks('project-1', result.workflow.workflowId)).toHaveLength(1);

    result = await submit(service, result, 'run-1', {
      content: '</main><footer>Done</footer>',
      done: true,
    });
    expect(result.workflow).toMatchObject({ status: 'running', stage: 'complete_html', draftCursor: 1 });

    const completed = await submit(service, result, 'run-1', {});
    const document = await service.readProjectArtifactDocument('project-1', completed.artifact!.id, 1);

    expect(document?.files['index.html']).toContain('<footer>Done</footer>');
  });

  it('rejects document shell tags split across consecutive HTML chunks before persisting', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page.',
      activationSource: 'explicit-task',
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'A single product page.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Main product section.' }],
      imageNeeds: [],
    });
    result = await submit(service, result, 'run-1', { content: '<main><h1>Product</h1></main></bo', done: false });

    await expect(submit(service, result, 'run-1', {
      content: 'dy>',
      done: true,
    })).rejects.toThrow(/document shell/i);

    expect(await workflows.getWorkflow('project-1', result.workflow.workflowId)).toMatchObject({
      status: 'running',
      stage: 'write_html_chunk',
      draftCursor: 0,
    });
    expect(await workflows.readDraftChunks('project-1', result.workflow.workflowId)).toHaveLength(1);
  });

  it('blocks broken CSS or unclosed style tags before publish and allows resubmitting the same actionId', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a product page.',
      activationSource: 'explicit-task',
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A product page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Product page',
      summary: 'A single product page.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Main product section.' }],
      imageNeeds: [],
    });
    const pendingBeforeFailure = result.action!;

    await expect(submit(service, result, 'run-1', {
      content: '<style>.hero { color: </style><main><h1>Product</h1></main>',
      done: true,
    })).rejects.toThrow(/HTML validation failed before publish[\s\S]*css-syntax/i);

    expect(await workflows.getWorkflow('project-1', result.workflow.workflowId)).toMatchObject({
      status: 'running',
      stage: 'write_html_chunk',
      draftCursor: -1,
      stateVersion: pendingBeforeFailure.stateVersion,
      pendingAction: { actionId: pendingBeforeFailure.actionId, type: 'write_html_chunk' },
    });
    expect(await workflows.readDraftChunks('project-1', result.workflow.workflowId)).toHaveLength(0);

    result = await submit(service, result, 'run-1', {
      content: '<style>.hero { color: var(--ui-color-foreground); }</style><main class="hero"><h1>Product</h1></main>',
      done: true,
    });
    expect(result.workflow).toMatchObject({ status: 'running', stage: 'complete_html', draftCursor: 0 });

    const completed = await submit(service, result, 'run-1', {});
    const document = await service.readProjectArtifactDocument('project-1', completed.artifact!.id, 1);

    expect(document?.files['index.html']).toContain('<h1>Product</h1>');
  });

  it('rejects finalizing HTML chunks when generated planned images are still missing', async () => {
    let result = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a visual landing page.',
      activationSource: 'explicit-task',
      creativeExecution: {
        sessionId: 'session-1',
        briefVersion: 1,
        scenarioId: 'ui-design',
        uiImagePolicy: 'generate',
      },
    });

    result = await submit(service, result, 'run-1', { decision: 'ready', summary: 'A visual landing page.' });
    result = await submit(service, result, 'run-1', {
      title: 'Landing page',
      summary: 'A landing page with a hero image.',
      sections: [{ id: 'hero', title: 'Hero', description: 'Hero section.' }],
      imageNeeds: [{ id: 'hero-image', alt: 'Hero scene', description: 'Editorial hero image.' }],
    });

    await expect(submit(service, result, 'run-1', {
      content: '<main><h1>Landing</h1></main>',
      done: true,
    })).rejects.toThrow(/Every planned image needs a generated asset/i);

    expect(await workflows.getWorkflow('project-1', result.workflow.workflowId)).toMatchObject({
      status: 'running',
      stage: 'write_html_chunk',
      draftCursor: -1,
    });
    expect(await workflows.readDraftChunks('project-1', result.workflow.workflowId)).toHaveLength(0);
  });

  it('creates only one workflow when the same run starts concurrently', async () => {
    const startInput = {
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a dashboard.',
      activationSource: 'explicit-task',
    } as const;
    const results = await Promise.all([
      service.start(startInput),
      service.start(startInput),
    ]);

    expect(results[0].workflow.workflowId).toBe(results[1].workflow.workflowId);
    expect(workflows.listWorkflows('project-1')).toHaveLength(1);
  });

  it('rejects the removed needs-input response and keeps the current action pending', async () => {
    const started = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'mobile' },
      message: 'Make a page.',
      activationSource: 'agent-intent',
    });

    await expect(submit(service, started, 'run-1', {
      decision: 'needs_input',
      summary: 'The audience is not clear.',
      questions: ['Who is the page for?'],
    })).rejects.toBeInstanceOf(UIFileFormatError);
    await expect(workflows.getWorkflow('project-1', started.workflow.workflowId)).resolves.toMatchObject({
      status: 'running',
      stage: 'resolve_request',
      pendingAction: { type: 'resolve_request' },
    });

  });

  it('pauses an unfinished workflow when its run completes and resumes it in the same conversation', async () => {
    const started = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a dashboard.',
      activationSource: 'explicit-task',
    });
    const ready = await submit(service, started, 'run-1', { decision: 'ready', summary: 'A dashboard for the team.' });
    const terminated = await service.terminateForRun('project-1', 'conversation-1', 'run-1', 'completed');

    expect(terminated?.workflow).toMatchObject({
      status: 'paused',
      stage: 'plan_page',
      pendingAction: ready.workflow.pendingAction,
    });
    expect(service.listRecoverableWorkflows('project-1', 'conversation-1')).toEqual([
      expect.objectContaining({ workflowId: started.workflow.workflowId, output: 'html', device: 'desktop', draftCursor: -1 }),
    ]);
    expect(service.listRecoverableWorkflows('project-1', 'conversation-2')).toEqual([]);
    await expect(service.resume('project-1', started.workflow.workflowId, 'run-2', 'conversation-2')).rejects.toBeInstanceOf(UIFileConflictError);

    const resumed = await service.resume('project-1', started.workflow.workflowId, 'run-2', 'conversation-1');

    expect(resumed.workflow).toMatchObject({
      status: 'running',
      stage: 'plan_page',
      activeRunId: 'run-2',
      pendingAction: { type: 'plan_page' },
    });
  });

  it('omits empty paused records from recovery without deleting history', async () => {
    const started = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-empty',
      request: { output: 'html', device: 'desktop' }, message: '你好', activationSource: 'explicit-task',
    });

    await service.terminateForRun('project-1', 'conversation-1', 'run-empty', 'completed');
    expect(service.listRecoverableWorkflows('project-1', 'conversation-1')).toEqual([]);
    expect(service.listDiscardedWorkflowIds('project-1', 'conversation-1')).toContain(started.workflow.workflowId);
    expect(await workflows.getWorkflow('project-1', started.workflow.workflowId)).toMatchObject({ status: 'paused', draftCursor: -1 });
  });

  it('allows a user to explicitly abandon a paused workflow', async () => {
    const started = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'html', device: 'desktop' },
      message: 'Create a dashboard.',
      activationSource: 'explicit-task',
    });

    await service.terminateForRun('project-1', 'conversation-1', 'run-1', 'completed');
    const abandoned = await service.abandon('project-1', started.workflow.workflowId, 'conversation-1');

    expect(abandoned.workflow).toMatchObject({ status: 'canceled', stage: 'canceled', pendingAction: null });
    expect(service.listRecoverableWorkflows('project-1', 'conversation-1')).toEqual([]);
    await expect(service.resume('project-1', started.workflow.workflowId, 'run-2', 'conversation-1')).resolves.toMatchObject({
      workflow: { status: 'canceled' },
    });
  });

  it.each([
    ['canceled', 'canceled'],
    ['failed', 'failed'],
  ] as const)('terminates a workflow and cancels all media tasks when its run is %s', async (reason, expectedStatus) => {
    const canceledTaskIds: string[] = [];
    const mediaService = {
      models: () => ({ protocolVersion: PROTOCOL_VERSION, providers: [], models: [] }),
      create: () => undefined,
      get: () => undefined,
      wait: async () => undefined,
      readProjectImage: async () => undefined,
      cancelTasksAndWait: async (taskIds: string[]) => {
        canceledTaskIds.push(...taskIds);

        return [];
      },
    };

    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService,
    });
    const started = await service.start({
      projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-1',
      request: { output: 'html', device: 'desktop' }, message: 'Create a product page.', activationSource: 'explicit-task',
    });
    const waiting = await workflows.updateWorkflow('project-1', started.workflow.workflowId, started.workflow.stateVersion, {
      status: 'running', stage: 'waiting_media', pendingAction: null, mediaTaskId: 'media-ui-1',
      htmlMediaTasks: [
        { slotId: 'hero', alt: 'Product hero', taskId: 'media-ui-1' },
        { slotId: 'detail', alt: 'Product detail', taskId: 'media-ui-2' },
      ],
    });

    const terminated = await service.terminateForRun('project-1', 'conversation-1', 'run-1', reason);

    expect(terminated?.workflow).toMatchObject({ status: expectedStatus, stage: expectedStatus, pendingAction: null });
    expect(canceledTaskIds.sort()).toEqual(['media-ui-1', 'media-ui-2']);
    expect(waiting.htmlMediaTasks).toHaveLength(2);
  });

  it('generates and publishes a validated design-system definition', async () => {
    const started = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'design-system', device: 'desktop' },
      message: 'Create a warm, professional system for a commerce dashboard.',
      activationSource: 'explicit-task',
    });
    const definition = {
      name: 'Warm Commerce',
      description: 'A calm and clear commerce workspace.',
      colors: { strategy: 'tonalSpot', primary: '#6750A4', background: '#FAF7FF', surface: '#FFFFFF' },
      typography: { tone: 'professional', expression: 'balanced', reading: 'interface' },
      cornerRadius: 'rounded',
      density: 'comfortable',
      productSurface: 'dashboard',
      visualDirection: {
        tone: 'professional',
        material: 'soft matte surfaces',
        imagery: 'product photography with natural light',
        keywords: ['calm', 'clear'],
        avoid: ['visual clutter'],
      },
      coreModules: ['catalog', 'orders', 'analytics'],
    };
    const ready = await submit(service, started, 'run-1', { decision: 'ready', summary: 'A commerce dashboard system.' });
    const completed = await submit(service, ready, 'run-1', { definition });

    expect(completed.workflow.status).toBe('completed');
    expect(completed.artifact?.kind).toBe('design-system');
    expect((await designSystems.listProjectDesignSystemRevisions('project-1', `ds-${started.workflow.workflowId}`))).toHaveLength(1);
    expect((await artifacts.readRevision('project-1', completed.artifact!.id, 1))?.files.get('DESIGN.md')?.toString()).toContain('Warm Commerce');
  });

  it.each(['resume', 'run-completed'] as const)('creates one media task and publishes a validated image artifact on %s', async completion => {
    const image = Buffer.alloc(33);

    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image, 0);
    image.writeUInt32BE(13, 8);
    image.write('IHDR', 12, 'ascii');
    image.writeUInt32BE(1, 16);
    image.writeUInt32BE(1, 20);
    image[24] = 8;
    image[25] = 6;
    const task: MediaTaskRecord = {
      id: 'media-task-1',
      projectId: 'project-1',
      clientRequestId: 'ui-request',
      status: 'done',
      surface: 'image',
      providerId: 'custom-image',
      model: 'image-model',
      request: { prompt: 'A calm dashboard hero visual.' },
      progress: [],
      file: { path: 'artis-resource:40208471f2aabdcfda9e2a26d7a2b7deef463ef4a0cfd1446ed3f03341d6032e.png', mimeType: 'image/png', size: image.length },
      startedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    let createdRequest: CreateMediaTaskRequest | undefined;
    const media: NonNullable<UIWorkflowServiceOptions['mediaService']> = {
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [],
        models: [{ id: 'image-model', label: 'Image', hint: '', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
      create: (_projectId: string, request: CreateMediaTaskRequest) => {
        createdRequest = request;

        return {
          protocolVersion: PROTOCOL_VERSION,
          task: { ...task, status: 'queued', clientRequestId: request.clientRequestId, request: { prompt: request.prompt, assetName: request.assetName } },
          created: true,
        };
      },
      get: () => task,
      wait: async () => task,
      readProjectImage: async () => ({ bytes: image, mimeType: 'image/png' }),
      cancelTasksAndWait: async () => [],
    };

    service = new UIWorkflowService(workflows, artifacts, designSystems, {
      builtInDesignSystems: await loadBuiltInDesignSystems(),
      mediaService: media,
    });
    const started = await service.start({
      projectId: 'project-1',
      conversationId: 'conversation-1',
      runId: 'run-1',
      request: { output: 'image', device: 'desktop' },
      message: 'Create a subtle dashboard hero visual.',
      activationSource: 'explicit-task',
    });
    const ready = await submit(service, started, 'run-1', { decision: 'ready', summary: 'Dashboard hero visual.' });
    const waiting = await submit(service, ready, 'run-1', { prompt: 'A calm dashboard hero visual.' });

    expect(waiting.waitingForMedia).toBe(true);
    expect(createdRequest?.assetName).toBe('Generated visual');
    expect(waiting.workflow.mediaTaskId).toBe('media-task-1');
    expect(workflows.listWorkflows('project-1')).toEqual([
      expect.objectContaining({ status: 'running', stage: 'waiting_media', mediaTaskId: 'media-task-1' }),
    ]);
    const completed = completion === 'resume'
      ? await service.resume('project-1', waiting.workflow.workflowId, 'run-2', 'conversation-1')
      : await service.terminateForRun('project-1', 'conversation-1', 'run-1', 'completed');

    expect(completed?.artifact).toBeDefined();
    if (!completed?.artifact) {
      throw new Error('The image must be published before the run finishes.');
    }

    expect(completed.workflow.status).toBe('completed');
    expect(completed.artifact?.kind).toBe('image');
    expect(completed.artifact?.title).toBe(createdRequest?.assetName);
    expect((await artifacts.readRevision('project-1', completed.artifact.id, 1))?.files.get('image.png')).toEqual(image);
    await expect(service.readProjectArtifactImage('project-1', completed.artifact.id, 1, completed.artifact.contentHash)).resolves.toEqual(image);
    await expect(service.readProjectArtifactImage('project-1', completed.artifact.id, 1, '0'.repeat(64))).rejects.toBeInstanceOf(UIFileFormatError);
    await expect(service.readProjectArtifactImage('project-1', completed.artifact.id, 2, completed.artifact.contentHash)).resolves.toBeUndefined();
    await expect(service.readProjectArtifactDocument('project-1', completed.artifact.id, 1)).rejects.toBeInstanceOf(UIFileFormatError);
  });
});

async function submit (
  service: UIWorkflowService,
  result: { workflow: { projectId: string; workflowId: string; activeRunId?: string; stateVersion: number; pendingAction: unknown }; action?: UIAgentAction },
  runId: string,
  response: unknown,
) {
  const action = result.action;

  if (!action) {
    throw new Error('Expected an agent action.');
  }

  return service.submitAction(
    result.workflow.projectId,
    result.workflow.workflowId,
    runId,
    action.actionId,
    action.stateVersion,
    response,
  );
}
