/** Registering, configuring, detecting conflicts, and runtime resolution via shortcut keys. */
import { EventEmitter } from '../../shared';
import type { CommandService } from '../command';
import type {
  PlatformKey,
  KeyBindingSpec,
  ProfileEntries,
  KeyBindingScope,
  KeyBindingStore,
  KeyBindingChange,
  KeyBindingEvents,
  StoredBindingEntry,
  KeyBindingCommandId,
} from './types';
import { matchCombo } from './key-matcher';
import type { KeyInputEvent } from './key-matcher';

/** Throws if the combo + scope is being used by another ID. */
export class DuplicateComboError extends Error {
  /** Description of conflicting key combinations. */
  readonly combo: string;
  /** The shortcut key for the occupied combination. */
  readonly existingId: string;
  /**
   * Create a scope conflict error.
   * @param combo Description of conflicting key combinations.
   * @param existingId The shortcut key for the occupied combination.
   */
  constructor (combo: string, existingId: string) {
    super(`Keybinding combo "${combo}" is already bound to "${existingId}" in the same scope`);
    this.name = 'DuplicateComboError';
    this.combo = combo;
    this.existingId = existingId;
  }
}

/** An operation throws an exception when the specified ID does not exist. */
export class MissingKeyBindingError extends Error {
  /**
   * The shortcut key does not exist.
   * @param id Unregistered shortcut key identifier.
   */
  constructor (id: string) {
    super(`Keybinding "${id}" is not registered`);
    this.name = 'MissingKeyBindingError';
  }
}

const DEFAULT_PROFILE = 'default';

/** Construct the parameters. */
export type KeyBindingRegistryOptions = {
  store: KeyBindingStore;
  commandService: CommandService;
  platformKey: PlatformKey;
}

/** The effective combinations and switch status of the ID within the active profile, after the application's persistence override. */
type EffectiveBinding = {
  spec: KeyBindingSpec;
  combo: KeyBindingSpec['combo'];
  scope: KeyBindingScope;
  enabled: boolean;
}

/** Manage shortcut registration, configuration, conflict detection, and resolution. */
export class KeyBindingRegistry extends EventEmitter<KeyBindingEvents> {
  private readonly store: KeyBindingStore;
  private readonly commandService: CommandService;
  private readonly platformKey: PlatformKey;
  /** Register all specs (including default combo), indexed by ID. */
  private readonly specs = new Map<string, KeyBindingSpec>();
  /** override for the active profile's persistence, indexed by ID. */
  private overrides = new Map<string, StoredBindingEntry>();
  private activeProfile = DEFAULT_PROFILE;
  /** Global pause marker (running, non-persistent, interactive mode disabled). */
  private paused = false;

  /**
   * Create a registry and load the current profile's persistent override.
   * @param options Store, command service, and platform main key configuration.
   */
  constructor (options: KeyBindingRegistryOptions) {
    super();
    this.store = options.store;
    this.commandService = options.commandService;
    this.platformKey = options.platformKey;
    this.activeProfile = options.store.getActiveProfile() || DEFAULT_PROFILE;
    this.reloadOverrides();
  }

  // Register

  /**
   * Register the binding. Allow id override. Throw {@link DuplicateComboError} if the combo is already used by another id in the same scope.
   * The `builtin` flag is carried by `spec.builtin`. External registration does not carry the `builtin` flag.
   * @param spec The registered shortcut specification.
   */
  register<const K extends KeyBindingCommandId> (spec: KeyBindingSpec<K>): void {
    const normalized: KeyBindingSpec = { enabled: true, scope: 'global', ...spec };

    this.assertComboFree(normalized.combo, normalized.scope ?? 'global', spec.id);
    this.specs.set(spec.id, normalized);
    this.emitChange({ type: 'register', id: spec.id });
  }

  /**
   * Unbind the binding. For built-in bindings, mark them as disable (persist). For non-built-in bindings, remove them.
   * @param id Key identifier.
   */
  unregister (id: string): void {
    const spec = this.specs.get(id);

    if (!spec) {
      return;
    }
    if (spec.builtin === true) {
      this.setOverride(id, { ...this.overrides.get(id), disabled: true });
      this.emitChange({ type: 'unregister', id });

      return;
    }
    this.specs.delete(id);
    this.overrides.delete(id);
    this.persistProfile();
    this.emitChange({ type: 'unregister', id });
  }

  // Key coverage

  /**
   * Change the key of an ID. Ensure the new combo is valid (if the scope is occupied, throw an error). Then persist the change.
   * @param id Key identifier.
   * @param combo New key combination.
   */
  setKey (id: string, combo: KeyBindingSpec['combo']): void {
    const spec = this.specs.get(id);

    if (!spec) {
      throw new MissingKeyBindingError(id);
    }
    this.assertComboFree(combo, spec.scope ?? 'global', id);
    this.setOverride(id, { ...this.overrides.get(id), combo });
    this.emitChange({ type: 'setKey', id });
  }

  /**
   * Restore the default key bindings and clear the persistent override for the given ID (builtin is applicable; throw an error for non-builtin).
   * @param id Key identifier.
   */
  resetKey (id: string): void {
    const spec = this.specs.get(id);

    if (!spec) {
      throw new MissingKeyBindingError(id);
    }
    if (spec.builtin !== true) {
      throw new MissingKeyBindingError(`${id} (non-builtin, cannot reset)`);
    }
    const existing = this.overrides.get(id);

    if (existing) {
      this.overrides.delete(id);
      this.persistProfile();
    }
    this.emitChange({ type: 'resetKey', id });
  }

  // Run-time availability

  /**
   * Enable a specified shortcut and persist the change.
   * @param id Key identifier.
   */
  enable (id: string): void {
    this.setDisabled(id, false);
    this.emitChange({ type: 'enable', id });
  }

  /**
   * Disable a specified shortcut and persist the change.
   * @param id Key identifier.
   */
  disable (id: string): void {
    this.setDisabled(id, true);
    this.emitChange({ type: 'disable', id });
  }

  /** Pause all shortcut parsing. */
  pauseAll (): void {
    this.paused = true;
    this.emitChange({ type: 'pauseAll' });
  }

  /** Restore all shortcut keys. */
  resumeAll (): void {
    this.paused = false;
    this.emitChange({ type: 'resumeAll' });
  }

  // Query

  /** Returns all valid morphologies bound to the current profile, excluding overridden ones, for UI display. */
  getAll (): KeyBindingSpec[] {
    return Array.from(this.specs.values()).map(spec => this.effectiveSpec(spec));
  }

  /** Returns the identifier of the current active profile. */
  getActiveProfile (): string {
    return this.activeProfile;
  }

  // Configuration scheme

  /** List profiles that contain 'default' at least. */
  getProfiles (): string[] {
    const stored = this.store.listProfiles();
    const set = new Set<string>([DEFAULT_PROFILE, ...stored]);

    return Array.from(set);
  }

  /**
   * Switch to the active profile and rebuild its override table.
   * @param profileId Target profile identifier.
   */
  switchProfile (profileId: string): void {
    if (profileId === this.activeProfile) {
      return;
    }
    this.activeProfile = profileId;
    this.store.setActiveProfile(profileId);
    this.reloadOverrides();
    this.emitChange({ type: 'switchProfile', profileId });
  }

  /**
   * Save the current profile's override to a new profile.
   * @param profileId New profile identifier.
   */
  saveProfile (profileId: string): void {
    this.store.saveProfile(profileId, this.serializeOverrides());
    this.emitChange({ type: 'saveProfile', profileId });
  }

  /**
   * Delete the profile ('default' is rejected; if deleting 'active', revert to 'default').
   * @param profileId The deleted profile identifier.
   */
  deleteProfile (profileId: string): void {
    if (profileId === DEFAULT_PROFILE) {
      return;
    }
    this.store.deleteProfile(profileId);
    if (this.activeProfile === profileId) {
      this.activeProfile = DEFAULT_PROFILE;
      this.store.setActiveProfile(DEFAULT_PROFILE);
      this.reloadOverrides();
    }
    this.emitChange({ type: 'deleteProfile', profileId });
  }

  // Parse

  /**
   * Parse keyboard events; execute the first enabled, scope-permitted binding that matches and return true.
   * Skip global and allow only editing while editing text. Log execution exceptions with console.error without propagating them.
   * @param event Native keyboard events or runtime-enforced key events.
   * @internal
   */
  resolve (event: KeyInputEvent): boolean {
    if (this.paused) {
      return false;
    }
    const inTextEditing = isInTextEditingContext();

    for (const spec of this.specs.values()) {
      const eff = this.effective(spec);

      if (!eff.enabled) {
        continue;
      }
      if (!matchCombo(event, eff.combo, this.platformKey)) {
        continue;
      }
      const scope = eff.scope;

      if (scope === 'global' && inTextEditing) {
        continue;
      }
      if (scope === 'editing' && !inTextEditing) {
        continue;
      }
      this.execute(spec);

      return true;
    }

    return false;
  }

  // internal state

  /**
   * Execute the bound command or callback, isolating execution of exceptions.
   * @param spec The shortcut key specification for the hit.
   */
  private execute (spec: KeyBindingSpec): void {
    try {
      if (spec.commandId != null && spec.commandId !== '') {
        this.commandService.execute(spec.commandId, spec.args ?? {});
      } else if (spec.handler) {
        spec.handler();
      }
    } catch (error) {
      // Do not pollute the keyboard chain: `keybinding` cannot be directly used with `errorMonitor` (which is assembled in the `artis` facade layer).
      // Use console.error only; CommandService already reports through its own errorMonitor.
      console.error('[artis.keybinding] handler failed for', spec.id, error);
    }
  }

  /**
   * Check that the combo is not already used by another ID within the same scope.
   * @param combo The validated key combination.
   * @param scope The scope to be verified.
   * @param selfId The current shortcut identifier, used to exclude itself.
   */
  private assertComboFree (combo: KeyBindingSpec['combo'], scope: KeyBindingScope, selfId: string): void {
    for (const [otherId, spec] of this.specs) {
      if (otherId === selfId) {
        continue;
      }
      const eff = this.effective(spec);
      const otherScope = eff.scope;

      if (otherScope !== scope) {
        continue;
      }
      if (
        eff.combo.key === combo.key
        && (eff.combo.ctrl ?? false) === (combo.ctrl ?? false)
        && (eff.combo.alt ?? false) === (combo.alt ?? false)
        && (eff.combo.shift ?? false) === (combo.shift ?? false)
      ) {
        throw new DuplicateComboError(`${combo.key} (+mods)`, otherId);
      }
    }
  }

  /**
   * Merge the specification with the current profile to obtain runtime binding.
   * @param spec Key specification for registration.
   */
  private effective (spec: KeyBindingSpec): EffectiveBinding {
    const override = this.overrides.get(spec.id);

    return {
      spec,
      combo: override?.combo ?? spec.combo,
      scope: spec.scope ?? 'global',
      enabled: override?.disabled === true ? false : (spec.enabled ?? true),
    };
  }

  /**
   * Returns the global shortcut specification after the application's profile has been overridden.
   * @param spec Key specification for registration.
   */
  private effectiveSpec (spec: KeyBindingSpec): KeyBindingSpec {
    const eff = this.effective(spec);

    return { ...spec, combo: eff.combo, enabled: eff.enabled, scope: eff.scope };
  }

  /**
   * Update the disable coverage for a specific shortcut.
   * @param id Key identifier.
   * @param disabled Is disabled.
   */
  private setDisabled (id: string, disabled: boolean): void {
    const spec = this.specs.get(id);

    if (!spec) {
      throw new MissingKeyBindingError(id);
    }
    this.setOverride(id, { ...this.overrides.get(id), disabled });
  }

  /**
   * Write a single entry with persistence to the current profile.
   * @param id Key identifier.
   * @param entry Persist the item.
   */
  private setOverride (id: string, entry: StoredBindingEntry): void {
    this.overrides.set(id, entry);
    this.persistProfile();
  }

  /** Load the current profile's overlay table from storage. */
  private reloadOverrides (): void {
    const all = this.store.loadAll();
    const entries = all[this.activeProfile] ?? {};

    this.overrides = new Map(Object.entries(entries));
  }

  /** Convert the current coverage table to a persistent object. */
  private serializeOverrides (): ProfileEntries {
    const out: ProfileEntries = {};

    for (const [id, entry] of this.overrides) {
      out[id] = entry;
    }

    return out;
  }

  /** Persist the coverage table for the current profile. */
  private persistProfile (): void {
    this.store.saveProfile(this.activeProfile, this.serializeOverrides());
  }

  /**
   * Publish the registration table change event.
   * @param change Change the load.
   */
  private emitChange (change: KeyBindingChange): void {
    this.emit('change', change);
  }
}

/**
 * Determine if the current context is a text editing context (textarea, input, contenteditable).
 * resolve in text mode to skip global binding and allow editing binding.
 */
export function isInTextEditingContext (): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const el = document.activeElement;

  if (!el) {
    return false;
  }
  const tag = el.tagName.toLowerCase();

  if (tag === 'textarea' || tag === 'input') {
    return true;
  }

  return (el as HTMLElement).isContentEditable;
}
