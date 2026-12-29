import { Service, inject } from '@angular/core';
import * as z from 'zod';
import { Logger } from '../logging/logger';
import type { StorageKey } from './storage-keys';
import { STORAGE_SCHEMAS, type StoredValue } from './storage-schemas';

/**
 * The only door to localStorage and sessionStorage. A value is checked against
 * its STORAGE_SCHEMAS entry both ways: a wrong one is neither written nor
 * returned.
 */
@Service()
export class StorageService {
  readonly #logger = inject(Logger);

  /** `null` when nothing valid is stored under this key. */
  get<K extends StorageKey>(key: K): StoredValue<K> | null {
    try {
      const raw = this.#storageOf(key).getItem(key);
      if (raw === null) return null;

      const entry = z
        .object({ version: z.number(), data: STORAGE_SCHEMAS[key].schema })
        .safeParse(JSON.parse(raw));
      if (entry.success) return entry.data.data as StoredValue<K>;

      this.#logger.warn(`Ignored stored '${key}':`, entry.error.issues);
    } catch (error) {
      this.#logger.warn(`Failed to read '${key}':`, error);
    }
    return null;
  }

  set<K extends StorageKey>(key: K, value: StoredValue<K>): void {
    try {
      const { success, error } = STORAGE_SCHEMAS[key].schema.safeParse(value);
      if (!success) {
        this.#logger.warn(`Validation failed for '${key}':`, error.issues);
        return;
      }

      // Entries on devices have this shape and older app versions expect it.
      const entry = {
        version: 1,
        data: value,
        updatedAt: new Date().toISOString(),
      };
      this.#storageOf(key).setItem(key, JSON.stringify(entry));
    } catch (error) {
      this.#logger.warn(`Failed to write '${key}':`, error);
    }
  }

  remove(key: StorageKey): void {
    try {
      this.#storageOf(key).removeItem(key);
    } catch (error) {
      this.#logger.warn(`Failed to remove '${key}':`, error);
    }
  }

  /** Sign-out: clears what belongs to the account, keeps what belongs to the device. */
  clearAllUserData(): void {
    this.#clearUserData(() => localStorage);
    this.#clearUserData(() => sessionStorage);
  }

  #clearUserData(open: () => Storage): void {
    try {
      const storage = open();
      Object.keys(storage)
        .filter(belongsToAccount)
        .forEach((key) => storage.removeItem(key));
    } catch (error) {
      this.#logger.warn('Failed to clear user data:', error);
    }
  }

  #storageOf(key: StorageKey): Storage {
    return STORAGE_SCHEMAS[key].storage === 'session'
      ? sessionStorage
      : localStorage;
  }
}

function belongsToAccount(key: string): boolean {
  if (!key.startsWith('pulpe')) return false;
  // Page tours seen with an older app version: about the device, like the intro.
  if (key.startsWith('pulpe-tour-')) return false;
  return STORAGE_SCHEMAS[key as StorageKey]?.scope !== 'app';
}
