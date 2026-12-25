import type { AssetAttachment } from '@galacean/artis-app-protocol';
export type CanvasElementReference = {
  id: string;
  name?: string;
  type: string;
  thumbnailURL?: string;
  attachment?: AssetAttachment;
}

const MAX_CANVAS_ELEMENT_REFS = 100;

export function dedupeCanvasElementRefs (refs: CanvasElementReference[]): CanvasElementReference[] {
  const seen = new Set<string>();
  const result: CanvasElementReference[] = [];

  for (const ref of refs) {
    if (seen.has(ref.id)) {
      continue;
    }
    seen.add(ref.id);
    result.push(ref);
  }

  return result.slice(0, MAX_CANVAS_ELEMENT_REFS);
}
