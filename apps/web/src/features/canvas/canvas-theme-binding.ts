import type { Artis } from '@galacean/artis';
import { getTheme, subscribeTheme } from '../theme/theme-store';
import { applyCanvasTheme } from './canvas-theme';
import type { CanvasBackground } from './canvas-theme';

/** Attach after asynchronous editor startup; always read the latest view preferences. */
export function bindCanvasTheme (artis: Pick<Artis, 'setBackground' | 'gizmoManager'>, getBackground: () => CanvasBackground): () => void {
  const update = (): void => applyCanvasTheme(artis, getTheme(), getBackground());

  update();

  return subscribeTheme(update);
}
