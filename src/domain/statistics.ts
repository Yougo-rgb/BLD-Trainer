import {
  isDrillAttempt,
  type AttemptMode,
  type AttemptRecord,
  type AttemptSource,
  type SolveRecord,
  type TrainingCard,
} from "./models.ts";
import { startOfLocalDay } from "./time.ts";

export const RECENT_ATTEMPT_WINDOW = 5;

export interface RankedCard {
  card: TrainingCard;
  recentAverageMs: number;
  successCount: number;
  attemptCount: number;
}

export function average(values: readonly number[]): number {
  return values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function recentAverageMs(
  attempts: readonly AttemptRecord[],
  mode?: AttemptMode,
): number {
  const durations = attempts
    .filter(
      (attempt) =>
        attempt.isSuccess && (mode === undefined || attempt.mode === mode),
    )
    .slice(-RECENT_ATTEMPT_WINDOW)
    .map((attempt) => attempt.durationMs);
  return average(durations);
}

export function rankCardsByRecentAverage(
  cards: readonly TrainingCard[],
  mode?: AttemptMode,
): RankedCard[] {
  return cards
    .map((card) => {
      // Solve splits are only stored for successful solves, so counting them would inflate the ratio.
      const drills = card.attempts.filter(
        (a) => isDrillAttempt(a) && (mode === undefined || a.mode === mode),
      );
      return {
        card,
        recentAverageMs: recentAverageMs(card.attempts, mode),
        successCount: drills.filter((a) => a.isSuccess).length,
        attemptCount: drills.length,
      };
    })
    .filter((ranked) => ranked.recentAverageMs > 0)
    .sort((a, b) => b.recentAverageMs - a.recentAverageMs);
}

export interface TimePoint {
  timestamp: number;
  valueMs: number;
}

export function averagePerDay(points: readonly TimePoint[]): TimePoint[] {
  const days = new Map<number, number[]>();
  for (const point of points) {
    const day = startOfLocalDay(point.timestamp);
    const values = days.get(day);
    if (values) values.push(point.valueMs);
    else days.set(day, [point.valueMs]);
  }
  return [...days]
    .sort(([a], [b]) => a - b)
    .map(([timestamp, values]) => ({ timestamp, valueMs: average(values) }));
}

export function attemptPoints(
  cards: readonly TrainingCard[],
  mode: AttemptMode,
  source: AttemptSource | "all" = "all",
): TimePoint[] {
  return cards
    .flatMap((card) => card.attempts)
    .filter(
      (a) =>
        a.isSuccess &&
        a.mode === mode &&
        (source === "all" || (a.source ?? "drill") === source),
    )
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((a) => ({ timestamp: a.timestamp, valueMs: a.durationMs }));
}

export function solvePoints(
  solves: readonly SolveRecord[],
  metric: "totalMs" | "memoMs" | "executionMs",
): TimePoint[] {
  return solves
    .filter((solve) => solve.isSuccess)
    .flatMap((solve) => {
      const valueMs = solve[metric];
      return valueMs === undefined
        ? []
        : [{ timestamp: solve.timestamp, valueMs }];
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function isCardMastered(
  card: TrainingCard,
  targetTimeMs: Record<AttemptMode, number>,
): boolean {
  const recent = card.attempts.filter(isDrillAttempt).slice(-3);
  return (
    recent.length === 3 &&
    recent.every((a) => a.isSuccess && a.durationMs <= targetTimeMs[a.mode])
  );
}

export function calculateDeckProgress(
  cards: readonly TrainingCard[],
  targetTimeMs: Record<AttemptMode, number>,
) {
  const total = cards.length;
  const seen = cards.filter((card) => card.attempts.length > 0).length;
  const mastered = cards.filter((card) =>
    isCardMastered(card, targetTimeMs),
  ).length;
  const percentage = (count: number) =>
    total === 0 ? 0 : Math.round((count / total) * 100);
  return {
    total,
    seen,
    mastered,
    completionPercentage: percentage(seen),
    masteryPercentage: percentage(mastered),
  };
}
