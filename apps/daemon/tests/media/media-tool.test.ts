import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { MediaTaskRecord } from '@galacean/artis-app-protocol';
import type { MediaService } from '@galacean/artis-app-server/media/media-service';
import { createMediaGenerationTool, executeMediaGenerationTool, executeMediaRepollTool } from '@galacean/artis-plugins/media-generation/server/media-tool';

function task (status: MediaTaskRecord['status'], file?: MediaTaskRecord['file']): MediaTaskRecord {
  return {
    id: 'media-image',
    projectId: 'project-1',
    clientRequestId: 'request-image',
    status,
    surface: 'image',
    providerId: 'custom-image',
    model: 'configured-model',
    request: { prompt: 'Generate image', assetName: 'Coffee launch visual' },
    progress: [],
    ...(file ? { file } : {}),
    startedAt: '2026-09-15T00:00:00.000Z',
    ...(status === 'done' ? { endedAt: '2026-09-15T00:00:01.000Z' } : {}),
    createdAt: '2026-09-15T00:00:00.000Z',
    updatedAt: '2026-09-15T00:00:01.000Z',
  };
}

describe('media tool', () => {
  afterEach(() => {
    delete process.env.AA_MEDIA_REPOLL_POLL_INTERVAL_INITIAL_MS;
    delete process.env.AA_MEDIA_REPOLL_POLL_INTERVAL_MAX_MS;
    delete process.env.AA_MEDIA_REPOLL_POLL_INTERVAL_BACKOFF;
    delete process.env.AA_MEDIA_REPOLL_TOTAL_TIMEOUT_MS;
  });
  it('promotes an explicit preview reference before saving the media request and rejects expired ones', async () => {
    const preview = 'artis-preview:' + 'a'.repeat(64);
    const retained = 'artis-resource:' + 'b'.repeat(64) + '.png';
    const create = vi.fn(() => ({ task: task('done') }));
    const retainPreview = vi.fn(async () => retained);
    const options = {
      projectId: 'project-1', runId: 'run-1', clientRequestId: 'request-image',
      mediaService: { create, retainPreview } as unknown as MediaService,
      draft: { surface: 'image', assetName: 'Poster', model: 'configured-model', prompt: 'Edit', providerId: 'custom-image', inputAssetPaths: [preview] },
      isCancelled: () => false, onTask: async () => {},
    };

    await executeMediaGenerationTool(options);
    expect(retainPreview).toHaveBeenCalledWith('project-1', 'run-1', preview);
    expect(create).toHaveBeenCalledWith('project-1', expect.objectContaining({ inputAssetPaths: [retained] }), undefined);
    retainPreview.mockRejectedValueOnce(new Error('Expired preview'));
    await expect(executeMediaGenerationTool(options)).rejects.toThrow('Expired preview');
    expect(create).toHaveBeenCalledOnce();
  });

  it('exposes only configured provider and model choices', () => {
    const mediaService = {
      configuration: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [
          { providerId: 'custom-image', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://images.example/v1', models: { image: 'configured-model' } },
          { providerId: 'volcengine', apiKeyConfigured: false, credentialSource: 'none', baseUrl: 'https://ark.example/v3', models: {} },
        ],
      }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [
          { id: 'custom-image', label: 'Custom Image API', hint: 'Custom', surfaces: ['image'], defaultBaseUrl: 'https://images.example/v1', docsUrl: 'https://images.example/docs' },
          { id: 'volcengine', label: 'Volcengine Ark', hint: 'Volcengine', surfaces: ['image'], defaultBaseUrl: 'https://ark.example/v3', docsUrl: 'https://ark.example/docs' },
        ],
        models: [{ id: 'configured-model', label: 'Configured model', hint: 'Custom', providerId: 'custom-image', surface: 'image', capabilities: ['t2i'] }],
      }),
    } as MediaService;

    expect(createMediaGenerationTool(mediaService)).toMatchObject({
      function: {
        name: 'media_generate',
        parameters: {
          required: expect.arrayContaining(['assetName']),
          properties: {
            surface: { enum: ['image'] },
            providerId: { enum: ['custom-image'] },
            model: { enum: ['configured-model'] },
            maskAssetPath: { type: 'string' },
            assetName: { type: 'string', maxLength: 128 },
          },
        },
      },
    });
  });

  it('documents general visual-reference selection and surface-specific model capabilities', () => {
    const mediaService = {
      configuration: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{ providerId: 'custom-gateway', apiKeyConfigured: true, credentialSource: 'file', baseUrl: 'https://gateway.example', models: { video: 'video-model' } }],
      }),
      models: () => ({
        protocolVersion: PROTOCOL_VERSION,
        providers: [{ id: 'custom-gateway', label: 'Custom Gateway', hint: 'Custom', surfaces: ['video'], defaultBaseUrl: '', docsUrl: '' }],
        models: [{ id: 'video-model', label: 'Video model', hint: 'Custom', providerId: 'custom-gateway', surface: 'video', capabilities: ['t2v', 'i2v'] }],
      }),
    } as MediaService;
    const tool = createMediaGenerationTool(mediaService) as { function: { description: string; parameters: { properties: { inputAssetPaths: { description: string } } } } };

    expect(tool.function.description).toContain('Determine whether the request needs a specific source image or continuity');
    expect(tool.function.description).toContain("'i2v' for video references");
    expect(tool.function.parameters.properties.inputAssetPaths.description).toContain('visual reference or continuity');
    expect(tool.function.parameters.properties.inputAssetPaths.description).toContain('i2v for video references');
  });

  it('creates and polls media tasks', async () => {
    const queued = task('queued');
    const done = task('done', { path: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png', mimeType: 'image/png', size: 12 });
    const observed: string[] = [];
    const mediaService = {
      create: () => ({ protocolVersion: PROTOCOL_VERSION, task: queued, created: true }),
      wait: async () => done,
    } as unknown as MediaService;

    await expect(executeMediaGenerationTool({
      clientRequestId: 'request-image',
      draft: { surface: 'image', providerId: 'custom-image', model: 'configured-model', prompt: 'Generate image', assetName: 'Coffee launch visual' },
      isCancelled: () => false,
      mediaService,
      onTask: async current => {
        observed.push(current.status);
      },
      projectId: 'project-1',
    })).resolves.toMatchObject({ status: 'done', file: { path: 'artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png' } });
    expect(observed).toEqual(['queued', 'done']);
  });

  it('attaches the creative execution context to a generated media task', async () => {
    const execution = { sessionId: 'session-1', briefVersion: 2, requiredInputAssetPaths: ['artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png'] };
    const create = vi.fn(() => ({ protocolVersion: PROTOCOL_VERSION, task: task('done'), created: true }));
    const mediaService = { create } as unknown as MediaService;
    const getCreativeExecutionContext = vi.fn(async () => execution);

    await executeMediaGenerationTool({
      clientRequestId: 'request-image',
      draft: { surface: 'image', providerId: 'custom-image', model: 'configured-model', prompt: 'Generate image', assetName: 'Coffee launch visual', inputAssetPaths: ['artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png'] },
      isCancelled: () => false,
      mediaService,
      onTask: async () => {},
      projectId: 'project-1',
      getCreativeExecutionContext,
    });
    expect(getCreativeExecutionContext).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith('project-1', expect.objectContaining({ clientRequestId: 'request-image' }), execution);
  });

  it('rejects a creative image request that omits its confirmed reference assets', async () => {
    const create = vi.fn(() => ({ protocolVersion: PROTOCOL_VERSION, task: task('queued'), created: true }));
    const mediaService = { create } as unknown as MediaService;

    await expect(executeMediaGenerationTool({
      clientRequestId: 'request-without-reference',
      draft: { surface: 'image', providerId: 'custom-image', model: 'configured-model', prompt: 'Generate image', assetName: 'Product detail' },
      isCancelled: () => false,
      mediaService,
      onTask: async () => {},
      projectId: 'project-1',
      getCreativeExecutionContext: async () => ({ sessionId: 'session-1', briefVersion: 2, requiredInputAssetPaths: ['artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png'] }),
    })).rejects.toMatchObject({
      code: 'MISSING_REFERENCES',
      message: 'Missing confirmed reference assets: artis-resource:dd1c01fac6d0e8ca3220311b148fbd115551c16e50385ad6faffe4ebd446411c.png. Add every listed path to inputAssetPaths and retry; no media task was created.',
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('requires an asset name before creating a media task', async () => {
    const create = vi.fn(() => ({ protocolVersion: PROTOCOL_VERSION, task: task('queued'), created: true }));
    const mediaService = { create } as unknown as MediaService;

    await expect(executeMediaGenerationTool({
      clientRequestId: 'request-unnamed',
      draft: { surface: 'image', providerId: 'custom-image', model: 'configured-model', prompt: 'Generate image' },
      isCancelled: () => false,
      mediaService,
      onTask: async () => {},
      projectId: 'project-1',
    })).rejects.toMatchObject({ code: 'INVALID_ARGUMENTS' });
    expect(create).not.toHaveBeenCalled();
  });

  it('executeMediaGenerationTool suppresses repeated in-flight media_task events during a long RUNNING phase', async () => {
    let polls = 0;
    let task: MediaTaskRecord = {
      id: 'media-vid', projectId: 'project-1', clientRequestId: 'request-vid', status: 'running',
      surface: 'video', providerId: 'custom-gateway', model: 'sora-2', request: { prompt: 'A dog running' },
      progress: [],
      startedAt: '2026-09-15T00:00:00.000Z',
      createdAt: '2026-09-15T00:00:00.000Z',
      updatedAt: '2026-09-15T00:00:00.000Z',
    };
    const pendingEntry = { stage: 'running' as const, occurredAt: '2026-09-15T00:00:00.000Z', message: 'Custom Gateway task gw-1 accepted; polling status PENDING.', percent: 5, externalTaskId: 'gw-1' };
    const mediaService = {
      create: () => ({ protocolVersion: PROTOCOL_VERSION, task: { ...task }, created: true }),
      wait: async () => {
        polls += 1;
        if (polls === 1) {
          task = { ...task, progress: [pendingEntry] };

          return task;
        }
        if (polls >= 5) {
          return {
            ...task, status: 'done', endedAt: '2026-09-15T00:00:01.000Z',
            file: { path: 'artis-resource:0f70343491038b8d8d9e0b5f1c3d60bdd12a8b499babd2ec77d399a8193c6ae2.mp4', mimeType: 'video/mp4', size: 1 },
            progress: [...task.progress, { stage: 'running' as const, occurredAt: '2026-09-15T00:00:01.000Z', message: 'Generation completed.' }],
          };
        }
        task = { ...task, progress: [...task.progress, { stage: 'running' as const, occurredAt: '2026-09-15T00:00:00.000Z', message: `Custom Gateway task gw-1 status=RUNNING (elapsed ${polls * 8}s)` }] };

        return task;
      },
    } as unknown as MediaService;
    const observed: string[] = [];

    await expect(executeMediaGenerationTool({
      clientRequestId: 'request-vid',
      draft: { surface: 'video', providerId: 'custom-gateway', model: 'sora-2', prompt: 'A dog running', assetName: 'Running dog' },
      isCancelled: () => false,
      mediaService,
      onTask: async current => {
        const last = current.progress[current.progress.length - 1];

        observed.push(`${current.status}|${last ? last.message.slice(0, 12) : '(none)'}`);
      },
      projectId: 'project-1',
    })).resolves.toMatchObject({ status: 'done' });
    expect(polls).toBe(5);
    // Without suppression the loop would have emitted 6 times (initial + 5 wakes)
    // — including three identical RUNNING-with-new-elapsed events. With dedup, the
    // signature collapses PENDING's three RUNNING follow-ups:
    // poll1 → PENDING transition (emit), poll2 → RUNNING transition (emit),
    // poll3/4 → same RUNNING normalized signature (suppress), poll5 → done (emit).
    // Both the PENDING accept and the first RUNNING transition normalize to the same
    // 12-char prefix slice; the three follow-up RUNNING-with-new-elapsed polls share
    // the same `mediaTaskSignature` and are dropped before emission.
    const runningEmits = observed.filter(entry => entry.startsWith('running|Custom Gate')).length;

    expect(runningEmits).toBe(2);
    expect(observed.length).toBeLessThanOrEqual(4);
    expect(observed[observed.length - 1]).toMatch(/^done\|/);
  });

  it.each(['done', 'failed'] as const)('rechecks a timed-out failed task once and stops on %s', async status => {
    const existing = { ...task('failed'), error: { code: 'MEDIA_TIMEOUT', message: 'Timed out.' } };
    let repolls = 0;
    const mediaService = {
      get: () => existing,
      repoll: async () => {
        repolls += 1;

        return { ...existing, status };
      },
    } as unknown as MediaService;

    await expect(executeMediaRepollTool({
      taskId: existing.id,
      projectId: existing.projectId,
      mediaService,
      isCancelled: () => false,
      onTask: async () => {},
    })).resolves.toMatchObject({ status });
    expect(repolls).toBe(1);
  });

  it('does not submit a new request or poll a non-timeout failure', async () => {
    const existing = { ...task('failed'), error: { code: 'MEDIA_FAILED', message: 'Provider rejected the request.' } };
    const mediaService = { get: () => existing } as unknown as MediaService;

    await expect(executeMediaRepollTool({
      taskId: existing.id, projectId: existing.projectId, mediaService, isCancelled: () => false, onTask: async () => {},
    })).rejects.toMatchObject({ code: 'NOT_REPOLLABLE' });
  });

  it('does not repoll a failed task after cancellation', async () => {
    let repolls = 0;
    const mediaService = {
      get: () => task('failed'),
      repoll: async () => {
        repolls += 1;

        return task('done');
      },
    } as unknown as MediaService;

    await expect(executeMediaRepollTool({
      taskId: 'media-image',
      mediaService,
      isCancelled: () => true,
      onTask: async () => {},
    })).resolves.toBeUndefined();
    expect(repolls).toBe(0);
  });

  it('executeMediaRepollTool backs off adaptively and suppresses repeated in-flight media_task events', async () => {
    const env: [string, string][] = [
      ['AA_MEDIA_REPOLL_POLL_INTERVAL_INITIAL_MS', '1'],
      ['AA_MEDIA_REPOLL_POLL_INTERVAL_MAX_MS', '2'],
      ['AA_MEDIA_REPOLL_POLL_INTERVAL_BACKOFF', '2'],
      ['AA_MEDIA_REPOLL_TOTAL_TIMEOUT_MS', '2000'],
    ];

    for (const [name, value] of env) {
      process.env[name] = value;
    }
    let repollCount = 0;
    let task: MediaTaskRecord = {
      id: 'media-resume', projectId: 'project-1', clientRequestId: 'request-resume', status: 'interrupted',
      surface: 'video', providerId: 'custom-gateway', model: 'sora-2', request: { prompt: 'A dog running' },
      progress: [{ stage: 'running' as const, occurredAt: '2026-09-15T00:00:00.000Z', message: 'Repolling upstream task gw-resumed…', externalTaskId: 'gw-resumed' }],
      error: { code: 'MEDIA_UPSTREAM_PENDING', message: 'still running' },
      startedAt: '2026-09-15T00:00:00.000Z',
      createdAt: '2026-09-15T00:00:00.000Z',
      updatedAt: '2026-09-15T00:00:00.000Z',
    };
    const mediaService = {
      get: () => task,
      repoll: async () => {
        repollCount += 1;
        if (repollCount < 5) {
          task = { ...task, status: 'interrupted', progress: [...task.progress, { stage: 'running' as const, occurredAt: '2026-09-15T00:00:00.000Z', message: 'Custom Gateway repoll gw-resumed status=RUNNING (repoll)', externalTaskId: 'gw-resumed' }] };

          return task;
        }

        return {
          ...task, status: 'done', endedAt: '2026-09-15T00:00:01.000Z',
          file: { path: 'artis-resource:5b7a102c7c9b416755467eff9b6a50b125b4da55580166f7bc85c70944ff5c53.mp4', mimeType: 'video/mp4', size: 1 },
          progress: [...task.progress, { stage: 'running' as const, occurredAt: '2026-09-15T00:00:01.000Z', message: 'Repoll completed.' }],
        };
      },
    } as unknown as MediaService;
    const observed: string[] = [];

    await expect(executeMediaRepollTool({
      taskId: 'media-resume',
      projectId: 'project-1',
      mediaService,
      isCancelled: () => false,
      onTask: async current => {
        observed.push(current.status);
      },
    })).resolves.toMatchObject({ status: 'done' });
    expect(repollCount).toBe(5);
    // The repoll tool emits at most 3 times: initial interrupted, the first
    // upstream RUNNING message (new signature), and the terminal done — every
    // silent in-between upstream-RUNNING round collapses into a single sig.
    expect(observed.length).toBeLessThanOrEqual(3);
    expect(observed[0]).toBe('interrupted');
    expect(observed[observed.length - 1]).toBe('done');
  });
});
