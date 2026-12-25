import { describe, expect, it, vi } from 'vitest';
import type { WiringContext } from '../../../src/artis/wiring/wiring-context';
import { setupPlugins } from '../../../src/artis/wiring/setup-plugins';
import type { BaseStore } from '../../../src/core';

/** Create a wiring test context that contains only the dependencies required by the plugin assembly. */
function createHarness (activation: Promise<void>) {
  const registerPlugin = vi.fn();
  const activatePlugin = vi.fn(() => activation);
  const emit = vi.fn();
  const services = {
    store: {} as BaseStore,
    assetManager: {},
    renderer: {},
    viewService: {},
    interactionService: {},
  };
  const context = {
    store: services.store,
    assets: services.assetManager,
    renderer: services.renderer,
    view: services.viewService,
    interaction: services.interactionService,
    plugins: { registerPlugin, activatePlugin },
    emit,
  } as unknown as WiringContext;

  return { activatePlugin, context, emit, registerPlugin, services };
}

describe('setupPlugins', () => {
  it('等待 IOPlugin 激活完成，并传入同一组宿主服务', async () => {
    const harness = createHarness(Promise.resolve());

    await expect(setupPlugins(harness.context)).resolves.toBeUndefined();

    const plugin = harness.registerPlugin.mock.calls[0][0];

    expect(plugin.id).toBe('io-plugin');
    expect(harness.activatePlugin).toHaveBeenCalledWith(plugin.id, { ...harness.services, serializeCustomItem: expect.any(Function) });
    expect(harness.emit).not.toHaveBeenCalled();
  });

  it('激活失败时上报警告并降级完成，保留注册项供后续重试', async () => {
    const error = new Error('host unavailable');
    const harness = createHarness(Promise.reject(error));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(setupPlugins(harness.context)).resolves.toBeUndefined();

    expect(harness.registerPlugin).toHaveBeenCalledOnce();
    expect(harness.emit).toHaveBeenCalledWith('artis.warning', expect.objectContaining({
      code: 'plugin-activation-failed',
      params: {
        pluginId: 'io-plugin',
        reason: 'host unavailable',
      },
      result: { active: false, degraded: true },
    }));
    expect(consoleError).toHaveBeenCalledWith(
      '[Artis] 内置插件 \'io-plugin\' 激活失败，已降级运行。',
      error,
    );
    consoleError.mockRestore();
  });

  it('warning 监听器异常也不会重新阻断核心启动', async () => {
    const activationError = new Error('activation failed');
    const reportError = new Error('warning listener failed');
    const harness = createHarness(Promise.reject(activationError));

    harness.emit.mockImplementation(() => {
      throw reportError;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(setupPlugins(harness.context)).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenNthCalledWith(
      1,
      '[Artis] 内置插件 \'io-plugin\' 激活失败，已降级运行。',
      activationError,
    );
    expect(consoleError).toHaveBeenNthCalledWith(
      2,
      '[Artis] 内置插件 \'io-plugin\' 激活失败 warning 上报异常。',
      reportError,
    );
    consoleError.mockRestore();
  });
});
