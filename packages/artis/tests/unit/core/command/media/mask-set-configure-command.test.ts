import { it, vi, expect, describe } from 'vitest';
import type { MaskSetConfigureCommandArgs } from '../../../../../src/core/command/commands/media/mask-set-configure-command';
import {
  MaskSetConfigureCommand,
} from '../../../../../src/core/command';

function createArgs (overrides: Partial<MaskSetConfigureCommandArgs> = {}) {
  const order: string[] = [];

  return {
    order,
    args: {
      applyConfig: vi.fn(() => order.push('config')),
      openMask: vi.fn(() => order.push('open')),
      clearMask: vi.fn(() => order.push('clear')),
      closeMask: vi.fn(() => order.push('close')),
      setMode: vi.fn(() => order.push('mode')),
      ...overrides,
    } as MaskSetConfigureCommandArgs,
  };
}

describe('MaskSetConfigureCommand', () => {
  it('按 config/open/clear/close/mode 约定顺序执行并支持 box-erase', () => {
    const fixture = createArgs({
      status: 'open',
      config: { brushSize: 12, maskImage: 'mask.png' },
      clear: true,
      mode: 'box-erase',
    });
    const command = new MaskSetConfigureCommand(fixture.args);

    command.execute();

    expect(fixture.order).toEqual(['config', 'open', 'clear', 'mode']);
    expect(fixture.args.applyConfig).toHaveBeenCalledWith({ brushSize: 12, maskImage: 'mask.png' });
    expect(command.isHistorical).toBe(false);
  });

  it('close 位于 clear 后、mode 前，redo 重复同一固定配置', () => {
    const fixture = createArgs({ status: 'close', clear: true, mode: 'erase' });
    const command = new MaskSetConfigureCommand(fixture.args);

    command.execute();
    command.redo();

    expect(fixture.order).toEqual(['clear', 'close', 'mode', 'clear', 'close', 'mode']);
    expect(command.serializeReplay()).toEqual({ args: {}, replayable: false });
  });

  it('深拷贝 config，调用方后续修改不影响执行', () => {
    const config = { brushSize: 20, maskImage: 'before.png' };
    const fixture = createArgs({ config });
    const command = new MaskSetConfigureCommand(fixture.args);

    config.brushSize = 40;
    config.maskImage = 'after.png';
    command.execute();

    expect(fixture.args.applyConfig).toHaveBeenCalledWith({ brushSize: 20, maskImage: 'before.png' });
  });

  it('拒绝非法状态、模式、clear、未知配置项和无效 brushSize', () => {
    const build = (overrides: Record<string, unknown>) => {
      const fixture = createArgs(overrides);

      return () => new MaskSetConfigureCommand(fixture.args);
    };

    expect(build({ status: 'invalid' })).toThrow('status');
    expect(build({ mode: 'invalid' })).toThrow('mode');
    expect(build({ clear: 'yes' })).toThrow('clear');
    expect(build({ config: { typo: 1 } })).toThrow('不支持配置项');
    expect(build({ config: { brushSize: 0 } })).toThrow('brushSize');
    expect(build({ config: { maskColor: Number.NaN } })).toThrow('有限数值');
  });
});
