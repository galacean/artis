import { normalizeRulerData } from '../types/page';
import type { RulerSceneData } from '../types/page';
import type { ArtisData } from '../types';
import type { ArtisItem } from '../item';
import { deepClone } from '../../utils';
import { BaseStore } from './base-store';

/**
 * default empty PageData for initialization and unbinding to fallback data
 */
const defaultPageData: ArtisData = {
  items: [],
};

/** The editor holds the elements and selection data. Business editing should be completed through editor commands or interface operations. */
export class ArtisStore extends BaseStore {
  private data: ArtisData;

  override get ruler (): RulerSceneData { return normalizeRulerData(this.data.ruler); }
  override set ruler (value: RulerSceneData) {
    this.data.ruler = normalizeRulerData(value);
    this.notifyRulerChange();
  }

  /** Create a Store that holds independent empty scene data. */
  constructor () {
    super();
    this.data = deepClone(defaultPageData);
  }

  /**
   * Unbind the data source.
   */
  override unbind (): void {
    this.data = deepClone(defaultPageData);
  }

  // Element data

  /** Get all ArtisItem from the current scene. */
  override get items (): ArtisItem[] {
    return this.data.items;
  }

  /**
   * Set the items list.
   * @param value New ArtisItem list
   */
  override set items (value: ArtisItem[]) {
    this.data.items = value;
  }

  // Complete data snapshot

  /**
   * Get the ArtisData reference bound to this object.
   * This is for callers who need to pass an entire ArtisData object.
   * @returns Deep copy of currently bound data, leaving the internal data reference unchanged
   */
  override toArtisData (): ArtisData {
    return deepClone(this.data);
  }
}
