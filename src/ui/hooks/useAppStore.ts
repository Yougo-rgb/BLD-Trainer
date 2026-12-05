import { useCallback, useEffect, useRef, useState } from "react";
import { EditCardUseCase } from "../../application/EditCardUseCase.ts";
import { ImportDataUseCase, type ImportKind, type ImportReport } from "../../application/ImportDataUseCase.ts";
import { RecordAttemptUseCase } from "../../application/RecordAttemptUseCase.ts";
import { RecordSolveUseCase } from "../../application/RecordSolveUseCase.ts";
import {
  createEmptyDatabase,
  type AttemptRecord,
  type CardDatabase,
  type SolveRecord,
  type UserSettings,
} from "../../domain/models.ts";
import { findAlgorithmError } from "../../infrastructure/algorithms.ts";
import { indexedDbRepository, settingsRepository } from "../../infrastructure/storage.ts";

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
  const latest = useRef({ database, backup });
  latest.current = { database, backup };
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
    indexedDbRepository.loadDatabase().then(
      (stored) => {
        setDatabase(stored);
        setIsLoaded(true);
      },
      () => setStorageError("Could not read the stored data. Nothing has been changed; reload to retry."),
    );
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    indexedDbRepository.saveDatabase(database).then(
      () => setStorageError(""),
      () => setStorageError("Could not save: browser storage is full or blocked. Export your data now."),
    );
  }, [database, isLoaded]);

  useEffect(() => persist(() => settingsRepository.saveSettings(settings)), [settings, persist]);
  useEffect(() => persist(() => settingsRepository.saveBackup(backup)), [backup, persist]);

  const updateSettings = useCallback(
    (changes: Partial<UserSettings>) => setSettings((current) => ({ ...current, ...changes })),
    [],
  );

  const updateDatabase = useCallback(
    (change: (current: CardDatabase) => CardDatabase) => setDatabase(change),
    [],
  );

  const record = useCallback(
    (cardId: string, attempt: AttemptRecord) =>
      setDatabase((current) => recordAttempt.execute(current, cardId, attempt, settings)),
    [settings],
  );

  const saveSolve = useCallback((solve: SolveRecord): number => {
    const result = recordSolve.execute(latest.current.database, solve);
    latest.current = { ...latest.current, database: result.database };
    setDatabase(result.database);
    return result.matchedSplitCount;
  }, []);

  const deleteSolve = useCallback(
    (solveId: string) => setDatabase((current) => recordSolve.delete(current, solveId)),
    [],
  );

  /** Imports are queued so that two quick file selections cannot overwrite each other. */
  const importFile = useCallback((kind: ImportKind, content: string): Promise<ImportReport> => {
    const run = importChain.current.then(async () => {
      const result = await importData.execute(kind, content, latest.current);
      latest.current = { database: result.database, backup: result.backup };
      setDatabase(result.database);
      setBackup(result.backup);
      return result.report;
    });
    importChain.current = run.catch(() => undefined);
    return run;
  }, []);

  const resetData = useCallback(() => {
    setDatabase(createEmptyDatabase());
    setBackup({ wordsRaw: "", commutatorsRaw: "", parityRaw: "" });
  }, []);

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
  };
}

export type AppStore = ReturnType<typeof useAppStore>;
