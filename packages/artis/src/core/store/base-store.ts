import type { ArtisItem } from '../item';
import { normalizeRulerData } from '../types/page';
import type { ArtisData, RulerSceneData } from '../types/page';
import { deepClone } from '../../utils/common-utils';

/**
 * Edit data warehouse base class. Public services only depend on the current editing element and the ruler, not on the specific data ownership.
 * ArtisStore holds the single-page data, which is provided by SceneEditorStore from the current scene item.
 */
export abstract class BaseStore {
  private readonly rulerListeners = new Set<() => void>();
  private rulerData = normalizeRulerData();

  abstract get items (): ArtisItem[];
  abstract set items (items: ArtisItem[]);
  abstract unbind (): void;

  /** Default ruler data belongs to each store instance; concrete stores may override data ownership. */
  get ruler (): RulerSceneData { return normalizeRulerData(this.rulerData); }
  set ruler (ruler: RulerSceneData) {
    this.rulerData = normalizeRulerData(ruler);
    this.notifyRulerChange();
  }

  /** Subscribe to the current ruler change and return the unsubscription function. */
  onRulerChange (listener: () => void): () => void {
    this.rulerListeners.add(listener);

    return () => this.rulerListeners.delete(listener);
  }

  /** The command for a single-page application targets the repository itself. Multiple-scenario repositories capture fixed scenarios. @hidden */
  captureRulerTarget (): Pick<BaseStore, 'ruler'> {
    return this;
  }

  /** The current edit data's isolated snapshot, excluding Player instances or variants-specific session data. */
  toArtisData (): ArtisData {
    return deepClone({ items: this.items, ruler: this.ruler });
  }

  protected notifyRulerChange (): void {
    this.rulerListeners.forEach(listener => listener());
  }

  protected clearRulerListeners (): void {
    this.rulerListeners.clear();
  }
}
