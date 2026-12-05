import { useCallback, useEffect, useRef, useState } from "react";
import { EditCardUseCase } from "../../application/EditCardUseCase.ts";
import {
  ImportDataUseCase,
  type ImportKind,
  type ImportReport,
} from "../../application/ImportDataUseCase.ts";
import { RecordAttemptUseCase } from "../../application/RecordAttemptUseCase.ts";
import { RecordSolveUseCase } from "../../application/RecordSolveUseCase.ts";
import type { SyncState } from "../../application/SyncUseCase.ts";
import type { Snapshot } from "../../domain/sync/snapshot.ts";
import {
  createEmptyDatabase,
  type AttemptRecord,
  type CardDatabase,
  type SolveRecord,
  type UserSettings,
} from "../../domain/models.ts";
import { findAlgorithmError } from "../../infrastructure/algorithms.ts";
import {
  indexedDbRepository,
  settingsRepository,
  syncStateRepository,
} from "../../infrastructure/storage.ts";

const importData = new ImportDataUseCase(findAlgorithmError);
const recordAttempt = new RecordAttemptUseCase();
const recordSolve = new RecordSolveUseCase();
export const editCard = new EditCardUseCase(findAlgorithmError);

export function useAppStore() {
  const [database, setDatabase] = useState(createEmptyDatabase);
  const [isLoaded, setIsLoaded] = useState(false);
  const [settings, setSettings] = useState(settingsRepository.loadSettings);
  const [backup, setBackup] = useState(settingsRepository.loadBackup);
  const [storageError, setStorageError] = useState("");
  const [syncState, setSyncState] = useState<SyncState>();
  const latest = useRef({ database, backup, settings });
  latest.current = { database, backup, settings };
  const importChain = useRef<Promise<unknown>>(Promise.resolve());

  const persist = useCallback((save: () => void) => {
    try {
      save();
    } catch {
      setStorageError("Could not save: browser storage is full or blocked.");
    }
  }, []);

  // Nothing is saved until loading succeeds, so a failed read can never overwrite stored data.
  useEffect(() => {
    Promise.all([
      indexedDbRepository.loadDatabase(),
      syncStateRepository.load<SyncState>(),
    ]).then(
      ([stored, storedSync]) => {
        setSyncState(storedSync);
        setDatabase(stored);
        setIsLoaded(true);
      },
      () =>
        setStorageError(
          "Could not read the stored data. Nothing has been changed; reload to retry.",
        ),
    );
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    indexedDbRepository.saveDatabase(database).then(
      () => setStorageError(""),
      () =>
        setStorageError(
          "Could not save: browser storage is full or blocked. Export your data now.",
        ),
    );
  }, [database, isLoaded]);

  useEffect(
    () => persist(() => settingsRepository.saveSettings(settings)),
    [settings, persist],
  );
  useEffect(
    () => persist(() => settingsRepository.saveBackup(backup)),
    [backup, persist],
  );

  const updateSettings = useCallback(
    (changes: Partial<UserSettings>) =>
      setSettings((current) => ({ ...current, ...changes })),
    [],
  );

  const updateDatabase = useCallback(
    (change: (current: CardDatabase) => CardDatabase) => setDatabase(change),
    [],
  );

  const record = useCallback(
    (cardId: string, attempt: AttemptRecord) =>
      setDatabase((current) =>
        recordAttempt.execute(current, cardId, attempt, settings),
      ),
    [settings],
  );

  const saveSolve = useCallback((solve: SolveRecord): number => {
    const result = recordSolve.execute(latest.current.database, solve);
    latest.current = { ...latest.current, database: result.database };
    setDatabase(result.database);
    return result.matchedSplitCount;
  }, []);

  const deleteSolve = useCallback(
    (solveId: string) =>
      setDatabase((current) => recordSolve.delete(current, solveId)),
    [],
  );

  /** Imports are queued so that two quick file selections cannot overwrite each other. */
  const importFile = useCallback(
    (kind: ImportKind, content: string): Promise<ImportReport> => {
      const run = importChain.current.then(async () => {
        const result = await importData.execute(kind, content, latest.current);
        latest.current = {
          ...latest.current,
          database: result.database,
          backup: result.backup,
        };
        setDatabase(result.database);
        setBackup(result.backup);
        return result.report;
      });
      importChain.current = run.catch(() => undefined);
      return run;
    },
    [],
  );

  const takeSnapshot = useCallback(
    (): Snapshot => ({
      database: latest.current.database,
      settings: latest.current.settings,
      rawImports: latest.current.backup,
    }),
    [],
  );

  const saveSyncState = useCallback(async (state: SyncState | undefined) => {
    await syncStateRepository.save(state);
    setSyncState(state);
  }, []);

  /** Persists the data before returning: a sync base must never be newer than the stored data. */
  const applySnapshot = useCallback(async (snapshot: Snapshot) => {
    await indexedDbRepository.saveDatabase(snapshot.database);
    latest.current = {
      database: snapshot.database,
      settings: snapshot.settings,
      backup: snapshot.rawImports,
    };
    setDatabase(snapshot.database);
    setSettings(snapshot.settings);
    setBackup(snapshot.rawImports);
  }, []);

  /**
   * After data is replaced wholesale the old sync base no longer describes it; keeping it would make
   * the next merge treat everything missing locally as deleted on purpose.
   */
  const forgetSyncBase = useCallback(async () => {
    const stored = await syncStateRepository.load<SyncState>();
    if (!stored) return;
    const { base: _base, ...rest } = stored;
    await saveSyncState(rest);
  }, [saveSyncState]);

  const resetData = useCallback(async () => {
    await forgetSyncBase();
    setDatabase(createEmptyDatabase());
    setBackup({ wordsRaw: "", commutatorsRaw: "", parityRaw: "" });
  }, [forgetSyncBase]);

  return {
    database,
    isLoaded,
    settings,
    backup,
    storageError,
    updateSettings,
    updateDatabase,
    record,
    saveSolve,
    deleteSolve,
    importFile,
    resetData,
    syncState,
    saveSyncState,
    forgetSyncBase,
    takeSnapshot,
    applySnapshot,
  };
}

export type AppStore = ReturnType<typeof useAppStore>;
