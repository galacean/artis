/**
 * The default implementation of KeyBindingStore - a multi-profile persistent storage based on localStorage.
 *
 * The persistent range is profileId → { id → { combo, disabled? } }; activeProfile is stored separately.
 * Privacy mode / SSR (Single-Page Application) degrades to an in-memory Map in environments without localStorage. This ensures stability and does not break when the session is valid.
 */
import type { ProfileEntries, KeyBindingStore, StoredProfileMap } from './types';

const PROFILES_KEY = 'artis.keybindings.profiles.v1';
const ACTIVE_PROFILE_KEY = 'artis.keybindings.activeprofile.v1';
const DEFAULT_PROFILE = 'default';

/** Save keyboard shortcut configuration in memory. */
class InMemoryKeyBindingStore implements KeyBindingStore {
  private readonly profiles = new Map<string, ProfileEntries>();
  private activeProfile = DEFAULT_PROFILE;

  /** Export the memory profile table as an ordinary object. */
  loadAll (): StoredProfileMap {
    // Public contract is StoredProfileMap, a plain object for JSON serialization in the LocalStorage layer; convert Map→object
    const out: StoredProfileMap = {};

    for (const [id, entries] of this.profiles) {
      out[id] = entries;
    }

    return out;
  }

  /**
   * Write or overwrite memory profile.
   * @param profileId profile identifier.
   * @param entries The shortcut keys within the profile are overridden.
   */
  saveProfile (profileId: string, entries: ProfileEntries): void {
    this.profiles.set(profileId, entries);
  }

  /**
   * Remove non-default profiles, and revert to the default profile as necessary.
   * @param profileId The deleted profile identifier.
   */
  deleteProfile (profileId: string): void {
    if (profileId === DEFAULT_PROFILE) {
      return;
    }
    this.profiles.delete(profileId);
    if (this.activeProfile === profileId) {
      this.activeProfile = DEFAULT_PROFILE;
    }
  }

  /** Return the list of profile identifiers stored in memory. */
  listProfiles (): string[] {
    return Array.from(this.profiles.keys());
  }

  /** Returns the identifier of the current active profile. */
  getActiveProfile (): string {
    return this.activeProfile;
  }

  /**
   * Update the profile identifier that is currently active.
   * @param profileId Target profile identifier.
   */
  setActiveProfile (profileId: string): void {
    this.activeProfile = profileId;
  }
}

/**
 * Read from localStorage and parse JSON, falling back to a default value on failure.
 * @param key Store the key.
 * @param fallback Return value when reading or parsing fails.
 */
function readJSON<T> (key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);

    if (raw === null) {
      return fallback;
    }

    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Serialize the value sequence to JSON and write it to localStorage, and return whether it was successful.
 * @param key Store the key.
 * @param value The value to be serialized.
 */
function writeJSON (key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));

    return true;
  } catch {
    return false;
  }
}

/**
 * Write the raw string value; activeProfile is not JSON, matching the getItem read path.
 * @param key Store the key.
 * @param value The string to be written.
 */
function writeRaw (key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);

    return true;
  } catch {
    return false;
  }
}

/**
 * @internal
 * Persist keyboard shortcut settings in localStorage with an in-memory fallback.
 */
export class LocalStorageKeyBindingStore implements KeyBindingStore {
  private memory: InMemoryKeyBindingStore | null = null;
  private readonly profilesKey: string;
  private readonly activeProfileKey: string;

  /**
   * Create a backend for localStorage.
   * @param profilesKey The storage key for the profile mapped.
   * @param activeProfileKey The storage key for the current profile.
   */
  constructor (profilesKey = PROFILES_KEY, activeProfileKey = ACTIVE_PROFILE_KEY) {
    this.profilesKey = profilesKey;
    this.activeProfileKey = activeProfileKey;
  }

  /** localStorage is unavailable, so fall back to the memory backend. */
  private fallback (): KeyBindingStore {
    this.memory ??= new InMemoryKeyBindingStore();

    return this.memory;
  }

  /** Read all profiles and store them on an unavailable backend. */
  loadAll (): StoredProfileMap {
    try {
      if (typeof localStorage === 'undefined') {
        return this.fallback().loadAll();
      }

      return readJSON<StoredProfileMap>(this.profilesKey, {});
    } catch {
      return this.fallback().loadAll();
    }
  }

  /**
   * Write or overwrite the profile.
   * @param profileId profile identifier.
   * @param entries The shortcut keys within the profile are overridden.
   */
  saveProfile (profileId: string, entries: ProfileEntries): void {
    this.writeProfiles(this.mergedProfiles(profileId, entries), () => {
      this.fallback().saveProfile(profileId, entries);
    });
  }

  /**
   * Remove non-default profiles, and revert to the default profile as necessary.
   * @param profileId The deleted profile identifier.
   */
  deleteProfile (profileId: string): void {
    if (profileId === DEFAULT_PROFILE) {
      return;
    }
    // Reuse `mergedProfiles` by passing an empty `entries` array to remove the item. Converge `dynamic-delete` to a single disk path.
    this.writeProfiles(this.mergedProfiles(profileId, {}), () => {
      this.fallback().deleteProfile(profileId);
    });
    if (this.getActiveProfile() === profileId) {
      this.setActiveProfile(DEFAULT_PROFILE);
    }
  }

  /**
   * Merge the current write entries, treating an empty `entries` as a deletion of the profile.
   * @param profileId This update includes the profile identifier.
   * @param entries This write will overwrite the shortcut keys.
   */
  private mergedProfiles (profileId: string, entries: ProfileEntries): StoredProfileMap {
    const all = this.loadAll();

    if (Object.keys(entries).length === 0) {

      delete all[profileId];
    } else {
      all[profileId] = entries;
    }

    return all;
  }

  /**
   * Write the entire `profiles` map to disk, falling back to a fallback callback on failure.
   * @param profiles Map the complete profile for persistence.
   * @param onFallback Handle callbacks for storage failures or unavailable states.
   */
  private writeProfiles (profiles: StoredProfileMap, onFallback: () => void): void {
    try {
      if (typeof localStorage === 'undefined' || !writeJSON(this.profilesKey, profiles)) {
        onFallback();
      }
    } catch {
      onFallback();
    }
  }

  /** Return the list of stored profile identifiers. */
  listProfiles (): string[] {
    return Object.keys(this.loadAll());
  }

  /** Returns the identifier of the current active profile. */
  getActiveProfile (): string {
    try {
      if (typeof localStorage === 'undefined') {
        return this.fallback().getActiveProfile();
      }
      const id = localStorage.getItem(this.activeProfileKey);

      return id ?? DEFAULT_PROFILE;
    } catch {
      return this.fallback().getActiveProfile();
    }
  }

  /**
   * Persist the profile identifier for the currently active profile.
   * @param profileId Target profile identifier.
   */
  setActiveProfile (profileId: string): void {
    try {
      if (typeof localStorage === 'undefined' || !writeRaw(this.activeProfileKey, profileId)) {
        this.fallback().setActiveProfile(profileId);
      }
    } catch {
      this.fallback().setActiveProfile(profileId);
    }
  }
}
