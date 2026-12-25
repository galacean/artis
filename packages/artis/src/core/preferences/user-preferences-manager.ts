import { EventEmitter } from '../../shared';
import type { RulerPreferences, ItemPreferences, PagePreferences, UserPreferences, AsyncLoadPreferences, SizeAdaptPreferences, ScreenshotPreferences } from '../types';

/**
 * UserPreferencesManager event
 *
 * This manager only manages user preferences for individual terminal users (page/ruler/item/screenshot/sizeAdapt/asyncLoad).
 */
export type UserPreferencesEvents = {
  /** Update the ruler preferences to synchronize with the user interface during runtime. */
  rulerChange: [RulerPreferences];
}

/**
 * Default preference settings
 */
const DEFAULT_PREFERENCES: UserPreferences = {
  page: {
    staticPreview: false,
    staticPreviewName: '',
    filterItemNames: [],
    // The main viewport mask (created by SceneArtis.createMaskScene with a null+Frame canvas for the "main composite mask")
    // Render the overlay visible, but do not participate in selection, dragging, or editing, nor are they counted in the public items, so they are typically included in the ignore interaction list by default.
    ignoredInteractionNames: ['主合成蒙版'],
    groupVisible: true,
    maxZoom: 10,
    minZoom: 0.05,
  },
  ruler: { enabled: false, linesVisible: true },
  item: {
    frame: { layoutPadding: 100, layoutGap: 20, defaultWidth: 1024, defaultHeight: 1024, freeLayoutBackgroundColor: [1, 1, 1, 1], autoLayoutBackgroundColor: [0.7, 0.7, 0.7, 1] },
    card: { backgroundColor: [0.6, 0.6, 0.6, 0.12] },
  },
  screenshot: { enabled: true, defaultBackgroundColor: [1, 1, 1, 0] },
  sizeAdapt: { enabled: true },
  asyncLoad: {
    enabled: true,
    loadingTextureUrl: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*BzgbTb8dBhoAAAAARwAAAAgAev-aAQ/original',
  },
};

/** Manage user preference settings with default values and notifications for changes. */
export class UserPreferencesManager extends EventEmitter<UserPreferencesEvents> {
  private preferences: UserPreferences;

  /**
   * Create a preference manager to merge the initial configuration.
   * @param initial Initial preference fragment; use default value if omitted.
   */
  constructor (initial?: Partial<UserPreferences>) {
    super();
    this.preferences = this.mergeDefaults(initial);
  }

  // Set the page preference.

  /** Page-level preferences (e.g., static preview, zoom, group visibility) */
  get page (): PagePreferences {
    return this.preferences.page;
  }

  /**
   * Update the page preference locally, merging with the existing value shallowly.
   *
   * @param config Fields to be merged
   */
  setPage (config: Partial<PagePreferences>): void {
    Object.assign(this.preferences.page, config);
  }

  /** Display and interaction preferences. */
  get ruler (): RulerPreferences {
    return this.preferences.ruler;
  }

  /**
   * Update the preference scale locally and notify the subscriber.
   * @param config Fields to be merged
   */
  setRuler (config: Partial<RulerPreferences>): void {
    const current = this.preferences.ruler;
    const next = { ...current, ...config };

    if (next.enabled === current.enabled && next.linesVisible === current.linesVisible) { return; }
    Object.assign(current, next);
    this.emit('rulerChange', current);
  }

  // Element preference

  /** Element (frame/card) preferences */
  get item (): ItemPreferences {
    return this.preferences.item;
  }

  /**
   * Update the elements' preferences locally, merging `frame` and `card` shallowly.
   *
   * @param config Mergeable Element Preferences Fragment
   */
  setItem (config: Partial<ItemPreferences>): void {
    if (config.frame) {
      Object.assign(this.preferences.item.frame, config.frame);
    }
    if (config.card) {
      Object.assign(this.preferences.item.card, config.card);
    }
  }

  // "Take screenshot preference"

  /** Display the screenshot feature preference. */
  get screenshot (): ScreenshotPreferences {
    return this.preferences.screenshot;
  }

  /**
   * Update the local screenshot preference by shallowly merging with the existing value.
   *
   * @param config Fields to be merged
   */
  setScreenshot (config: Partial<ScreenshotPreferences>): void {
    Object.assign(this.preferences.screenshot, config);
  }

  // Responsive design preference

  /** Adapt to responsive sizes */
  get sizeAdapt (): SizeAdaptPreferences {
    return this.preferences.sizeAdapt;
  }

  /**
   * Update the local dimensions to adapt to the preference, merging with the existing values.
   *
   * @param config Fields to be merged
   */
  setSizeAdapt (config: Partial<SizeAdaptPreferences>): void {
    Object.assign(this.preferences.sizeAdapt, config);
  }

  // Asynchronous loading of preferences

  /** Asynchronous loading of preferences */
  get asyncLoad (): AsyncLoadPreferences {
    return this.preferences.asyncLoad;
  }

  /**
   * Update locally and asynchronously load preferences, merging with existing values shallowly.
   *
   * @param config Fields to be merged
   */
  setAsyncLoad (config: Partial<AsyncLoadPreferences>): void {
    Object.assign(this.preferences.asyncLoad, config);
  }

  // Full preference operation

  /**
   * Retrieve the full preference settings.
   *
   * @returns The current full preference object.
   */
  getPreferences (): UserPreferences {
    return this.preferences;
  }

  /**
   * Batch update preferences by merging default values with existing preferences.
   *
   * @param preferences Mergeable preference fragments
   */
  setPreferences (preferences: Partial<UserPreferences>): void {
    this.preferences = this.mergeDefaults(preferences, this.preferences);
    this.emit('rulerChange', this.preferences.ruler);
  }

  /**
   * Reset to default configuration
   */
  reset (): void {
    this.preferences = this.mergeDefaults();
    this.emit('rulerChange', this.preferences.ruler);
  }

  /**
   * Merge local preferences with a default value, falling back to the default if no field is provided.
   *
   * @param partial Optional local preference fragment
   * @param base Optional merge base; defaults to a deep copy of default preferences
   * @returns "Merge the complete preferences"
   */
  private mergeDefaults (partial?: Partial<UserPreferences>, base?: UserPreferences): UserPreferences {
    const defaults = base ?? JSON.parse(JSON.stringify(DEFAULT_PREFERENCES)) as UserPreferences;

    if (!partial) {
      return defaults;
    }

    return {
      page: { ...defaults.page, ...partial.page },
      ruler: { ...defaults.ruler, ...partial.ruler },
      item: {
        frame: { ...defaults.item.frame, ...partial.item?.frame },
        card: { ...defaults.item.card, ...partial.item?.card },
      },
      screenshot: { ...defaults.screenshot, ...partial.screenshot },
      sizeAdapt: { ...defaults.sizeAdapt, ...partial.sizeAdapt },
      asyncLoad: { ...defaults.asyncLoad, ...partial.asyncLoad },
    };
  }
}
