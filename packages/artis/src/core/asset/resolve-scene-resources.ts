import type { spec } from '../../shared';
import type { ResourceResolver } from './resource-resolver';

/** Resolve declared GE resource pools for loading without touching scene metadata. */
export function resolveSceneResources (scene: spec.JSONScene, resolve: ResourceResolver, sourceUrl?: string): spec.JSONScene {
  const address = (reference: string): string => {
    if (reference.length === 0) {
      return reference;
    }
    const resolved = resolve(reference);

    if (resolved === reference && sourceUrl !== undefined && sourceUrl.length > 0) {
      try { return new URL(reference, sourceUrl).href; } catch { /* Non-URL references stay with the host resolver. */ }
    }

    return resolved;
  };
  const url = <T extends { url: string }>(value: T): T => ({ ...value, url: address(value.url) });

  return {
    ...scene,
    images: scene.images?.map(image => ({ ...url(image),
      ...('webp' in image && typeof image.webp === 'string' && image.webp.length > 0 ? { webp: address(image.webp) } : {}),
      ...('avif' in image && typeof image.avif === 'string' && image.avif.length > 0 ? { avif: address(image.avif) } : {}),
      ...('ktx2' in image && typeof image.ktx2 === 'string' && image.ktx2.length > 0 ? { ktx2: address(image.ktx2) } : {}),
      ...('template' in image && image.template?.background && typeof image.template.background.url === 'string'
        ? { template: { ...image.template, background: { ...image.template.background, url: address(image.template.background.url) } } } : {}),
    })),
    ...(scene.videos ? { videos: scene.videos.map(video => ({ ...url(video), ...(video.hevc ? { hevc: { ...video.hevc, url: address(video.hevc.url) } } : {}) })) } : {}),
    ...(scene.audios ? { audios: scene.audios.map(url) } : {}),
    ...(scene.bins ? { bins: scene.bins.map(url) } : {}),
    ...(scene.fonts ? { fonts: scene.fonts.map(font => 'fontURL' in font && typeof font.fontURL === 'string' ? { ...font, fontURL: address(font.fontURL) } : font) as typeof scene.fonts } : {}),
  };
}
