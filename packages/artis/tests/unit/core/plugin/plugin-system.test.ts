import { it, vi, expect, describe } from 'vitest';
import { PluginSystem } from '../../../../src/core/plugin/plugin-system';
import type { ArtisPlugin } from '../../../../src/core/plugin/plugin-system';

type TestHost = { readonly name: string }

type PluginHooks = {
  readonly activate?: (host: TestHost) => void | Promise<void>;
  readonly deactivate?: () => void | Promise<void>;
}

/**
 * Create a test plugin that injects lifecycle behaviors.
 * @param id "plugin ID"
 * @param dependencies Prerequisite plugin IDs
 * @param hooks Activate and deactivate behavior
 * @returns Test plugin
 */
function createPlugin (
  id: string,
  dependencies: string[] = [],
  hooks: PluginHooks = {},
): ArtisPlugin<TestHost> {
  return {
    id,
    name: id,
    version: '1.0.0',
    dependencies,
    activate: hooks.activate ?? (() => undefined),
    deactivate: hooks.deactivate ?? (() => undefined),
  };
}

describe('PluginSystem lifecycle transactions', () => {
  it('区分已注册与已激活插件，并在停用后恢复为仅注册状态', async () => {
    const system = new PluginSystem<TestHost>();
    const plugin = createPlugin('extension');

    system.registerPlugin(plugin);

    expect(system.getPlugin(plugin.id)).toBe(plugin);
    expect(system.getActivePlugin(plugin.id)).toBeUndefined();

    await system.activatePlugin(plugin.id, { name: 'host' });
    expect(system.getActivePlugin(plugin.id)).toBe(plugin);

    await system.deactivatePlugin(plugin.id);
    expect(system.getPlugin(plugin.id)).toBe(plugin);
    expect(system.getActivePlugin(plugin.id)).toBeUndefined();
  });

  it('按依赖顺序激活，并在停用依赖时先停用其活动消费者', async () => {
    const calls: string[] = [];
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('dependency', [], {
      activate: () => {
        calls.push('activate:dependency');
      },
      deactivate: () => {
        calls.push('deactivate:dependency');
      },
    }));
    system.registerPlugin(createPlugin('consumer', ['dependency'], {
      activate: () => {
        calls.push('activate:consumer');
      },
      deactivate: () => {
        calls.push('deactivate:consumer');
      },
    }));

    await system.activatePlugin('consumer', { name: 'host' });
    expect(calls).toEqual(['activate:dependency', 'activate:consumer']);
    expect(system.getActivePlugins().map(plugin => plugin.id)).toEqual(['dependency', 'consumer']);

    await system.deactivatePlugin('dependency');
    expect(calls).toEqual([
      'activate:dependency',
      'activate:consumer',
      'deactivate:consumer',
      'deactivate:dependency',
    ]);
    expect(system.getActivePlugins()).toEqual([]);
  });

  it('目标激活失败时清理候选，并回滚本次新激活的依赖', async () => {
    const calls: string[] = [];
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('dependency', [], {
      activate: () => {
        calls.push('activate:dependency');
      },
      deactivate: () => {
        calls.push('deactivate:dependency');
      },
    }));
    system.registerPlugin(createPlugin('broken', ['dependency'], {
      activate: () => {
        calls.push('activate:broken');
        throw new Error('activate failed');
      },
      deactivate: () => {
        calls.push('cleanup:broken');
      },
    }));

    await expect(system.activatePlugin('broken', { name: 'host' })).rejects.toThrow('activate failed');
    expect(calls).toEqual([
      'activate:dependency',
      'activate:broken',
      'cleanup:broken',
      'deactivate:dependency',
    ]);
    expect(system.getPlugin('broken')).toBeDefined();
    expect(system.getActivePlugin('broken')).toBeUndefined();
    expect(system.getActivePlugins()).toEqual([]);
  });

  it('激活失败且清理也失败时返回 AggregateError，并保留未能回滚的依赖', async () => {
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('dependency', [], {
      deactivate: () => {
        throw new Error('dependency cleanup failed');
      },
    }));
    system.registerPlugin(createPlugin('broken', ['dependency'], {
      activate: () => {
        throw new Error('activate failed');
      },
      deactivate: () => {
        throw new Error('candidate cleanup failed');
      },
    }));

    const result = system.activatePlugin('broken', { name: 'host' });

    await expect(result).rejects.toBeInstanceOf(AggregateError);
    await expect(result).rejects.toThrow('Plugin activation failed and rollback was incomplete');
    expect(system.getActivePlugins().map(plugin => plugin.id)).toEqual(['dependency']);
  });

  it('拒绝循环依赖且不激活任一插件', async () => {
    const activateA = vi.fn();
    const activateB = vi.fn();
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('a', ['b'], { activate: activateA }));
    system.registerPlugin(createPlugin('b', ['a'], { activate: activateB }));

    await expect(system.activatePlugin('a', { name: 'host' })).rejects.toThrow('Circular plugin dependency: a -> b -> a');
    expect(activateA).not.toHaveBeenCalled();
    expect(activateB).not.toHaveBeenCalled();
    expect(system.getActivePlugins()).toEqual([]);
  });

  it('停用或注销失败时保留原插件的注册与激活状态', async () => {
    const system = new PluginSystem<TestHost>();
    const plugin = createPlugin('extension', [], {
      deactivate: () => {
        throw new Error('deactivate failed');
      },
    });

    system.registerPlugin(plugin);
    await system.activatePlugin(plugin.id, { name: 'host' });

    await expect(system.deactivatePlugin(plugin.id)).rejects.toThrow('deactivate failed');
    expect(system.getPlugin(plugin.id)).toBe(plugin);
    expect(system.getActivePlugins()).toEqual([plugin]);

    await expect(system.unregisterPlugin(plugin.id)).rejects.toThrow('deactivate failed');
    expect(system.getPlugin(plugin.id)).toBe(plugin);
    expect(system.getActivePlugins()).toEqual([plugin]);
  });

  it('活动插件替换失败时清理候选并重新激活旧插件', async () => {
    const calls: string[] = [];
    const system = new PluginSystem<TestHost>();
    const previous = createPlugin('extension', [], {
      activate: host => {
        calls.push(`activate:previous:${host.name}`);
      },
      deactivate: () => {
        calls.push('deactivate:previous');
      },
    });
    const candidate = createPlugin('extension', [], {
      activate: () => {
        calls.push('activate:candidate');
        throw new Error('candidate failed');
      },
      deactivate: () => {
        calls.push('cleanup:candidate');
      },
    });

    system.registerPlugin(previous);
    await system.activatePlugin(previous.id, { name: 'host' });

    await expect(system.replacePlugin(candidate)).rejects.toThrow('candidate failed');
    expect(calls).toEqual([
      'activate:previous:host',
      'deactivate:previous',
      'activate:candidate',
      'cleanup:candidate',
      'activate:previous:host',
    ]);
    expect(system.getPlugin(previous.id)).toBe(previous);
    expect(system.getActivePlugins()).toEqual([previous]);
  });

  it('活动插件替换成功后提交候选，并可等待注销完成', async () => {
    const previousDeactivate = vi.fn();
    const candidateActivate = vi.fn();
    const candidateDeactivate = vi.fn();
    const system = new PluginSystem<TestHost>();
    const previous = createPlugin('extension', [], { deactivate: previousDeactivate });
    const candidate = createPlugin('extension', [], {
      activate: candidateActivate,
      deactivate: candidateDeactivate,
    });

    system.registerPlugin(previous);
    await system.activatePlugin(previous.id, { name: 'host' });

    await system.replacePlugin(candidate);
    expect(previousDeactivate).toHaveBeenCalledOnce();
    expect(candidateActivate).toHaveBeenCalledWith({ name: 'host' });
    expect(system.getPlugin(candidate.id)).toBe(candidate);
    expect(system.getActivePlugins()).toEqual([candidate]);

    await system.unregisterPlugin(candidate.id);
    expect(candidateDeactivate).toHaveBeenCalledOnce();
    expect(system.getPlugin(candidate.id)).toBeUndefined();
  });

  it('拒绝注销仍被其他已注册插件依赖的插件', async () => {
    const system = new PluginSystem<TestHost>();
    const dependency = createPlugin('dependency');

    system.registerPlugin(dependency);
    system.registerPlugin(createPlugin('consumer', ['dependency']));

    await expect(system.unregisterPlugin(dependency.id)).rejects.toThrow('required by plugin(s): consumer');
    expect(system.getPlugin(dependency.id)).toBe(dependency);
  });

  it('dispose 继续释放其余插件，失败后仍清空所有内部所有权', async () => {
    const calls: string[] = [];
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('first', [], {
      deactivate: () => {
        calls.push('deactivate:first');
      },
    }));
    system.registerPlugin(createPlugin('second', [], {
      deactivate: () => {
        calls.push('deactivate:second');
        throw new Error('second failed');
      },
    }));
    await system.activatePlugin('first', { name: 'host' });
    await system.activatePlugin('second', { name: 'host' });

    await expect(system.dispose()).rejects.toThrow('second failed');
    expect(calls).toEqual(['deactivate:second', 'deactivate:first']);
    expect(system.getActivePlugins()).toEqual([]);
    expect(system.getAllPlugins()).toEqual([]);
    await expect(system.dispose()).resolves.toBeUndefined();
  });

  it('dispose 与 activate 竞态时等待候选并反向清理，不提交僵尸插件', async () => {
    let finishActivate = (): void => {};
    const activationGate = new Promise<void>(resolve => {
      finishActivate = resolve;
    });
    const deactivate = vi.fn();
    const system = new PluginSystem<TestHost>();

    system.registerPlugin(createPlugin('slow', [], {
      activate: () => activationGate,
      deactivate,
    }));

    const activation = system.activatePlugin('slow', { name: 'host' });
    const disposal = system.dispose();

    finishActivate();

    await expect(activation).rejects.toThrow('disposing or has been disposed');
    await expect(disposal).resolves.toBeUndefined();
    expect(deactivate).toHaveBeenCalledOnce();
    expect(system.getActivePlugins()).toEqual([]);
    expect(system.getAllPlugins()).toEqual([]);
  });
});
