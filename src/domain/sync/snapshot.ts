import type {
  AttemptRecord,
  CardDatabase,
  RawImportBackup,
  UserSettings,
} from "../models.ts";

export interface Snapshot {
  database: CardDatabase;
  settings: UserSettings;
  rawImports: RawImportBackup;
}

/** Preferences that belong to one device and are never synchronised. */
export const DEVICE_ONLY_SETTINGS = ["theme", "show3DCube"] as const;

export function attemptKey(attempt: AttemptRecord): string {
  const {
    timestamp,
    mode,
    durationMs,
    isSuccess,
    source = "drill",
    solveId = "",
  } = attempt;
  return [timestamp, mode, durationMs, isSuccess, source, solveId].join("|");
}

/** JSON with sorted keys, so equality does not depend on property insertion order. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : entry,
  );
}

function comparable({ database, settings, rawImports }: Snapshot): string {
  const synced: Record<string, unknown> = { ...settings };
  for (const key of DEVICE_ONLY_SETTINGS) delete synced[key];
  const cards = Object.fromEntries(
    Object.entries(database.cards).map(([id, card]) => [
      id,
      {
        ...card,
        isMustPractice: card.isMustPractice === true,
        attempts: card.attempts.map(attemptKey).sort(),
      },
    ]),
  );
  const mustPracticeWords = Object.keys(database.mustPracticeWords)
    .filter((p) => database.mustPracticeWords[p])
    .sort();
  const solves = database.solves.map((solve) => solve.id).sort();
  return canonicalJson({
    cards,
    words: database.wordsByPair,
    mustPracticeWords,
    solves,
    synced,
    rawImports,
  });
}

export function areSnapshotsEqual(a: Snapshot, b: Snapshot): boolean {
  return comparable(a) === comparable(b);
}

export function isSnapshotEmpty({ database }: Snapshot): boolean {
  return (
    Object.keys(database.cards).length === 0 && database.solves.length === 0
  );
}

function recordKeys({ database }: Snapshot): Set<string> {
  return new Set([
    ...Object.values(database.cards).flatMap((card) => [
      `card:${card.id}`,
      ...card.attempts.map((a) => `attempt:${card.id}:${attemptKey(a)}`),
    ]),
    ...database.solves.map((solve) => `solve:${solve.id}`),
  ]);
}

/** Number of cards, attempts and solves present in "before" and missing from "after". */
export function countRemovedRecords(before: Snapshot, after: Snapshot): number {
  const remaining = recordKeys(after);
  return [...recordKeys(before)].filter((key) => !remaining.has(key)).length;
}

/** Drill attempts and solves not contained in the last synchronised snapshot. */
export function countUnsyncedActivity(
  local: CardDatabase,
  base: CardDatabase | undefined,
): number {
  const activity = (database: CardDatabase) => [
    ...Object.values(database.cards).flatMap((card) =>
      card.attempts
        .filter((a) => a.source !== "solve")
        .map((a) => `${card.id}:${attemptKey(a)}`),
    ),
    ...database.solves.map((solve) => solve.id),
  ];
  const synced = new Set(base ? activity(base) : []);
  return activity(local).filter((key) => !synced.has(key)).length;
}
