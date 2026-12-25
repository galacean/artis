/**
 * Key binding system
 *
 * The shortcut key is mapped to the corresponding command through the instruction mapping layer, which reuses the CommandService. It is under the core sub-module, similar to command/gizmo/preferences.
 * Cross-module import from referenced child module barrel to avoid top-level core/index circular dependency.
 */
export type {
  PlatformKey,
  KeyBindingScope,
  KeyCombo,
  KeyBindingSpec,
  StoredBindingEntry,
  ProfileEntries,
  StoredProfileMap,
  KeyBindingChange,
  KeyBindingEvents,
  KeyBindingStore,
} from './types';

// Implementing public shortcut key bindings.
export { KeyBindingController } from './key-binding-controller';
export { DuplicateComboError, MissingKeyBindingError } from './key-binding-registry';

/**
 * @internal
 * Keyboard event normalization and persistence helpers used only by the keyboard shortcut service.
 */
export {
  createKeyComboFromEvent,
  matchCombo,
  comboToString,
  parseCombo,
} from './key-matcher';

/** @internal */
export { LocalStorageKeyBindingStore } from './key-binding-store';
