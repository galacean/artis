import { RenderPass, RenderPassEvent, RendererFeature } from '@galacean/effects';
import type { Renderer, RenderingData } from '@galacean/effects';
import { Artis, SceneArtis, ArtisItemType } from '../../../../src';
import { IOPlugin } from '../../../../src/core/plugin';

/** Sample the GUI after the camera's last screen draw, releasing the lifecycle when the renderer is released. */
class ResizeSampleFeature extends RendererFeature {
  private pass!: RenderPass;

  constructor (private readonly sample: () => void) {
    super();
  }

  override create (renderer: Renderer): void {
    this.pass = new RenderPass(renderer);
    this.pass.name = 'ResizeSamplePass';
    this.pass.renderPassEvent = RenderPassEvent.AfterRendering + 200;
    this.pass.execute = this.sample;
  }

  override addRenderPasses (renderer: Renderer, data: RenderingData): void {
    if (data.cameraData?.isLastCamera && !data.cameraData.targetTexture) {
      renderer.enqueuePass(this.pass);
    }
  }

  override dispose (): void {
    this.pass.dispose();
  }
}

const stage = document.querySelector<HTMLDivElement>('#stage')!;
const handle = document.querySelector<HTMLButtonElement>('#handle')!;
const sweep = document.querySelector<HTMLButtonElement>('#sweep')!;
const metrics = document.querySelector<HTMLOutputElement>('#metrics')!;
const sceneMode = new URLSearchParams(location.search).get('mode') === 'scene';
const result = {
  ready: true, completed: false, mode: sceneMode ? 'SceneArtis' : 'Artis',
  resizeCount: 0, blankCount: 0, stable: true, contextLost: false,
};

declare global {
  interface Window {
    __RESIZE_RENDER_RESULT__?: typeof result;
  }
}

/** Create a visible test texture without making network requests. */
function texture (): string {
  const canvas = document.createElement('canvas');

  canvas.width = 160;
  canvas.height = 100;
  const context = canvas.getContext('2d')!;

  context.fillStyle = '#eb445a';
  context.fillRect(0, 0, 80, 100);
  context.fillStyle = '#2463eb';
  context.fillRect(80, 0, 80, 100);

  return canvas.toDataURL();
}

/** Next animation frame to allow continuous resizing of the container. */
function nextFrame (): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

/** Load the persistent instance, taking samples at the end of each `ResizeObserver` notification before the browser's draw. */
async function main (): Promise<void> {
  let artis: Artis | SceneArtis = new Artis(stage);

  await artis.run({
    items: [{
      id: 'resize-marker', type: ArtisItemType.SPRITE,
      property: { image: texture(), position: [200, 160], width: 160, height: 100, sizeMode: 'fixed' },
    }],
  });
  if (sceneMode) {
    const io = artis.plugins.getActivePlugin(IOPlugin.pluginId) as IOPlugin;
    const scene = io.exportScene();

    artis.dispose();
    artis = new SceneArtis(stage);
    await artis.run({ sources: [{ url: scene }] });
  }
  await nextFrame();
  await nextFrame();
  const player = artis.player;
  const canvas = player.canvas;
  const compositions = [...player.getCompositions()];
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');

  if (!gl) {
    throw new Error('WebGL context missing');
  }
  let measuring = false;
  let pendingRenderSample = false;
  let lastSize = `${stage.offsetWidth}x${stage.offsetHeight}`;

  window.__RESIZE_RENDER_RESULT__ = result;
  const sampleRenderedFrame = (): void => {
    if (!measuring || !pendingRenderSample) {
      return;
    }
    pendingRenderSample = false;
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);

    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let colored = 0;

    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] > 128 && (pixels[index] > pixels[index + 1] + 60 || pixels[index + 2] > pixels[index + 1] + 60)) {
        colored++;
      }
    }
    result.resizeCount++;
    if (colored === 0) {
      result.blankCount++;
    }
    result.stable = player === artis.player && canvas === player.canvas && compositions.every((composition, index) => composition === player.getCompositions()[index]);
    result.contextLost = gl.isContextLost();
    const { resizeCount, blankCount } = result;

    metrics.value = `${result.mode} · ${lastSize}\nResize ${resizeCount} 次 · 缺失图块 ${blankCount} 帧 · 实例${result.stable ? '稳定' : '发生替换'}`;
  };
  const renderSample = new ResizeSampleFeature(sampleRenderedFrame);

  player.renderer.addRendererFeature(renderSample);
  const observer = new ResizeObserver(() => {
    const size = `${stage.offsetWidth}x${stage.offsetHeight}`;

    if (!measuring || lastSize === size) {
      return;
    }
    lastSize = size;
    // Read from the final output Pass to verify the complete frame submitted by the user, not from reading the browser.
    // The default framebuffer may be discarded after painting, leaving behind intermediate states.
    pendingRenderSample = true;
  });

  observer.observe(stage);
  await nextFrame();
  measuring = true;
  metrics.value = `${result.mode} 就绪 · 拖动右下角手柄`;
  sweep.disabled = false;
  sweep.onclick = async () => {
    sweep.disabled = true;
    result.completed = false;
    for (let index = 0; index < 60; index++) {
      const phase = Math.sin(index / 59 * Math.PI * 2);

      stage.style.width = `${Math.round(640 + phase * 160)}px`;
      stage.style.height = `${Math.round(400 + phase * 80)}px`;
      await nextFrame();
    }
    await nextFrame();
    result.completed = true;
    sweep.disabled = false;
  };
  handle.onpointerdown = event => {
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const width = stage.offsetWidth;
    const height = stage.offsetHeight;

    handle.onpointermove = move => {
      stage.style.width = `${Math.max(420, Math.min(900, width + move.clientX - startX))}px`;
      stage.style.height = `${Math.max(280, Math.min(600, height + move.clientY - startY))}px`;
    };
    handle.onpointerup = () => {
      handle.onpointermove = null;
    };
  };
  const dispose = (): void => {
    observer.disconnect();
    renderSample.active = false;
    artis.dispose();
  };

  window.addEventListener('pagehide', dispose, { once: true });
  import.meta.hot?.dispose(dispose);
}

void main().catch((error: unknown) => {
  metrics.value = String(error);
  console.error(error);
});
