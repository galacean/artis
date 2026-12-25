/** Register, configure, and persist the shortcut keys, settings, and contracts. */
import type { CommandRegistry } from '../command';

/** The platform modifier key is 'meta' for macOS, and 'ctrl' for other platforms. Determine which native key matches the KeyCombo.ctrl. */
export type PlatformKey = 'ctrl' | 'meta'

/** Keyboard shortcut scope: 'editing' is enabled only while editing text; 'global' is skipped then to avoid intercepting textarea keys. */
export type KeyBindingScope = 'global' | 'editing'

/** Normalized key combination. ctrl maps to metaKey on mac and ctrlKey on win; matcher interprets it through platformKey. */
export type KeyCombo = {
  /** KeyboardEvent.key is normalized to lowercase, so 'delete' / 'z' / '=' / '/' / ' ' are treated as the same. */
  key: string;
  /** Platform-independent modifier (mac): match metaKey on macOS, match ctrlKey on Windows. */
  ctrl?: boolean;
  /** Is the Alt key pressed? */
  alt?: boolean;
  /** Is the Shift key being pressed? */
  shift?: boolean;
}

/** Persist the key-value pair and disabled flag for a specific binding within a single profile, without storing the handler/command. */
export type StoredBindingEntry = {
  /** Changed key binding; omission retains the spec default combo. May be empty when recording only disabled. */
  combo?: KeyCombo;
  /** Disable this shortcut. */
  disabled?: boolean;
}

/** An array of all overrides for a single profile, indexed by ID. */
export type ProfileEntries = Record<string, StoredBindingEntry>

/** The storage format for all profiles is: profileId → { id → override }. */
export type StoredProfileMap = Record<string, ProfileEntries>

/** Keyboard shortcut command ID supporting built-in command-name completion. */
export type KeyBindingCommandId = keyof CommandRegistry | (string & {})

/** Allow omission of static parameters only if the command accepts an empty object. */
type KeyBindingArgs<Args> = Record<never, never> extends Args
  ? { /** The command line arguments; parameters can be omitted if an empty object is provided. */ args?: Args }
  : { /** Command-line arguments. */ args: Args }

/** Bind shortcut keys; provide static parameters corresponding to the command ID when the built-in command ID is given. */
export type KeyBindingSpec<K extends KeyBindingCommandId = string> = {
  /** The logic instruction identifier, such as 'item.delete', 'edit.undo', or 'myapp.custom', can be externally referenced, renamed, or disabled. */
  id: string;
  /** The current active key that is covered by `setKey` and persisted to the active profile. */
  combo: KeyCombo;
  /** Follow the path of the `CommandService`. Choose between `handler` and `commandId`; `commandId` takes precedence when both are available. */
  commandId?: K;
  /** Non-command bypass: undo/redo, exiting text editing, or needing dynamic selection of elements, or built-in bindings for taking elements. */
  handler?: () => void;
  /** The parameters passed to the CommandService; internal commands are narrowed to their specific type by commandId. */
  args?: Record<string, unknown>;
  /** Temporary runtime toggle, excluded from profile persistence; only disabled is persisted. */
  enabled?: boolean;
  /** Scope: 'global' by default; 'editing' is enabled only while editing text. */
  scope?: KeyBindingScope;
  /** The built-in marker: unregister is deprecated and can be replaced by disable. resetKey restores to the default. */
  builtin?: boolean;
  /** Use UI tags for presentation. */
  label?: string;
} & (K extends keyof CommandRegistry
  ? { commandId: K } & KeyBindingArgs<CommandRegistry[K]['args']>
  : { commandId?: K; args?: Record<string, unknown> })

/** Load event for registry / profile changes. */
export type KeyBindingChange = {
  /** Type identifier. */
  type: 'register' | 'unregister' | 'setKey' | 'resetKey' | 'enable' | 'disable' | 'pauseAll' | 'resumeAll' | 'switchProfile' | 'saveProfile' | 'deleteProfile';
  /** Unique identifier. */
  id?: string;
  /** Set the configuration ID. */
  profileId?: string;
}

/** Keyboard shortcut event subscription map; @galacean EventEmitter requires values to be arrays of parameter tuples. */
export type KeyBindingEvents = {
  /** Register for hotkey registry changes. */
  change: [KeyBindingChange];
}

/**
 * Abstract persistence layer (default implementation using localStorage).
 */
export type KeyBindingStore = {
  /** Read all overrides for all profiles. */
  loadAll (): StoredProfileMap;
  /**
   * Write or overwrite a single profile.
   * @param profileId profile identifier.
   * @param entries The shortcut keys within the profile are overridden.
   */
  saveProfile (profileId: string, entries: ProfileEntries): void;
  /**
   * Delete a profile ('default' is rejected by the implementation).
   * @param profileId The deleted profile identifier.
   */
  deleteProfile (profileId: string): void;
  /** List stored profileId values. */
  listProfiles (): string[];
  /** The current active profile is persisted separately, and it is restored to its previous state upon refresh. */
  getActiveProfile (): string;
  /**
   * Update the current active profile.
   * @param profileId Target profile identifier.
   */
  setActiveProfile (profileId: string): void;
}
