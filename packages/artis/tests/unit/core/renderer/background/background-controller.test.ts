// @vitest-environment jsdom
import { it, expect, describe } from 'vitest';
import { BackgroundController } from '../../../../../src/core/renderer/background';

/** Create the background controller that writes to the host / render container. */
function createHost () {
  const host = document.createElement('div');
  const playerContainer = document.createElement('div');

  host.appendChild(playerContainer);

  return { host, playerContainer };
}

describe('BackgroundController config mapping', () => {
  it('attach 前设置的图片配置在挂载后生效，并保留 fallbackColor', () => {
    const controller = new BackgroundController();
    const { host, playerContainer } = createHost();

    controller.applyConfig({ type: 'image', url: 'cover.png', fallbackColor: '#102030' });
    controller.attach(playerContainer);

    expect(host.style.backgroundImage).toContain('cover.png');
    expect(host.style.backgroundColor).toBe('rgb(16, 32, 48)');
  });

  it('棋盘格完整映射 gridSize、colorA 与 colorB', () => {
    const controller = new BackgroundController();
    const { host, playerContainer } = createHost();

    controller.attach(playerContainer);

    controller.applyConfig({
      type: 'chess-board',
      gridSize: 24,
      colorA: '#112233',
      colorB: '#445566',
    });

    expect(host.style.backgroundColor).toBe('rgb(68, 85, 102)');
    expect(host.style.backgroundImage).toContain('rgb(17, 34, 51)');
    expect(host.style.backgroundImage).toContain('rgb(68, 85, 102)');
    expect(host.style.backgroundPosition).toContain('12px 12px');
    expect(host.style.backgroundSize).toBe('24px 24px');
  });

  it('点阵完整映射底色、点色、间距与半径', () => {
    const controller = new BackgroundController();
    const { host, playerContainer } = createHost();

    controller.attach(playerContainer);

    controller.applyConfig({
      type: 'dot-board',
      backgroundColor: '#abcdef',
      dotColor: '#123456',
      spacing: 20,
      dotRadius: 3,
    });

    expect(host.style.backgroundColor).toBe('rgb(171, 205, 239)');
    expect(host.style.backgroundImage).toContain('rgb(18, 52, 86)');
    expect(host.style.backgroundImage).toContain('3px');
    expect(host.style.backgroundPosition).toBe('0px 0px');
    expect(host.style.backgroundSize).toBe('20px 20px');
  });
});
