import { ArtisItemType, Vector2, Vector3, type Artis } from '@galacean/artis';
import type { AnnotationPoint as Point } from '@galacean/artis-app-protocol';
import { bounds, rectangle, type Target, type Scene, type Quad } from './geometry';

// A draft only needs a change detector. Do not persist document contents or asset URLs in storage.
function versionOf(value: unknown): string {
  const input = JSON.stringify(value);
  let hash = 0;

  for (let i = 0; i < input.length; i++) { hash = Math.imul(hash ^ input.charCodeAt(i), 16777619); }

  return hash.toString(36);
}

export function annotationScene(artis?: Artis): Scene | undefined {
  if (!artis) { return; }
  // Freeze the viewport with the item quads. The SDK inverse includes the
  // resize offset as well as pan and zoom, including after pane resizes.
  const { zoom } = artis.view;
  const origin = artis.operations.getPixelPositionByViewPosition(new Vector2(0, 0));
  const targets = new Map<string, Target>();

  const items = artis.operations.getItemSchemas();
  const parents = new Map<string, string>();

  for (const item of items) {
    if (item.id && 'children' in item.property && Array.isArray(item.property.children)) {
      for (const child of item.property.children) { parents.set(child, item.id); }
    }
  }
  for (const item of items) {
    const id = item.id;

    if (!id || item.visible === false) { continue; }
    const transform = artis.item.getViewTransform(id);
    const box = rectangle([0, 0], [1, 1]).map(([u, v]): Point => {
      if (!transform) {
        const rect = artis.operations.getViewBox(id);

        return [u ? rect.max.x : rect.min.x, v ? rect.max.y : rect.min.y];
      }
      const p = transform.transformPoint(new Vector3(u, v, 1));

      return [p.x / p.z, p.y / p.z];
    }) as Quad;
    const { width, height } = bounds(box);

    if (!Number.isFinite(width + height) || !width || !height) { continue; }
    const meta = item.extension?.artisWorkspace as { workId?: string; generationId?: string; source?: string } | undefined;
    const props = item.property as Record<string, unknown>;
    const label = [item.name ?? item.type, meta?.source, typeof props.text === 'string' ? props.text : undefined].filter(Boolean).join(' · ').slice(0, 240);

    targets.set(id, { id, label, box, card: item.type === ArtisItemType.CARD,
      parentId: item.parentId ?? parents.get(id),
      container: item.type === ArtisItemType.FRAME ? 'frame' : item.type === ArtisItemType.GROUP ? 'group' : undefined,
      backdrop: item.type === ArtisItemType.SPRITE || item.type === ArtisItemType.SHAPE,
      capture: item.type === ArtisItemType.CARD ? () => artis.screenshot.captureCard(id, {
        cardCaptureMode: 'viewport',
        cardPixelRatio: Math.min(2, 1440 / Math.max(Number(props.width), Number(props.height))),
      }) : undefined,
      workId: meta?.workId, generationId: meta?.generationId,
      version: versionOf([item.type, { ...props, position: undefined, rotation: undefined, scale: undefined }, meta?.generationId, item.extension?.artisFile, item.extension?.artisPublished]) });
  }

  return { targets, hit: ([a, b]) => artis.operations.hitTest(a, b),
    toCanvas: ([a, b]) => [a / zoom + origin.x, b / zoom + origin.y],
    toView: ([a, b]) => [(a - origin.x) * zoom, (b - origin.y) * zoom] };
}
