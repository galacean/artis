import { Artis, SceneArtis, ArtisItemType, Vector2 } from '../../../../src';
import type { ItemSchema } from '../../../../src';
import { IOPlugin } from '../../../../src/core/plugin';
import { LoadingTextTipType } from '../../../../src/shared';
import type { Texture } from '../../../../src/shared';
import gifUrl from '../geometry-loading/animated.gif?url';

const svgUrl = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40">
<style>@keyframes pulse {0%,100% {fill:rgb(255,0,0)} 50% {fill:rgb(0,0,255)}} .css {animation:pulse 0.8s linear infinite}</style>
<rect width="40" height="40" fill="red"><animate attributeName="fill" values="red;blue;red" dur="0.8s" repeatCount="indefinite"/></rect>
<rect class="css" x="40" width="40" height="40" fill="red"/></svg>`);
const result = { completed: false, passed: false, checks: [] as string[], error: '' };

declare global {
  interface Window {
    __LOADING_TIPS_RESULT__?: typeof result;
  }
}

window.__LOADING_TIPS_RESULT__ = result;
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function assert (value: unknown, message: string): asserts value {
  if (!value) { throw new Error(message); }
}

async function main (): Promise<void> {
  const artis = new Artis(document.getElementById('stage')!);
  let sceneArtis: SceneArtis | undefined;

  try {
    await artis.run({ items: ['target', 'spare'].map((id, index): ItemSchema => ({
      id, type: ArtisItemType.SHAPE,
      property: { position: [160 + index * 200, 120], width: 140, height: 90, shape: { type: 'rect' } },
    })) });
    const manager = artis.editor2D.getLoadingManager();
    const runtimeId = artis.item.toVfxItemId('target');
    const texture = () => {
      const tip = manager.get(runtimeId);

      assert(tip?.type === LoadingTextTipType.TEXTURE, 'Loading texture missing');

      return tip.texture;
    };

    await artis.operations.openLoadingGizmo('target', { type: 'image', url: svgUrl });
    const original = texture();
    let updates = 0;
    const off = manager.on('change', change => { updates += change.updatedIds.length; });

    for (let frame = 0; frame < 12; frame++) {
      await delay(90);
    }
    assert(texture() === original && updates === 0, 'SVG replaced its texture or updated LoadingManager every frame');
    artis.states.activate('hand');
    artis.states.activate('move');
    await artis.operations.updateLoadingGizmo('target', { position: new Vector2(4, 6) });
    await artis.operations.updateLoadingGizmo('target', { type: 'image', url: svgUrl });
    assert(texture() === original, 'Layout or tool update restarted SVG');
    assert(document.querySelectorAll('[data-artis-animated-svg]').length === 1, 'Same URL created another SVG resource');
    result.checks.push('SVG retains one Texture without per-frame manager updates');

    await artis.operations.updateLoadingGizmo('target', { type: 'image', url: gifUrl });
    assert(document.querySelectorAll('[data-artis-animated-svg]').length === 0, 'Replacing SVG leaked a decoding node');
    const gifTextures = new Set<Texture>();

    for (let frame = 0; frame < 10; frame++) {
      await delay(90);
      gifTextures.add(texture());
    }
    assert(gifTextures.size > 1, 'GIF loading tip did not change frames');
    assert(manager.get(runtimeId)?.position?.x === 4, 'GIF frame update lost the latest layout');
    off();
    artis.operations.closeLoadingGizmo('target');
    assert(manager.ids.length === 0, 'Closing GIF retained the loading tip');
    result.checks.push('GIF changes Texture frames and preserves layout; closing removes the tip');

    const io = artis.plugins.getActivePlugin(IOPlugin.pluginId) as IOPlugin;

    artis.player.pause();
    sceneArtis = new SceneArtis(document.getElementById('scene')!);
    await sceneArtis.run({ sources: [{ url: io.exportScene(), views: [{ viewSize: [400, 300] }] }] });
    const sceneItemId = sceneArtis.store.items[0].id;

    await sceneArtis.operations.openLoadingGizmo(sceneItemId, { type: 'image', url: svgUrl });
    const sceneLoadingManager = sceneArtis.editor2D.getLoadingManager();

    assert(sceneLoadingManager.ids.includes(sceneArtis.item.toVfxItemId(sceneItemId)) && document.querySelectorAll('[data-artis-animated-svg]').length === 1, 'Scene loading tip was not opened before switching');
    let tipsClearedBeforeSceneLoaded = false;
    const offSceneLoaded = sceneArtis.on('scene.loaded', () => {
      tipsClearedBeforeSceneLoaded = sceneLoadingManager.ids.length === 0
        && document.querySelectorAll('[data-artis-animated-svg]').length === 0;
    });
    const switched = await sceneArtis.switchScene(sceneArtis.store.scenes[1].id);

    offSceneLoaded();
    assert(tipsClearedBeforeSceneLoaded, 'Old loading tips were not released before scene.loaded');
    assert(switched.ok && sceneLoadingManager.ids.length === 0, 'Scene switch retained loading tips');
    assert(document.querySelectorAll('[data-artis-animated-svg]').length === 0, 'Scene switch leaked SVG resources');
    result.checks.push('Scene switching releases the old loading tip and SVG resource before scene.loaded');
    await sceneArtis.disposeAsync();
    await artis.player.resume();

    await artis.operations.openLoadingGizmo('target', { type: 'image', url: svgUrl });
    artis.item.removeItem('target');
    assert(manager.ids.length === 0 && document.querySelectorAll('[data-artis-animated-svg]').length === 0, 'Element deletion leaked loading resources');
    await artis.operations.openLoadingGizmo('spare', { type: 'image', url: svgUrl });
  } finally {
    await sceneArtis?.disposeAsync();
    await artis.disposeAsync();
  }
  assert(document.querySelectorAll('[data-artis-animated-svg]').length === 0, 'Disposal leaked SVG animation nodes');
  result.checks.push('Element deletion and Artis disposal release animated SVG resources');
  result.completed = result.passed = true;
}

void main().catch((error: unknown) => {
  result.error = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
  result.completed = true;
});
