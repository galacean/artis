/** Normalization, matching, and string conversion for shortcut keys. */
import type { KeyCombo, PlatformKey } from './types';
import { InputEventKey } from '../../shared';

/**
 * @internal
 * The shortcut matcher accepts native keyboard events or Galacean input events.
 */
export type KeyInputEvent = KeyboardEvent | InputEventKey

/**
 * Read the name of the native or runtime key event to normalize and match composite keys.
 * @param event Native keyboard events or runtime-enforced key events.
 */
function eventKey (event: KeyInputEvent): string {
  return event instanceof InputEventKey ? event.keycode : event.key;
}

/**
 * Convert the modifier state of two key events to a unified field.
 * @param event Native keyboard events or runtime-enforced key events.
 */
function eventModifiers (event: KeyInputEvent): {
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
} {
  return event instanceof InputEventKey
    ? {
      alt: event.altPressed,
      ctrl: event.ctrlPressed,
      meta: event.metaPressed,
      shift: event.shiftPressed,
    }
    : {
      alt: event.altKey,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      shift: event.shiftKey,
    };
}

/**
 * Normalize the native keyboard names to eliminate case differences and the difference with the delete key.
 * @param raw The native KeyboardEvent.key property.
 */
function normalizeKey (raw: string): string {
  const k = raw.toLowerCase();

  switch (k) {
    // Unify the key deletion: Backspace / Delete on macOS are treated as 'delete' semantics.
    case 'backspace':
      return 'delete';
    default:
      return k;
  }
}

/**
 * Read the platform modifier key state: `metaKey` for macOS, otherwise `ctrlKey`.
 * @param e Native keyboard events.
 * @param platformKey The primary modifier key used on the current platform.
 */
function platformCtrlPressed (e: KeyInputEvent, platformKey: PlatformKey): boolean {
  const modifiers = eventModifiers(e);

  return platformKey === 'meta' ? modifiers.meta : modifiers.ctrl;
}

/**
 * @internal
 * Convert native keyboard events to KeyCombo.
 * Normalize the key, ensuring it is consistent across platforms and platform-independent by setting `ctrl` (mac=metaKey / win=ctrlKey).
 * @param e Native keyboard events.
 * @param platformKey The primary modifier key used on the current platform.
 * @returns Platform-independent key combination.
 */
export function createKeyComboFromEvent (e: KeyInputEvent, platformKey: PlatformKey): KeyCombo {
  const modifiers = eventModifiers(e);
  const combo: KeyCombo = { key: normalizeKey(eventKey(e)) };

  if (platformCtrlPressed(e, platformKey)) {
    combo.ctrl = true;
  }
  if (modifiers.alt) {
    combo.alt = true;
  }
  if (modifiers.shift) {
    combo.shift = true;
  }

  return combo;
}

/**
 * @internal
 * Check if an event matches a specified combination.
 * @param e Native keyboard events.
 * @param spec The matched key combination.
 * @param platformKey The primary modifier key used on the current platform.
 * @returns Does the native keyboard event hit the specified combination.
 */
export function matchCombo (e: KeyInputEvent, spec: KeyCombo, platformKey: PlatformKey): boolean {
  const modifiers = eventModifiers(e);

  return normalizeKey(eventKey(e)) === spec.key
    && platformCtrlPressed(e, platformKey) === (spec.ctrl ?? false)
    && modifiers.alt === (spec.alt ?? false)
    && modifiers.shift === (spec.shift ?? false);
}

/** The order in which modifiers are serialized when stringifying is: ctrl, alt, shift. */
const MOD_ORDER: (keyof Pick<KeyCombo, 'ctrl' | 'alt' | 'shift'>)[] = ['ctrl', 'alt', 'shift'];
const MOD_LABEL: Record<keyof Pick<KeyCombo, 'ctrl' | 'alt' | 'shift'>, string> = {
  ctrl: 'ctrl',
  alt: 'alt',
  shift: 'shift',
};

/**
 * @internal
 * Convert the combination sequence to a string, such as 'ctrl+shift+z', 'delete', or ' '.
 * @param combo The serialized key combination.
 * @returns Persistable Composed String
 */
export function comboToString (combo: KeyCombo): string {
  const parts: string[] = [];

  for (const mod of MOD_ORDER) {
    if (combo[mod] === true) {
      parts.push(MOD_LABEL[mod]);
    }
  }
  parts.push(combo.key);

  return parts.join('+');
}

/**
 * @internal
 * Convert the string back to a platform-independent key combination.
 * @param str String of key combination.
 * @returns The parsed platform-independent key combination.
 */
export function parseCombo (str: string): KeyCombo {
  const segs = str.split('+');
  const key = segs[segs.length - 1];
  const combo: KeyCombo = { key };

  for (let i = 0; i < segs.length - 1; i++) {
    switch (segs[i]) {
      case 'ctrl':
        combo.ctrl = true;

        break;
      case 'alt':
        combo.alt = true;

        break;
      case 'shift':
        combo.shift = true;

        break;
    }
  }

  return combo;
}
