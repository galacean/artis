import { appendFile, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { ProjectStore } from '@galacean/artis-app-server/storage/project-store';
import { MediaTaskStore, MediaRequestConflictError } from '@galacean/artis-app-server/storage/media-task-store';
import { MediaConfigStore } from '@galacean/artis-app-server/media/media-config-store';
import { ToolTokenStore } from '@galacean/artis-app-server/security/tool-token-store';
import { MediaService } from '@galacean/artis-app-server/media/media-service';
import { MediaTimeoutError } from '@galacean/artis-app-server/media/errors';
import { MediaRepollPendingError } from '@galacean/artis-app-server/media/errors';
import type { MediaProvider, MediaProviderResult } from '@galacean/artis-app-server/media/providers/types';
import { createTestMediaOutput } from '../media-output-fixture.js';

describe('media persistence and authority', () => {
  const directories: string[] = [];
  const databases: AgentDatabase[] = [];

  afterEach(async () => {
    databases.splice(0).forEach(database => database.close()); await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
  });

  async function directory (): Promise<string> {
    const value = await mkdtemp(path.join(tmpdir(), 'artis-media-'));

 directories.push(value);

 return value;
  }

  it('masks file credentials, honors environment precedence, preserves and explicitly clears keys', async () => {
    const root = await directory();
    const store = new MediaConfigStore(root, { ARTIS_VOLCENGINE_API_KEY: 'env-secret-9999' });

    await store.initialize();
    await store.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' }, apiKey: { action: 'replace', value: 'file-secret-1234' } }]);
    expect(store.summaries()).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerId: 'custom-image', apiKeyConfigured: true, apiKeyTail: '1234', credentialSource: 'file' }),
      expect.objectContaining({ providerId: 'volcengine', apiKeyConfigured: true, apiKeyTail: '9999', credentialSource: 'environment' }),
    ]));
    expect(JSON.stringify(store.summaries())).not.toContain('file-secret');
    expect(JSON.stringify(store.summaries())).not.toContain('env-secret');
    await store.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' }, apiKey: { action: 'preserve' } }]);
    expect(store.resolve('custom-image').apiKey).toBe('file-secret-1234');
    await store.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: {}, apiKey: { action: 'clear' } }]);
    expect(store.resolve('custom-image').apiKeyConfigured).toBe(false);
    expect((await stat(path.join(root, 'media-config.json'))).mode & 0o777).toBe(0o600);
    expect(await readFile(path.join(root, 'media-config.json'), 'utf8')).not.toContain('file-secret-1234');
  });

  it('does not resubmit an in-flight provider request after daemon restart', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const request = { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'request-1', surface: 'image' as const, providerId: 'custom-image' as const, model: 'image-model', prompt: 'Create a poster', assetName: 'Coffee launch visual', options: { apiKey: 'must-not-persist', size: '1024x1024' } };
    const initialConfig = new MediaConfigStore(root);

    await initialConfig.initialize();
    await initialConfig.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }]);
    let providerCalls = 0;
    let notifyProviderCall!: () => void;
    const providerCall = new Promise<void>(resolve => { notifyProviderCall = resolve; });
    const inFlightResponse = new Promise<MediaProviderResult>(() => {});
    const provider: MediaProvider = {
      id: 'custom-image',
      generate: async () => {
        providerCalls += 1;
        notifyProviderCall();

        return inFlightResponse;
      },
    };
    const initialService = new MediaService(tasks, initialConfig, createTestMediaOutput(root), [provider]);

    await initialService.initialize();
    const created = initialService.create(project.id, request)!;
    const duplicateBeforeRestart = initialService.create(project.id, request)!;

    expect(created.created).toBe(true);
    expect(created.task.request.assetName).toBe('Coffee launch visual');
    expect(duplicateBeforeRestart).toMatchObject({ created: false, task: { id: created.task.id } });
    expect(JSON.stringify(tasks.get(created.task.id))).not.toContain('must-not-persist');
    expect(() => initialService.create(project.id, { ...request, prompt: 'Different request' })).toThrow(MediaRequestConflictError);
    await providerCall;
    expect(tasks.get(created.task.id)?.status).toBe('running');
    database.close();

    const reopened = new AgentDatabase(root);

    databases.push(reopened);
    await reopened.initialize();
    const restartedTasks = new MediaTaskStore(reopened, root);
    const config = new MediaConfigStore(root);

    await config.initialize();
    await config.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }]);
    const restartedService = new MediaService(restartedTasks, config, createTestMediaOutput(root), [provider]);

    await restartedService.initialize();

    expect(restartedTasks.get(created.task.id)).toMatchObject({ status: 'interrupted', error: { code: 'DAEMON_RESTARTED' }, request: { assetName: 'Coffee launch visual' } });
    expect(restartedService.create(project.id, request)).toMatchObject({ created: false, task: { id: created.task.id, status: 'interrupted' } });
    expect(providerCalls).toBe(1);
  });

  it('persists normalized usage on a media task across daemon restart', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const task = tasks.create(project.id, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'usage-restart', surface: 'image', providerId: 'custom-gateway', model: 'image-model', prompt: 'A poster',
    })!.task;
    const usage = {
      unit: 'tokens', inputTokens: 25, outputTokens: 196, totalTokens: 221,
      inputDetails: { textTokens: 10, imageTokens: 15 }, outputDetails: { textTokens: 196 }, source: 'provider-reported',
    } as const;

    tasks.setStatus(task.id, 'done', { file: { path: 'artis-resource:11a42cedbd3d501f205ce18960c3c2dc19ea049fe712fd873f84bd22bbefaf42.png', mimeType: 'image/png', size: 12 }, usage });
    database.close();

    const reopened = new AgentDatabase(root);

    databases.push(reopened);
    await reopened.initialize();
    expect(new MediaTaskStore(reopened, root).get(task.id)?.usage).toEqual(usage);
  });

  it('does not echo secret values from damaged progress entries to logs', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const request = { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'log-redaction-1', surface: 'image' as const, providerId: 'custom-image' as const, model: 'image-model', prompt: 'Create a poster' };
    const task = tasks.create(project.id, request)!.task;

    tasks.setStatus(task.id, 'running', { error: { code: 'TEST', message: 'in flight' } });
    await mkdir(path.join(root, 'media', task.id), { recursive: true });
    await appendFile(path.join(root, 'media', task.id, 'progress.jsonl'), '{"authorization":"Bearer super-secret-progress-token",\n');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      tasks.get(task.id);

      const logged = warning.mock.calls.flat().map(value => value instanceof Error
        ? `${value.name} ${value.message} ${value.stack ?? ''}`
        : String(value)).join(' ');

      expect(warning).toHaveBeenCalledOnce();
      expect(logged).not.toContain('super-secret-progress-token');
      expect(logged).not.toContain('Bearer ');
    } finally {
      warning.mockRestore();
    }
  });

  it('persists masked edit inputs, validates PNG dimensions, and sends the mask separately to the provider', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==', 'base64');
    const output = createTestMediaOutput(root);
    const source = await output.saveUpload(project.id, 'source.png', png);
    const mask = await output.saveUpload(project.id, 'mask.png', png);
    const inputs: { source: Buffer; mask?: Buffer }[] = [];
    const gatewayInputs: { source: Buffer; mask?: Buffer }[] = [];
    const provider: MediaProvider = {
      id: 'custom-image',
      generate: async input => {
        inputs.push({ source: input.inputImages[0].bytes, mask: input.maskImage?.bytes });

        return { bytes: png };
      },
    };
    const config = new MediaConfigStore(root);
    const gateway: MediaProvider = {
      id: 'custom-gateway',
      generate: async input => {
        gatewayInputs.push({ source: input.inputImages[0].bytes, mask: input.maskImage?.bytes });

        return { bytes: png, usage: { unit: 'tokens', inputTokens: 25, outputTokens: 196, totalTokens: 221, source: 'provider-reported' } };
      },
    };
    const service = new MediaService(new MediaTaskStore(database, root), config, output, [provider, gateway]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [
      { providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'gpt-image-1' } },
      { providerId: 'custom-gateway', baseUrl: 'https://gateway.example/v1', models: { image: 'gpt-image-1' } },
    ] });
    expect(service.models().models.find(model => model.providerId === 'custom-image')?.capabilities).toContain('inpaint');
    expect(service.models().models.find(model => model.providerId === 'custom-gateway')?.capabilities).toContain('inpaint');
    const request = { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'mask-1', surface: 'image' as const, providerId: 'custom-image' as const, model: 'gpt-image-1', prompt: 'Replace the selected region', inputAssetPaths: [source.path], maskAssetPath: mask.path };
    const terminalTask = async (taskId: string) => {
      let task = service.get(taskId);

      for (let attempt = 0; attempt < 20 && task && !['done', 'failed'].includes(task.status); attempt += 1) {
        task = await service.wait(taskId, 200);
      }

      return task;
    };
    const created = service.create(project.id, request)!;

    expect(created.task.request).toMatchObject({ inputAssetPaths: [source.path], maskAssetPath: mask.path });
    expect(await terminalTask(created.task.id)).toMatchObject({ status: 'done', file: { mimeType: 'image/png' } });
    expect(inputs).toEqual([{ source: png, mask: png }]);
    expect(() => service.create(project.id, { ...request, clientRequestId: 'mask-no-source', inputAssetPaths: [] })).toThrow('one PNG source');
    const gatewayRequest = { ...request, clientRequestId: 'mask-gateway', providerId: 'custom-gateway' as const };
    const gatewayTask = service.create(project.id, gatewayRequest)!.task;

    expect(await terminalTask(gatewayTask.id)).toMatchObject({ status: 'done', file: { mimeType: 'image/png' }, usage: { inputTokens: 25, outputTokens: 196, totalTokens: 221 } });
    expect(gatewayInputs).toEqual([{ source: png, mask: png }]);

    const differentSizeMask = Buffer.from(png);

    differentSizeMask.writeUInt32BE(2, 16);
    const mismatched = await output.saveUpload(project.id, 'mismatch.png', differentSizeMask);
    const mismatchTask = service.create(project.id, { ...request, clientRequestId: 'mask-mismatch', maskAssetPath: mismatched.path })!.task;

    expect(await terminalTask(mismatchTask.id)).toMatchObject({ status: 'failed', error: { message: 'Mask and source image must have the same dimensions.' } });
    const opaqueMask = Buffer.from(png);

    opaqueMask[25] = 2;
    const opaque = await output.saveUpload(project.id, 'opaque.png', opaqueMask);
    const opaqueTask = service.create(project.id, { ...request, clientRequestId: 'mask-opaque', maskAssetPath: opaque.path })!.task;

    expect(await terminalTask(opaqueTask.id)).toMatchObject({ status: 'failed', error: { message: expect.stringContaining('alpha channel') } });
    expect(inputs).toHaveLength(1);
    expect(gatewayInputs).toHaveLength(1);
  });

  it('garbage-collects terminal task rows past their terminalTtl', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const created = tasks.create(project.id, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'old-1', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'dust',
    })!.task;

    tasks.setStatus(created.id, 'done', { file: { path: 'artis-resource:685ae7d4439fe0a69ddad89cf4305b583a1067f05b665e2290268afb2dd44894.png', mimeType: 'image/png', size: 1 } });
    expect(tasks.get(created.id)).toMatchObject({ status: 'done' });
    // The TTL is 60s; pretend to GC 70s in the future so the row's ended_at falls before the cutoff.
    expect(tasks.reconcileTerminal(60_000, Date.now() + 70_000)).toBe(1);
    expect(tasks.get(created.id)).toBeUndefined();
  });

  it('keeps the upstream task id when the last progress line was interrupted', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const task = tasks.create(project.id, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'interrupted-progress', surface: 'video', providerId: 'custom-gateway', model: 'video-model', prompt: 'test',
    })!.task;

    tasks.appendProgress(task.id, 'Submitted', 5, 'upstream-1');
    await appendFile(path.join(root, 'media', task.id, 'progress.jsonl'), '{"occurredAt":');

    expect(tasks.get(task.id)?.progress).toMatchObject([{ stage: 'queued', externalTaskId: 'upstream-1' }]);
  });

  it('removes cancelled task progress when collecting expired tasks', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const task = tasks.create(project.id, {
      protocolVersion: PROTOCOL_VERSION, clientRequestId: 'cancelled-progress', surface: 'video', providerId: 'custom-gateway', model: 'video-model', prompt: 'test',
    })!.task;

    tasks.appendProgress(task.id, 'Submitted', 5, 'upstream-2');
    tasks.setStatus(task.id, 'cancelled');

    expect(tasks.reconcileTerminal(60_000, Date.now() + 70_000)).toBe(1);
    await expect(stat(path.join(root, 'media', task.id))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('maps a provider MediaTimeoutError to the MEDIA_TIMEOUT code', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const timingOutProvider: MediaProvider = {
      id: 'custom-image',
      generate: async () => {
        throw new MediaTimeoutError('Custom Gateway video task X timed out after 900s waiting for SUCCEEDED.');
      },
    };
    const config = new MediaConfigStore(root);
    const service = new MediaService(new MediaTaskStore(database, root), config, createTestMediaOutput(root), [timingOutProvider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'timeout-1', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'Never finish' })!;

    for (let attempt = 0; attempt < 20 && service.get(created.task.id)?.status !== 'failed'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(service.get(created.task.id)).toMatchObject({ status: 'failed', error: { code: 'MEDIA_TIMEOUT', message: expect.stringContaining('timed out') } });
  });

  it('maps a provider generic error to MEDIA_GENERATION_FAILED', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const failingProvider: MediaProvider = {
      id: 'custom-image',
      generate: async () => {
        throw new Error('upstream blew up');
      },
    };
    const config = new MediaConfigStore(root);
    const service = new MediaService(new MediaTaskStore(database, root), config, createTestMediaOutput(root), [failingProvider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'error-1', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'fail please' })!;

    for (let attempt = 0; attempt < 20 && service.get(created.task.id)?.status !== 'failed'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(service.get(created.task.id)).toMatchObject({ status: 'failed', error: { code: 'MEDIA_GENERATION_FAILED', message: 'upstream blew up' } });
  });

  it('flags a user-cancelled provider rejection as CANCELLED', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const cancellableProvider: MediaProvider = {
      id: 'custom-image',
      generate: async (_input, _config, signal) => {
        if (signal.aborted) {
          throw new DOMException('Media generation cancelled.', 'AbortError');
        }
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Media generation cancelled.', 'AbortError')), { once: true });
        });

        return { bytes: Buffer.alloc(0) };
      },
    };
    const config = new MediaConfigStore(root);
    const service = new MediaService(new MediaTaskStore(database, root), config, createTestMediaOutput(root), [cancellableProvider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'cancel-1', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'cancel me' })!;

    for (let attempt = 0; attempt < 40 && service.get(created.task.id)?.status !== 'running'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    service.cancel(created.task.id);
    for (let attempt = 0; attempt < 40 && service.get(created.task.id)?.status !== 'cancelled'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(service.get(created.task.id)).toMatchObject({ status: 'cancelled', error: { code: 'CANCELLED' } });
  });

  it('returns promptly when an AbortSignal cancels a media wait', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const provider: MediaProvider = {
      id: 'custom-image',
      generate: async (_input, _config, signal) => {
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Media generation cancelled.', 'AbortError')), { once: true });
        });

        return { bytes: Buffer.alloc(0) };
      },
    };
    const service = new MediaService(new MediaTaskStore(database, root), new MediaConfigStore(root), createTestMediaOutput(root), [provider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'abort-wait-1', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'wait then abort' })!;
    const controller = new AbortController();
    const waiting = service.wait(created.task.id, 2_000, { signal: controller.signal });

    controller.abort();
    await expect(waiting).resolves.toMatchObject({ id: created.task.id });
    await service.cancelTasksAndWait([created.task.id]);
  });

  it('does not start a queued provider task canceled before its execution microtask', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const generate = vi.fn(async (): Promise<MediaProviderResult> => ({ bytes: Buffer.from('unused') }));
    const provider: MediaProvider = { id: 'custom-image', generate };
    const service = new MediaService(new MediaTaskStore(database, root), new MediaConfigStore(root), createTestMediaOutput(root), [provider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'cancel-before-start', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'cancel before start' })!;

    expect(created.task.status).toBe('queued');
    service.cancel(created.task.id);
    await new Promise<void>(resolve => setImmediate(resolve));

    expect(generate).not.toHaveBeenCalled();
    expect(service.get(created.task.id)).toMatchObject({ status: 'cancelled', error: { code: 'CANCELLED' } });
  });

  it('keeps cancellation terminal and removes output saved concurrently with cancel', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==', 'base64');
    const output = createTestMediaOutput(root);
    const savedFile = Promise.withResolvers<{ path: string; mimeType: string; size: number }>();
    const finishSave = Promise.withResolvers<void>();
    const originalSave = output.save.bind(output);
    const save = vi.spyOn(output, 'save').mockImplementation(async (...args) => {
      const file = await originalSave(...args);

      savedFile.resolve(file);
      await finishSave.promise;

      return file;
    });
    const provider: MediaProvider = { id: 'custom-image', generate: async () => ({ bytes: png }) };
    const service = new MediaService(new MediaTaskStore(database, root), new MediaConfigStore(root), output, [provider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'cancel-during-save', surface: 'image', providerId: 'custom-image', model: 'image-model', prompt: 'cancel during save' })!;
    const file = await savedFile.promise;
    const cancellation = service.cancelTasksAndWait([created.task.id]);

    finishSave.resolve();
    await cancellation;

    expect(service.get(created.task.id)).toMatchObject({ status: 'cancelled', error: { code: 'CANCELLED' } });
    expect(save).toHaveBeenCalledOnce();
    expect(await output.openResource(project.id, file.path)).toBeUndefined();
  });

  it('accepts signed image uploads only inside the project and enforces scoped expiring tokens', async () => {
    const root = await directory();
    const output = createTestMediaOutput(root);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const saved = await output.saveUpload('project-1', '../../unsafe.png', png);

    expect(saved).toMatchObject({ fileName: 'unsafe.png', mimeType: 'image/png', size: png.length });
    await expect(output.readInput('project-1', saved.path)).resolves.toMatchObject({ mimeType: 'image/png', bytes: png });
    await expect(output.readInput('project-1', saved.path)).resolves.toMatchObject({ mimeType: 'image/png', bytes: png });
    await expect(output.openResource('other-project', saved.path)).resolves.toBeUndefined();
    await expect(output.readInput('project-1', '../escape.png')).rejects.toThrow('resource reference');
    const uploaded = await output.openResource('project-1', saved.path);
    const outsidePath = path.join(root, 'outside.png');

    await writeFile(outsidePath, png);
    await rm(uploaded!.path);
    await symlink(outsidePath, uploaded!.path);
    await expect(output.readInput('project-1', saved.path)).rejects.toThrow();
    await expect(output.openResource('project-1', saved.path)).resolves.toBeUndefined();
    await expect(output.saveUpload('project-1', 'bad.png', Buffer.from('not an image'))).rejects.toThrow('not supported');

    const tokens = new ToolTokenStore();
    const { token } = tokens.mint('run-1', 'project-1', 20, undefined, ['media:generate', 'canvas:inspect']);

    expect(tokens.validate(token, 'media:generate')).toMatchObject({ projectId: 'project-1', runId: 'run-1' });
    expect(tokens.validate(token, 'canvas:inspect')).toMatchObject({ projectId: 'project-1' });
    expect(tokens.validate('wrong', 'media:wait')).toBeUndefined();
    tokens.revokeRun('run-1');
    expect(tokens.validate(token, 'media:generate')).toBeUndefined();
  });

  it('stores identical Canvas renders once per project and removes unreferenced paths', async () => {
    const root = await directory();
    const output = createTestMediaOutput(root);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const first = await output.saveCanvasRender('project-1', 'run-1', Readable.from([png]));
    const duplicate = await output.saveCanvasRender('project-1', 'run-1', Readable.from([png]));
    const anotherRun = await output.saveCanvasRender('project-1', 'run-2', Readable.from([png]));

    expect(first.path).toMatch(/^artis-preview:[a-f0-9]{64}$/);
    expect(duplicate.path).toBe(first.path);
    expect(anotherRun.path).not.toBe(first.path);
    expect(output.preview('project-1', 'run-1', first.path)).toEqual(png);
    expect(output.preview('project-1', 'run-2', first.path)).toBeUndefined();
    expect(output.preview('project-2', 'run-1', first.path)).toBeUndefined();
    await expect(output.readInput('project-1', first.path)).rejects.toThrow();
    const retained = await output.retainPreview('project-1', 'run-1', first.path);

    output.releasePreviews('project-1', 'run-1');
    expect(output.preview('project-1', 'run-1', first.path)).toBeUndefined();
    expect(output.preview('project-1', 'run-2', anotherRun.path)).toEqual(png);
    await expect(output.readInput('project-1', retained)).resolves.toMatchObject({ bytes: png });
  });

  it('keeps a fixed deadline even when the active run continues using its token', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const tokens = new ToolTokenStore();
      const { token, grant } = tokens.mint('run-1', 'project-1', 1_000, undefined, ['ui:write', 'ui:read']);
      const initialExpiry = grant.expiresAt;

      vi.setSystemTime(initialExpiry - 100);
      expect(tokens.validate(token, 'ui:write')).toBeDefined();
      expect(grant.expiresAt).toBe(initialExpiry);

      vi.setSystemTime(initialExpiry);
      expect(tokens.validate(token, 'ui:write')).toBeUndefined();
      expect(() => tokens.requireGrant(token)).toThrow(expect.objectContaining({ code: 'TOOL_TOKEN_EXPIRED' }));
      tokens.revokeRun('run-1');
      expect(tokens.validate(token, 'ui:write')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('limits concurrent upstream executions per provider and releases slots when queued tasks are cancelled', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const config = new MediaConfigStore(root);

    await config.initialize();
    await config.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    let inFlight = 0;
    let maxInFlight = 0;
    const resolvers: (() => void)[] = [];
    const provider: MediaProvider = {
      id: 'custom-image',
      generate: async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise<void>(resolve => { resolvers.push(resolve); });
        inFlight -= 1;

        return { bytes: png };
      },
    };
    const service = new MediaService(tasks, config, createTestMediaOutput(root), [provider], undefined, 2);

    await service.initialize();
    const created = [1, 2, 3, 4].map(index => service.create(project.id, {
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: `concurrency-${index}`,
      surface: 'image',
      providerId: 'custom-image',
      model: 'image-model',
      prompt: `Prompt ${index}`,
    })!);

    // Wait until the first two tasks acquire slots.
    await expect.poll(() => resolvers.length, { timeout: 5_000 }).toBe(2);
    expect(maxInFlight).toBe(2);
    expect(resolvers).toHaveLength(2);
    expect(service.get(created[2].task.id)?.status).toBe('queued');
    expect(service.get(created[3].task.id)?.status).toBe('queued');

    // Cancel a queued task while slots are full; it must settle without invoking the provider.
    const cancelled = await service.cancelTasksAndWait([created[2].task.id]);

    expect(cancelled[0]?.status).toBe('cancelled');

    // Release the first two tasks; only the 4th task should run next.
    resolvers.shift()!();
    resolvers.shift()!();
    await expect.poll(() => resolvers.length, { timeout: 5_000 }).toBe(1);
    expect(maxInFlight).toBe(2);
    expect(resolvers).toHaveLength(1);
    resolvers.shift()!();

    const finalStates = await Promise.all(created.map(item => service.wait(item.task.id, 2_000)));

    expect(finalStates.map(item => item?.status)).toEqual(['done', 'done', 'cancelled', 'done']);
  });

  it('keeps wait({ untilTerminal: true }) pending across queued-to-running and progress notifications', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const tasks = new MediaTaskStore(database, root);
    const config = new MediaConfigStore(root);

    await config.initialize();
    await config.update([{ providerId: 'custom-image', baseUrl: 'https://images.example/v1', models: { image: 'image-model' } }]);
    const png = Buffer.alloc(33);

    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
    png.writeUInt32BE(13, 8);
    png.write('IHDR', 12, 'ascii');
    png.writeUInt32BE(1, 16);
    png.writeUInt32BE(1, 20);
    png[24] = 8;
    png[25] = 6;
    const resolvers: { resolve: () => void; progress: (message: string, percent?: number) => void }[] = [];
    const provider: MediaProvider = {
      id: 'custom-image',
      generate: async (_request, _config, _signal, progress) => {
        await new Promise<void>(resolve => { resolvers.push({ resolve, progress }); });

        return { bytes: png };
      },
    };
    const service = new MediaService(tasks, config, createTestMediaOutput(root), [provider], undefined, 1);

    await service.initialize();
    service.create(project.id, {
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: 'wait-terminal-1',
      surface: 'image',
      providerId: 'custom-image',
      model: 'image-model',
      prompt: 'First image',
    });
    const second = service.create(project.id, {
      protocolVersion: PROTOCOL_VERSION,
      clientRequestId: 'wait-terminal-2',
      surface: 'image',
      providerId: 'custom-image',
      model: 'image-model',
      prompt: 'Second image',
    })!;

    for (let attempt = 0; attempt < 40 && resolvers.length < 1; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(service.get(second.task.id)?.status).toBe('queued');

    let secondTerminalResolved = false;
    const secondProgressWait = service.wait(second.task.id, 2_000);
    const secondTerminalWait = service.wait(second.task.id, 2_000, { untilTerminal: true }).then(result => {
      secondTerminalResolved = true;

      return result;
    });

    // Finish task 1 so task 2 transitions queued -> running and emits progress('Generation started.', 0).
    resolvers.shift()!.resolve();
    for (let attempt = 0; attempt < 40 && resolvers.length < 1; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const progressRecord = await secondProgressWait;

    expect(progressRecord?.status).toBe('running');
    resolvers[0].progress('Halfway done', 50);
    await new Promise(resolve => setTimeout(resolve, 15));
    expect(secondTerminalResolved).toBe(false);

    // Finish task 2; now untilTerminal waiter resolves with 'done'.
    resolvers.shift()!.resolve();
    const terminalRecord = await secondTerminalWait;

    expect(terminalRecord?.status).toBe('done');
    expect(terminalRecord?.file?.path).toMatch(/^artis-resource:[a-f0-9]{64}\.png$/);
  });

  it('uses the shared GE type check for streamed uploads and asset reads', async () => {
    const root = await directory();
    const output = createTestMediaOutput(root);
    const bytes = Buffer.from(`${' '.repeat(80)}{"type":"ge"}`);
    const asset = await output.saveUploadStream('project-1', 'effect.json', Readable.from([bytes]));

    expect(asset).toMatchObject({ mimeType: 'application/json', size: bytes.length });
    const stored = await output.openResource('project-1', asset.path);

    await expect(readFile(stored!.path)).resolves.toEqual(bytes);
    await expect(output.saveUploadStream('project-1', 'not-ge.json', Readable.from([Buffer.from('{"type":"lottie"}')]))).rejects.toThrow('not supported');
  });

  it('stores export-only GIF, PSD and ZIP files outside importable uploads', async () => {
    const root = await directory();
    const output = createTestMediaOutput(root);
    const files = [
      ['animation.gif', Buffer.from('GIF89a\u0001\u0000\u0001\u0000')],
      ['layers.psd', Buffer.from([0x38, 0x42, 0x50, 0x53, 0, 1, 0, 0])],
      ['items.zip', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0])],
    ] as const;

    for (const [name, bytes] of files) {
      const saved = await output.saveExportStream('project-1', name, Readable.from([bytes]));

      expect(saved.path).toMatch(new RegExp(`^artis-resource:[a-f0-9]{64}\\.${name.split('.').at(-1)}$`));
      expect((await output.openResource('project-1', saved.path))?.size).toBe(bytes.length);
      expect(await output.openResource('other-project', saved.path)).toBeUndefined();
      await expect(output.saveUploadStream('project-1', name, Readable.from([bytes]))).rejects.toThrow('not supported');
    }
  });

  it('preserves Unicode in the displayed name of an exported asset', async () => {
    const root = await directory();
    const output = createTestMediaOutput(root);
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const saved = await output.saveExportStream('project-1', '冥想 App 登录页.png', Readable.from([bytes]));

    expect(saved.fileName).toBe('冥想 App 登录页.png');
    expect(saved.path).toMatch(/^artis-resource:[a-f0-9]{64}\.png$/);
  });

  it('records the upstream task id during generate and a service-level repoll finishes the rescue as done', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const mp4 = Buffer.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0]);
    const externalUpstream = 'gw-task-42';
    let capturedExternal: string | undefined;
    const rescueProvider: MediaProvider = {
      id: 'custom-gateway',
      generate: async (_input, _config, _signal, onProgress) => {
        onProgress('Custom Gateway task gw-task-42 accepted; polling.', 5, externalUpstream);
        throw new Error('Simulated daemon interrupt after the upstream POST.');
      },
      repoll: async (_input, _config, _signal, onProgress, externalTaskId) => {
        capturedExternal = externalTaskId;
        onProgress('Custom Gateway repoll gw-task-42 status=SUCCEEDED', 50, externalTaskId);

        return { bytes: mp4 };
      },
    };
    const config = new MediaConfigStore(root);
    const service = new MediaService(new MediaTaskStore(database, root), config, createTestMediaOutput(root), [rescueProvider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-gateway', baseUrl: 'https://gateway.example/v1', models: { video: 'sora-2' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'repoll-1', surface: 'video', providerId: 'custom-gateway', model: 'sora-2', prompt: 'A dog running' })!;

    expect(created.created).toBe(true);
    for (let attempt = 0; attempt < 40 && service.get(created.task.id)?.status !== 'failed'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const failed = service.get(created.task.id)!;

    expect(failed).toMatchObject({ status: 'failed', error: { code: 'MEDIA_GENERATION_FAILED' } });
    expect(failed.progress.find(entry => entry.externalTaskId === externalUpstream)).toBeDefined();
    const rescued = await service.repoll(created.task.id);

    expect(capturedExternal).toBe(externalUpstream);
    expect(rescued).toMatchObject({ status: 'done' });
    expect(rescued?.file).toBeDefined();
    expect(rescued?.file?.mimeType).toBe('video/mp4');
    expect(rescued?.progress.at(-1)?.externalTaskId).toBe(externalUpstream);
  });

  it('a service-level repoll flips the task back to interrupted with MEDIA_UPSTREAM_PENDING when the upstream is still running', async () => {
    const root = await directory();
    const database = new AgentDatabase(root);

    databases.push(database);
    await database.initialize();
    const project = new ProjectStore(database).create({ titleSource: 'default', title: '' });
    const externalUpstream = 'gw-task-7';
    const pendingProvider: MediaProvider = {
      id: 'custom-gateway',
      generate: async (_input, _config, _signal, onProgress) => {
        onProgress('Custom Gateway task gw-task-7 accepted', 5, externalUpstream);
        throw new Error('Simulated daemon interrupt after the upstream POST.');
      },
      repoll: async (_input, _config, _signal, onProgress, externalTaskId) => {
        onProgress('Custom Gateway repoll gw-task-7 status=RUNNING', 50, externalTaskId);
        throw new MediaRepollPendingError('Custom Gateway video task is still RUNNING; retry repoll later.');
      },
    };
    const config = new MediaConfigStore(root);
    const service = new MediaService(new MediaTaskStore(database, root), config, createTestMediaOutput(root), [pendingProvider]);

    await service.initialize();
    await service.updateConfiguration({ protocolVersion: PROTOCOL_VERSION, providers: [{ providerId: 'custom-gateway', baseUrl: 'https://gateway.example/v1', models: { video: 'sora-2' } }] });
    const created = service.create(project.id, { protocolVersion: PROTOCOL_VERSION, clientRequestId: 'repoll-pending', surface: 'video', providerId: 'custom-gateway', model: 'sora-2', prompt: 'A dog running' })!;

    for (let attempt = 0; attempt < 40 && service.get(created.task.id)?.status !== 'failed'; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    expect(service.get(created.task.id)).toMatchObject({ status: 'failed' });
    const pending = await service.repoll(created.task.id);

    expect(pending).toMatchObject({ status: 'interrupted', error: { code: 'MEDIA_UPSTREAM_PENDING' } });
    expect(pending?.progress.at(-1)?.externalTaskId).toBe(externalUpstream);
  });
});
