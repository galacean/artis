import { describe, expect, it, vi } from 'vitest';
import { BaseArtis } from '../../../src/artis/base-artis';
import { IgnoredInteractionError } from '../../../src/artis/ignored-interaction-error';
import type { ArtisPreferencesController } from '../../../src/artis/artis-preferences-controller';
import type { CommandService } from '../../../src/core';
import type { ArtisMonitoringController } from '../../../src/artis/artis-monitoring-controller';
import type { ArtisRecoveryController } from '../../../src/artis/artis-recovery-controller';
import type { ArtisLifecycleController } from '../../../src/artis/artis-lifecycle-controller';
import type { ArtisOwnedResources } from '../../../src/artis/types';

describe('BaseArtis public API delegates', () => {
  it('将偏好开关、背景和批量命令转发到对应服务', () => {
    const preferences = {
      setBackground: vi.fn(),
      setGroupVisibleEnabled: vi.fn(),
      addFilterItemNames: vi.fn(),
      addIgnoredInteractionNames: vi.fn(),
      setStaticPreviewEnabled: vi.fn(),
      setStaticPreviewName: vi.fn(),
      setAsyncEnabled: vi.fn(),
      setScreenShotEnabled: vi.fn(),
    };
    const command = {
      beginBatch: vi.fn(),
      endBatch: vi.fn(),
      cancelBatch: vi.fn(),
    };
    const artis = Object.create(BaseArtis.prototype) as BaseArtis;

    Object.assign(artis as unknown as { _preferencesController: ArtisPreferencesController; command: CommandService }, {
      _preferencesController: preferences,
      command,
    });

    artis.setBackground({ type: 'color', color: '#fff' });
    artis.setGroupVisibleEnabled(true);
    artis.addFilterItemNames(['background', 'background']);
    artis.addIgnoredInteractionNames('guide');
    artis.setStaticPreviewEnabled(false);
    artis.setStaticPreviewName('preview');
    artis.setAsyncEnabled(true);
    artis.setScreenShotEnabled(true);
    artis.beginBatch();
    artis.endBatch('items.update');
    artis.cancelBatch();

    expect(preferences.setBackground).toHaveBeenCalledWith({ type: 'color', color: '#fff' });
    expect(preferences.addFilterItemNames).toHaveBeenCalledWith(['background', 'background']);
    expect(preferences.addIgnoredInteractionNames).toHaveBeenCalledWith('guide');
    expect(preferences.setStaticPreviewName).toHaveBeenCalledWith('preview');
    expect(command.beginBatch).toHaveBeenCalledOnce();
    expect(command.endBatch).toHaveBeenCalledWith('items.update');
    expect(command.cancelBatch).toHaveBeenCalledOnce();
  });

  it('暴露稳定服务访问器，并在重建期间拒绝普通编辑命令', () => {
    const player = {};
    const gizmoManager = {};
    const selection = {};
    const keybinding = {};
    const artis = Object.create(BaseArtis.prototype) as BaseArtis;

    Object.assign(artis as unknown as { _preferencesController: ArtisPreferencesController; command: CommandService }, {
      renderer: { playerAdapter: { player } },
      editor2D: {
        getGizmoManager: () => gizmoManager,
        getSelection: () => selection,
      },
      _ownedResources: { keybinding },
      _lifecycleState: { _disposed: false, contextLost: false, rebuilding: false },
    });

    expect(artis.player).toBe(player);
    expect(artis.gizmoManager).toBe(gizmoManager);
    expect(artis.selection).toBe(selection);
    expect(artis.keybinding).toBe(keybinding);
    expect(artis.disposed).toBe(false);
    expect(artis.isContextLost).toBe(false);

    (artis as unknown as { lifecycleState: { rebuilding: boolean } }).lifecycleState.rebuilding = true;
    expect(() => (artis as unknown as { assertEditable: (command: string) => void }).assertEditable('items.update')).toThrow(IgnoredInteractionError);
    (artis as unknown as { lifecycleState: { rebuilding: boolean } }).lifecycleState.rebuilding = false;
    expect(() => (artis as unknown as { assertEditable: (command: string) => void }).assertEditable('items.update')).not.toThrow();
  });

  it('转发监控、上下文恢复和生命周期控制器调用', async () => {
    const monitoring = {
      enableErrorMonitor: vi.fn(),
      enableStabilityMonitor: vi.fn(),
      enablePerfMonitor: vi.fn(),
    };
    const recovery = {
      recreate: vi.fn(async () => 'recreated'),
      configureContextRecovery: vi.fn(),
      handleRendererContextLost: vi.fn(),
      handleRendererContextRestored: vi.fn(),
    };
    const lifecycle = {
      beginRun: vi.fn(() => 4),
      waitForPluginSetup: vi.fn(async () => undefined),
      assertRunActive: vi.fn(),
      endRun: vi.fn(),
      dispose: vi.fn(),
      disposeAsync: vi.fn(async () => undefined),
    };
    const artis = Object.create(BaseArtis.prototype) as BaseArtis;

    Object.assign(artis as unknown as { _monitoringController: ArtisMonitoringController; _recoveryController: ArtisRecoveryController; _lifecycleController: ArtisLifecycleController; _ownedResources: ArtisOwnedResources }, {
      _monitoringController: monitoring,
      _recoveryController: recovery,
      _lifecycleController: lifecycle,
      _ownedResources: {},
    });
    const callback = vi.fn();
    const options = { contextRecovery: { onLost: callback } };

    artis.enableErrorMonitor(callback);
    artis.enableStabilityMonitor(callback);
    artis.enablePerfMonitor(callback);
    expect(await artis.recreate()).toBe('recreated');
    artis.enableContextRecovery(options.contextRecovery);
    artis.handleRendererContextLost();
    artis.handleRendererContextRestored();

    expect(monitoring.enableErrorMonitor).toHaveBeenCalledWith(callback);
    expect(monitoring.enableStabilityMonitor).toHaveBeenCalledWith(callback, undefined);
    expect(monitoring.enablePerfMonitor).toHaveBeenCalledWith(callback);
    expect(recovery.configureContextRecovery).toHaveBeenCalledExactlyOnceWith(options.contextRecovery);
    expect(recovery.handleRendererContextLost).toHaveBeenCalledOnce();
    expect(recovery.handleRendererContextRestored).toHaveBeenCalledOnce();

    expect((artis as unknown as { beginRun: (run: string) => number }).beginRun('run')).toBe(4);
    await (artis as unknown as { waitForPluginSetup: () => Promise<void> }).waitForPluginSetup()
      ; (artis as unknown as { assertRunActive: (runId: number) => void }).assertRunActive(4)
      ; (artis as unknown as { endRun: () => void }).endRun();
    artis.dispose();
    await artis.disposeAsync();
    expect(lifecycle.beginRun).toHaveBeenCalledWith('run');
    expect(lifecycle.assertRunActive).toHaveBeenCalledWith(4);
    expect(lifecycle.dispose).toHaveBeenCalledOnce();
    expect(lifecycle.disposeAsync).toHaveBeenCalledOnce();
  });

  it('按需缓存 operations，并暴露基础保护钩子', () => {
    const operations = { dispose: vi.fn() };
    const artis = Object.create(BaseArtis.prototype) as BaseArtis;
    const resources = {};
    const createOperations = vi.fn(() => operations);

    Object.assign(artis as unknown as { _ownedResources: ArtisOwnedResources; createOperations: () => unknown }, { _ownedResources: resources, createOperations });

    expect(artis.operations).toBe(operations);
    expect(artis.operations).toBe(operations);
    expect(createOperations).toHaveBeenCalledOnce();
    expect((artis as unknown as { isRecreationSystemCommand: (cmd: string) => boolean }).isRecreationSystemCommand('scene.switch')).toBe(false);
    expect((artis as unknown as { captureErrorSnapshot: () => void }).captureErrorSnapshot()).toBeUndefined();
    (artis as unknown as { registerExtraStates: () => void }).registerExtraStates();
  });
});
