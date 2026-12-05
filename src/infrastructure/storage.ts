import {
  createEmptyDatabase,
  type CardDatabase,
  type RawImportBackup,
  type UserSettings,
} from "../domain/models.ts";
import { SPEFFZ_SCHEME } from "../domain/letterScheme.ts";
import { MILLISECONDS_PER_DAY } from "../domain/time.ts";
import { DEFAULT_SLOWEST_CARD_COUNT } from "../domain/scheduler.ts";

const KEYS = {
  legacyDatabase: "bld-trainer:database",
  settings: "bld-trainer:settings",
  backup: "bld-trainer:raw-imports",
} as const;

export interface SettingsRepository {
  loadSettings(): UserSettings;
  saveSettings(settings: UserSettings): void;
  loadBackup(): RawImportBackup;
  saveBackup(backup: RawImportBackup): void;
}

export interface DatabaseRepository {
  loadDatabase(): Promise<CardDatabase>;
  saveDatabase(database: CardDatabase): Promise<void>;
}

export function createDefaultSettings(now: number): UserSettings {
  return {
    theme: "light",
    cubeOrientationRotation: "",
    targetDateTimestamp: now + 60 * MILLISECONDS_PER_DAY,
    dailyTimeBudgetMinutes: 15,
    show3DCube: true,
    slowestCardCount: DEFAULT_SLOWEST_CARD_COUNT,
    splitMode: "none",
    rankingSize: 10,
    syncReminderThreshold: 50,
    executionOrder: "edges-first",
    targetTimeMs: { word: 2000, commutator: 4000, parity: 6000 },
    letterScheme: SPEFFZ_SCHEME,
  };
}

function read<T>(key: string, fallback: T): T {
  const stored = localStorage.getItem(key);
  if (stored === null) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(stored) as Partial<T>) };
  } catch {
    // Keep the unreadable value so that the next save does not destroy it.
    localStorage.setItem(`${key}:corrupted`, stored);
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export const settingsRepository: SettingsRepository = {
  loadSettings: () => read(KEYS.settings, createDefaultSettings(Date.now())),
  saveSettings: (settings) => write(KEYS.settings, settings),
  loadBackup: () =>
    read(KEYS.backup, { wordsRaw: "", commutatorsRaw: "", parityRaw: "" }),
  saveBackup: (backup) => write(KEYS.backup, backup),
};

const INDEXED_DB_NAME = "bld-trainer";
const STORE_NAME = "state";
const DATABASE_KEY = "database";

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let connection: Promise<IDBDatabase> | undefined;

function openConnection(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(INDEXED_DB_NAME, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return connection;
}

const SYNC_STATE_KEY = "sync";

async function readValue<T>(key: string): Promise<T | undefined> {
  const db = await openConnection();
  return requestResult<T | undefined>(
    db.transaction(STORE_NAME).objectStore(STORE_NAME).get(key),
  );
}

async function writeValue(key: string, value: unknown): Promise<void> {
  const db = await openConnection();
  const transaction = db.transaction(STORE_NAME, "readwrite");
  const store = transaction.objectStore(STORE_NAME);
  if (value === undefined) store.delete(key);
  else store.put(value, key);
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const syncStateRepository = {
  load: <T>() => readValue<T>(SYNC_STATE_KEY),
  save: (state: unknown) => writeValue(SYNC_STATE_KEY, state),
};

// TODO: store attempts in their own object store so that a save no longer rewrites the whole history.
// TODO: synchronise open tabs (BroadcastChannel); today the last tab to save wins.
export const indexedDbRepository: DatabaseRepository = {
  async loadDatabase() {
    const db = await openConnection();
    const stored = await requestResult<Partial<CardDatabase> | undefined>(
      db.transaction(STORE_NAME).objectStore(STORE_NAME).get(DATABASE_KEY),
    );
    if (stored) return { ...createEmptyDatabase(), ...stored };

    // First launch after V1: copy the localStorage database. The original is left in place as a fallback.
    const legacy = localStorage.getItem(KEYS.legacyDatabase);
    const migrated = legacy
      ? {
          ...createEmptyDatabase(),
          ...(JSON.parse(legacy) as Partial<CardDatabase>),
        }
      : createEmptyDatabase();
    await this.saveDatabase(migrated);
    return migrated;
  },

  saveDatabase: (database) => writeValue(DATABASE_KEY, database),
};
