export type PuzzleType = "3x3x3" | "4x4x4" | "5x5x5";
export type CardCategory =
  "edges" | "corners" | "parity" | "floating-edges" | "4bld-wings";
export type AttemptMode = "word" | "commutator" | "parity";
export type TrainingMode = AttemptMode | "mixed";
export type Theme = "light" | "dark";

/** "solve" attempts are commutator splits taken during a full scramble solve. */
export type AttemptSource = "drill" | "solve";
export type ScrambleMode = "full" | "edges" | "corners";
export type SplitMode = "none" | "memo-execution" | "full";

export interface AttemptRecord {
  timestamp: number;
  durationMs: number;
  mode: AttemptMode;
  isSuccess: boolean;
  /** Absent means "drill", which covers all history recorded before solve splits existed. */
  source?: AttemptSource;
  solveId?: string;
}

export interface CardScheduling {
  easeFactor: number;
  intervalDays: number;
  nextReviewTimestamp: number;
  averageTimeMs: number;
}

export interface TrainingCard {
  id: string;
  puzzle: PuzzleType;
  category: CardCategory;
  pair: string;
  word?: string;
  commutator?: string;
  buffer?: string;
  isMustPractice?: boolean;
  attempts: AttemptRecord[];
  scheduling: CardScheduling;
}

export interface RawImportBackup {
  wordsRaw: string;
  commutatorsRaw: string;
  parityRaw: string;
}

export interface CommutatorSplit {
  kind: "edges" | "corners" | "parity";
  label: string;
  durationMs: number;
}

export interface SolveRecord {
  id: string;
  timestamp: number;
  scramble: string;
  scrambleMode: ScrambleMode;
  includeParity: boolean;
  splitMode: SplitMode;
  totalMs: number;
  isSuccess: boolean;
  memoMs?: number;
  executionMs?: number;
  commutatorSplits: CommutatorSplit[];
}

// TODO: introduce an explicit schema migration step before the next breaking change (cloud sync, 4BLD/5BLD).
export interface CardDatabase {
  schemaVersion: 1;
  cards: Record<string, TrainingCard>;
  wordsByPair: Record<string, string>;
  /** Words are shared by every card of a pair, so their marker is stored per pair. */
  mustPracticeWords: Record<string, boolean>;
  solves: SolveRecord[];
}

export interface LetterScheme {
  edges: string;
  corners: string;
}

export interface UserSettings {
  theme: Theme;
  cubeOrientationRotation: string;
  targetDateTimestamp: number;
  dailyTimeBudgetMinutes: number;
  show3DCube: boolean;
  slowestCardCount: number;
  rankingSize: number;
  /** Unsynced attempts that trigger the export reminder; null means never. */
  syncReminderThreshold: number | null;
  splitMode: SplitMode;
  executionOrder: "edges-first" | "corners-first";
  targetTimeMs: Record<AttemptMode, number>;
  letterScheme: LetterScheme;
}

export interface CardFilter {
  startingLetter: string;
  containedLetter: string;
  exactPair: string;
  category: CardCategory | "all";
  slowestOnly: boolean;
}

export const EMPTY_FILTER: CardFilter = {
  startingLetter: "",
  containedLetter: "",
  exactPair: "",
  category: "all",
  slowestOnly: false,
};

export const INITIAL_SCHEDULING: CardScheduling = {
  easeFactor: 2.5,
  intervalDays: 0,
  nextReviewTimestamp: 0,
  averageTimeMs: 0,
};

export function createEmptyDatabase(): CardDatabase {
  return {
    schemaVersion: 1,
    cards: {},
    wordsByPair: {},
    mustPracticeWords: {},
    solves: [],
  };
}

export function isDrillAttempt(attempt: AttemptRecord): boolean {
  return attempt.source !== "solve";
}

export function buildCardId(
  puzzle: PuzzleType,
  category: CardCategory,
  pair: string,
): string {
  return `${puzzle}:${category}:${pair}`;
}
