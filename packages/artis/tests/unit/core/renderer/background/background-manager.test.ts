/**
 * background-manager unit tests
 */
// @vitest-environment jsdom
import { it, expect, describe } from 'vitest';
import { BackgroundManager } from '../../../../../src/core/renderer/background';

describe('BackgroundManager', () => {
  it('应使用默认配置初始化', () => {
    const manager = new BackgroundManager();

    expect(manager).toBeDefined();
  });

  it('应使用自定义配置初始化', () => {
    const manager = new BackgroundManager({ baseSize: 32, zoomCycle: 3, minSize: 16 });

    expect(manager).toBeDefined();
  });

  it('PRESETS 应包含 dot-board 和 chess-board', () => {
    expect(BackgroundManager.PRESETS['dot-board']).toBeDefined();
    expect(BackgroundManager.PRESETS['chess-board']).toBeDefined();
  });

  it('DEFAULT_GRID_CONFIG 应有正确的默认值', () => {
    expect(BackgroundManager.DEFAULT_GRID_CONFIG.baseSize).toBe(16);
    expect(BackgroundManager.DEFAULT_GRID_CONFIG.zoomCycle).toBe(2);
    expect(BackgroundManager.DEFAULT_GRID_CONFIG.minSize).toBe(8);
  });

  it('dot-board 预设应有正确的属性', () => {
    const preset = BackgroundManager.PRESETS['dot-board'];

    expect(preset.color).toBe('#F5F5F5');
    expect(preset.image).toContain('radial-gradient');
    expect(preset.repeat).toBe('repeat');
  });

  it('chess-board 预设应有正确的属性', () => {
    const preset = BackgroundManager.PRESETS['chess-board'];

    expect(preset.color).toBe('#CCCCCC');
    expect(preset.image).toContain('linear-gradient');
    expect(preset.repeat).toBe('repeat');
  });

  it('detach 精确恢复宿主原有的五项背景样式', () => {
    const host = document.createElement('div');
    const canvasHost = document.createElement('div');

    host.appendChild(canvasHost);
    host.style.backgroundColor = 'rgb(1, 2, 3)';
    host.style.backgroundImage = 'url(original.png)';
    host.style.backgroundRepeat = 'no-repeat';
    host.style.backgroundPosition = '4px 5px';
    host.style.backgroundSize = '6px 7px';
    const manager = new BackgroundManager();

    manager.attach(canvasHost);
    manager.setColorBackground('#ffffff');
    manager.detach();

    expect(host.style.backgroundColor).toBe('rgb(1, 2, 3)');
    expect(host.style.backgroundImage).toContain('original.png');
    expect(host.style.backgroundRepeat).toBe('no-repeat');
    expect(host.style.backgroundPosition).toBe('4px 5px');
    expect(host.style.backgroundSize).toBe('6px 7px');
  });

  it('零或非有限 zoom 不产生 NaN 背景尺寸', () => {
    const host = document.createElement('div');
    const canvasHost = document.createElement('div');

    host.appendChild(canvasHost);
    const manager = new BackgroundManager();

    manager.attach(canvasHost);
    manager.applyPreset('chess-board');

    manager.updateTransform({ x: 10, y: 20 }, 0);

    expect(host.style.backgroundSize).not.toContain('NaN');
    expect(host.style.backgroundPosition).not.toContain('NaN');
  });
});
