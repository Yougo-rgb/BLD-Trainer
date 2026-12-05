import {
  isDrillAttempt,
  type CardDatabase,
  type TrainingCard,
} from "../models.ts";
import { recentAverageMs } from "../statistics.ts";
import {
  DEVICE_ONLY_SETTINGS,
  attemptKey,
  canonicalJson,
  type Snapshot,
} from "./snapshot.ts";

export type ConflictSide = "local" | "remote";

export interface MergeConflict {
  label: string;
  localValue: string;
  remoteValue: string;
}

export interface MergeResult {
  merged: Snapshot;
  conflicts: MergeConflict[];
}

type Resolve = <T>(
  label: string,
  local: T,
  remote: T,
  base: T | undefined,
) => T;

const isSame = (a: unknown, b: unknown) =>
  canonicalJson(a) === canonicalJson(b);
const describe = (value: unknown) =>
  value === undefined || value === ""
    ? "(empty)"
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

/** Set merge: an item missing on one side was deleted there only if the common base contained it. */
function mergeItems<T>(
  local: T[],
  remote: T[],
  base: T[] | undefined,
  key: (item: T) => string,
): T[] {
  const localKeys = new Set(local.map(key));
  const remoteKeys = new Set(remote.map(key));
  const baseKeys = new Set(base?.map(key));
  const union = new Map([...remote, ...local].map((item) => [key(item), item]));
  return [...union]
    .filter(
      ([id]) => (localKeys.has(id) && remoteKeys.has(id)) || !baseKeys.has(id),
    )
    .map(([, item]) => item);
}

function mergeRecord<T>(
  label: string,
  local: Record<string, T>,
  remote: Record<string, T>,
  base: Record<string, T> | undefined,
  resolve: Resolve,
): Record<string, T> {
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  return Object.fromEntries(
    [...keys].flatMap((key) => {
      const value = resolve(
        `${label} ${key}`,
        local[key],
        remote[key],
        base?.[key],
      );
      return value === undefined ? [] : [[key, value]];
    }),
  );
}

function lastDrillAt(card: TrainingCard): number {
  return card.attempts.reduce(
    (latest, a) => (isDrillAttempt(a) ? Math.max(latest, a.timestamp) : latest),
    0,
  );
}

function mergeCard(
  local: TrainingCard,
  remote: TrainingCard,
  base: TrainingCard | undefined,
  resolve: Resolve,
): TrainingCard {
  const name = `${local.pair} (${local.category})`;
  const attempts = mergeItems(
    local.attempts,
    remote.attempts,
    base?.attempts,
    attemptKey,
  ).sort((a, b) => a.timestamp - b.timestamp);
  const commutator = resolve(
    `${name} algorithm`,
    local.commutator,
    remote.commutator,
    base?.commutator,
  );
  const buffer = resolve(
    `${name} buffer`,
    local.buffer,
    remote.buffer,
    base?.buffer,
  );
  const isMustPractice = resolve(
    `${name} must practice`,
    local.isMustPractice === true,
    remote.isMustPractice === true,
    base && base.isMustPractice === true,
  );

  // The schedule follows the device that drilled this card last, or else the side that changed it.
  const difference = lastDrillAt(local) - lastDrillAt(remote);
  const isRemoteSchedule =
    difference < 0 ||
    (difference === 0 &&
      base !== undefined &&
      isSame(local.scheduling, base.scheduling));
  const scheduling = (isRemoteSchedule ? remote : local).scheduling;

  const {
    commutator: _commutator,
    buffer: _buffer,
    isMustPractice: _marker,
    ...rest
  } = local;
  return {
    ...rest,
    ...(commutator === undefined ? {} : { commutator }),
    ...(buffer === undefined ? {} : { buffer }),
    ...(isMustPractice ? { isMustPractice } : {}),
    attempts,
    scheduling:
      attempts.length > 0
        ? { ...scheduling, averageTimeMs: recentAverageMs(attempts) }
        : scheduling,
  };
}

function mergeDatabases(
  local: CardDatabase,
  remote: CardDatabase,
  base: CardDatabase | undefined,
  resolve: Resolve,
): CardDatabase {
  const wordsByPair = mergeRecord(
    "Word",
    local.wordsByPair,
    remote.wordsByPair,
    base?.wordsByPair,
    resolve,
  );
  const markers = (database: CardDatabase) =>
    Object.fromEntries(
      Object.entries(database.mustPracticeWords).filter(
        ([, isMarked]) => isMarked,
      ),
    );
  const mustPracticeWords = mergeItems(
    Object.keys(markers(local)),
    Object.keys(markers(remote)),
    base && Object.keys(markers(base)),
    (pair) => pair,
  );

  const cards: Record<string, TrainingCard> = {};
  for (const id of new Set([
    ...Object.keys(local.cards),
    ...Object.keys(remote.cards),
  ])) {
    const mine = local.cards[id];
    const theirs = remote.cards[id];
    const ancestor = base?.cards[id];
    const survivor = mine ?? theirs!;
    // A card deleted on one device stays deleted only if the other device did not touch it since.
    if ((!mine || !theirs) && ancestor && isSame(survivor, ancestor)) continue;
    const card =
      mine && theirs ? mergeCard(mine, theirs, ancestor, resolve) : survivor;
    const { word: _word, ...withoutWord } = card;
    const word =
      card.category === "parity" ? undefined : wordsByPair[card.pair];
    cards[id] = word ? { ...withoutWord, word } : withoutWord;
  }

  return {
    schemaVersion: 1,
    cards,
    wordsByPair,
    mustPracticeWords: Object.fromEntries(
      mustPracticeWords.map((pair) => [pair, true]),
    ),
    solves: mergeItems(
      local.solves,
      remote.solves,
      base?.solves,
      (s) => s.id,
    ).sort((a, b) => a.timestamp - b.timestamp),
  };
}

/**
 * Three-way merge against the last synchronised snapshot. History is combined. A single-valued field
 * changed on both sides is a conflict and takes the preferred side. Without a base nothing is deleted.
 */
export function mergeSnapshots(
  local: Snapshot,
  remote: Snapshot,
  base: Snapshot | undefined,
  preferred: ConflictSide,
): MergeResult {
  const conflicts: MergeConflict[] = [];
  const resolve: Resolve = (label, mine, theirs, ancestor) => {
    if (isSame(mine, theirs)) return mine;
    if (base && isSame(mine, ancestor)) return theirs;
    if (base && isSame(theirs, ancestor)) return mine;
    if (ancestor === undefined && mine === undefined) return theirs;
    if (ancestor === undefined && theirs === undefined) return mine;
    conflicts.push({
      label,
      localValue: describe(mine),
      remoteValue: describe(theirs),
    });
    return preferred === "local" ? mine : theirs;
  };

  const settings: Record<string, unknown> = { ...local.settings };
  const remoteSettings: Record<string, unknown> = { ...remote.settings };
  const baseSettings: Record<string, unknown> | undefined = base && {
    ...base.settings,
  };
  for (const key of Object.keys(settings)) {
    if ((DEVICE_ONLY_SETTINGS as readonly string[]).includes(key)) continue;
    settings[key] = resolve(
      `Setting ${key}`,
      settings[key],
      remoteSettings[key],
      baseSettings?.[key],
    );
  }

  const rawImport = (key: keyof Snapshot["rawImports"]) => {
    const mine = local.rawImports[key];
    const theirs = remote.rawImports[key];
    if (base && mine === base.rawImports[key]) return theirs;
    return mine || theirs;
  };

  return {
    merged: {
      database: mergeDatabases(
        local.database,
        remote.database,
        base?.database,
        resolve,
      ),
      settings: settings as unknown as Snapshot["settings"],
      rawImports: {
        wordsRaw: rawImport("wordsRaw"),
        commutatorsRaw: rawImport("commutatorsRaw"),
        parityRaw: rawImport("parityRaw"),
      },
    },
    conflicts,
  };
}

export function keepDeviceSettings(
  incoming: Snapshot,
  local: Snapshot,
): Snapshot {
  const settings = {
    ...incoming.settings,
    theme: local.settings.theme,
    show3DCube: local.settings.show3DCube,
  };
  return { ...incoming, settings };
}
