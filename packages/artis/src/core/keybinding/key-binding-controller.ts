import { createKeyComboFromEvent } from './key-matcher';
import type { CommandService } from '../command';
import type { KeyCombo, PlatformKey, KeyBindingSpec, KeyBindingStore, KeyBindingCommandId, KeyBindingChange } from './types';
import { KeyBindingRegistry } from './key-binding-registry';
import type { Editor2D } from '../../shared';

/** The platform main modifier is mac; use meta for other platforms. */
export function detectPlatformKey (): PlatformKey {
  if (typeof navigator === 'undefined') {
    return 'ctrl';
  }
  const hint = `${navigator.platform ?? ''}${navigator.userAgent ?? ''}`.toLowerCase();

  if (hint.includes('mac') || hint.includes('iphone') || hint.includes('ipad')) {
    return 'meta';
  }

  return 'ctrl';
}

/**
 * KeyBindingController - Public interface + Assembly point
 *
 * Hold KeyBindingRegistry, detect platform modifiers, and subscribe to Editor2D-forwarded runtime keyDown during construction; a registered match executes its corresponding
 * command/handler。
 * Expose methods from the `artis.keybinding.*` namespace to the registry.
 */
export type KeyBindingControllerOptions = {
  commandService: CommandService;
  store: KeyBindingStore;
  /** Subscribe to `keyDown` events forwarded by `Editor2D` from the `runtime Control`. */
  editor2D: Editor2D;
  platformKey?: PlatformKey;
}

/** Parse the input event to an action registered shortcut. */
export class KeyBindingController {
  private readonly _registry: KeyBindingRegistry;
  private readonly off: () => void;

  /**
   * @internal
   * Register the shortcut keys registry and subscribe to the keyboard events of the input manager.
   * @param options Register table dependencies, input sources, and optional platform-specific modifiers.
   * By Artis; use `artis.keybinding` for business extensions.
   */
  constructor (options: KeyBindingControllerOptions) {
    this._registry = new KeyBindingRegistry({
      store: options.store,
      commandService: options.commandService,
      platformKey: options.platformKey ?? detectPlatformKey(),
    });
    // Subscribe to keyDown during construction; execute the matching command/handler when a registered combination is hit.
    const off = options.editor2D.on('keyDown', event => {
      const owner = options.editor2D;
      const mode = owner.getActiveEditMode?.().id;
      const { key } = createKeyComboFromEvent(event, options.platformKey ?? detectPlatformKey());
      const localKey = ['delete', 'backspace', 'escape', 'enter'].includes(key);
      const rulerSelected = owner.getGizmoManager?.().get('ruler')?.selectedGuide !== undefined;

      if (localKey && (mode === 'pen' || mode === 'shape' || rulerSelected)) { return; }
      if (this._registry.resolve(event)) {
        event.accept();
      }
    });
    // The text box is a sibling of canvas, so DOM keyboard events bypass the runtime canvas input entry point.
    const owner = options.editor2D;
    const container = owner.getEngine?.()?.canvas.parentElement;
    const onTextKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || owner.ignoreInteraction || event.target !== owner.getGizmoManager?.().get('text')?.textAreaElement) { return; }
      if (this._registry.resolve(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    container?.addEventListener('keydown', onTextKeyDown, true);
    this.off = () => {
      off();
      container?.removeEventListener('keydown', onTextKeyDown, true);
    };
  }

  /** Unsubscribe from `keyDown` events to clean up during scene changes. */
  dispose (): void {
    this.off();
  }

  /**
   * @internal
   * Returns the shortcut registration table held by the controller; use the proxy method of the current controller for business logic.
   */
  get registry (): KeyBindingRegistry {
    return this._registry;
  }

  // Registering a proxy to the registry.

  /**
   * Register shortcut specifications.
   * @param spec The registered shortcut specification.
   */
  register<const K extends KeyBindingCommandId> (spec: KeyBindingSpec<K>): void {
    this._registry.register(spec);
  }

  /**
   * Unregister or disable a specified hotkey.
   * @param id Key identifier.
   */
  unregister (id: string): void {
    this._registry.unregister(id);
  }

  /**
   * Cover the specified keyboard shortcut with a key combination.
   * @param id Key identifier.
   * @param combo New key combination.
   */
  setKey (id: string, combo: KeyCombo): void {
    this._registry.setKey(id, combo);
  }

  /**
   * Restore the default key combinations for built-in shortcuts.
   * @param id Key identifier.
   */
  resetKey (id: string): void {
    this._registry.resetKey(id);
  }

  /**
   * Enable the specified shortcut.
   * @param id Key identifier.
   */
  enable (id: string): void {
    this._registry.enable(id);
  }

  /**
   * Disable the specified shortcut.
   * @param id Key identifier.
   */
  disable (id: string): void {
    this._registry.disable(id);
  }

  /** Pause all shortcut parsing. */
  pauseAll (): void {
    this._registry.pauseAll();
  }

  /** Restore all shortcut keys. */
  resumeAll (): void {
    this._registry.resumeAll();
  }

  /** Return all validly bound items under the current profile. */
  getAll (): KeyBindingSpec[] {
    return this._registry.getAll();
  }

  /** Returns the identifier of the current active profile. */
  getActiveProfile (): string {
    return this._registry.getActiveProfile();
  }

  /** Return the list of available profile identifiers. */
  getProfiles (): string[] {
    return this._registry.getProfiles();
  }

  /**
   * Switch to the current profile.
   * @param profileId Target profile identifier.
   */
  switchProfile (profileId: string): void {
    this._registry.switchProfile(profileId);
  }

  /**
   * Save the current coverage configuration to a specified profile.
   * @param profileId New profile identifier.
   */
  saveProfile (profileId: string): void {
    this._registry.saveProfile(profileId);
  }

  /**
   * Delete the specified profile.
   * @param profileId The deleted profile identifier.
   */
  deleteProfile (profileId: string): void {
    this._registry.deleteProfile(profileId);
  }

  /**
   * Subscribe to changes in the registration table and return the cancellation function.
   * @param cb Callback for registry changes.
   */
  on (cb: (change: KeyBindingChange) => void): () => void {
    return this._registry.on('change', cb);
  }
}
