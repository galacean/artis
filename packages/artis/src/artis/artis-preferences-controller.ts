import type { ArtisBackgroundConfig } from '../core';
import type { ArtisPreferencesControllerHost } from './types';
/** Update user preferences and synchronize selection filters and rendering background. @internal */
export class ArtisPreferencesController {
  /** Inject data and variant hooks.
   * @param host Host port
   */
  constructor (private readonly host: ArtisPreferencesControllerHost) {}
  /**
   * Set the background.
   *
   * @param config Background configuration
   */
  setBackground (config: ArtisBackgroundConfig): void {
    this.host.renderer.background.applyConfig(config);
  }

  // User-friendly shortcut settings entry

  /**
   * Toggle: synchronize visibility for grouped items.
   *
   * Equivalent to `artis.preferences.setPage({ groupVisible: enabled });`.
   *
   * @param enabled Is group elements visibility interactivity enabled?
   */
  setGroupVisibleEnabled (enabled: boolean): void {
    this.host.preferences.setPage({ groupVisible: enabled });
  }

  /**
   * Add a list of elements to be filtered (duplicate elements are added).
   *
   * Equivalent to appending to `artis.preferences.page.filterItemNames`.
   *
   * @param itemNames Single name or name array
   */
  addFilterItemNames (itemNames: string | string[]): void {
    const names = Array.isArray(itemNames) ? itemNames : [itemNames];
    const current = this.host.preferences.page.filterItemNames;
    const merged = [...current];

    for (const name of names) {
      if (!merged.includes(name)) {
        merged.push(name);
      }
    }
    this.host.preferences.setPage({ filterItemNames: merged });
  }

  /**
   * Add "element names to be ignored for interaction" (duplicate addition).
   *
   * Equivalent to appending to `artis.preferences.page.ignoredInteractionNames` and synchronously sending it to gizmo Selection.
   * Set the specified element to be unselectable (still render visible) without participating in selection. The command layer guard has been injected during the construction phase, so no additional installation is required.
   *
   * @param itemNames Single name or name array
   */
  addIgnoredInteractionNames (itemNames: string | string[]): void {
    const names = Array.isArray(itemNames) ? itemNames : [itemNames];
    const current = this.host.preferences.page.ignoredInteractionNames;
    const merged = [...current];

    for (const name of names) {
      if (!merged.includes(name)) {
        merged.push(name);
      }
    }
    this.host.preferences.setPage({ ignoredInteractionNames: merged });
    this.syncIgnoreNamesToSelection();
  }

  /**
   * Pass current ignoredInteractionNames to gizmo Selection; matching items cannot be clicked or marquee-selected.
   * In the construction phase, `prepareGizmo` and `addIgnoredInteractionNames`, after which `Selection` is ensured to hold the latest list.
   */
  syncIgnoreNamesToSelection (): void {
    this.host.selection.setIgnoreNames(this.host.preferences.page.ignoredInteractionNames);
  }

  /**
   * Switch: Static Preview
   *
   * @param enabled Do you want to enable static preview?
   */
  setStaticPreviewEnabled (enabled: boolean): void {
    this.host.preferences.setPage({ staticPreview: enabled });
  }

  /**
   * Set static preview name
   *
   * @param name Static preview name
   */
  setStaticPreviewName (name: string): void {
    this.host.preferences.setPage({ staticPreviewName: name });
  }

  /**
   * Switch: Asynchronous Resource Loading
   *
   * @param enabled Is asynchronous resource loading enabled?
   */
  setAsyncEnabled (enabled: boolean): void {
    this.host.preferences.setAsyncLoad({ enabled });
  }

  /**
   * Switch: screenshot function
   *
   * Equivalent to `artis.preferences.setScreenshot({ enabled })`.
   *
   * @param enabled Do you enable screenshot function?
   */
  setScreenShotEnabled (enabled: boolean): void {
    this.host.preferences.setScreenshot({ enabled });
  }
}
