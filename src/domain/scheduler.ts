import {
  isDrillAttempt,
  type AttemptMode,
  type AttemptRecord,
  type CardFilter,
  type CardScheduling,
  type TrainingCard,
  type TrainingMode,
} from "./models.ts";
import {
  average,
  rankCardsByRecentAverage,
  recentAverageMs,
} from "./statistics.ts";
import {
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_MINUTE,
  remainingDaysUntilDeadline,
  startOfLocalDay,
} from "./time.ts";

const MINIMUM_EASE = 1.3;
const MAXIMUM_EASE = 3.0;
const LEARNING_REVIEWS_PER_CARD = 3;
const HANDLING_OVERHEAD_MS = 3000;
export const DEFAULT_SLOWEST_CARD_COUNT = 20;
const MAINTENANCE_PERIOD = 8;
const MUST_PRACTICE_PERIOD = 4;
const MUST_PRACTICE_MAXIMUM_INTERVAL_DAYS = 1;

export interface ScheduleContext {
  now: number;
  targetDateTimestamp: number;
  referenceTimeMs: number;
  isMustPractice?: boolean;
}

export interface QueueEntry {
  card: TrainingCard;
  mode: AttemptMode;
  isMustPractice: boolean;
}

export interface DailyQuota {
  completedToday: number;
  dailyQuota: number;
  requiredPerDay: number;
  budgetCapacity: number;
  remainingDays: number;
}

/** The user's own average is used once it is stricter than the configured target. */
export function calculateReferenceTimeMs(
  cards: readonly TrainingCard[],
  mode: AttemptMode,
  targetTimeMs: number,
): number {
  const userAverage = average(
    cards
      .map((card) =>
        recentAverageMs(card.attempts.filter(isDrillAttempt), mode),
      )
      .filter((time) => time > 0),
  );
  return userAverage > 0 ? Math.min(userAverage, targetTimeMs) : targetTimeMs;
}

/**
 * speedRatio = duration / reference. The ease delta is linear in (1 - speedRatio), so slower answers
 * lose more ease. Slow answers return within minutes; fast ones grow by the ease factor, capped at a
 * third of the time left so every card is seen again before the deadline.
 */
export function scheduleNextReview(
  previous: CardScheduling,
  attempt: AttemptRecord,
  attemptsIncludingCurrent: readonly AttemptRecord[],
  context: ScheduleContext,
): CardScheduling {
  const averageTimeMs = recentAverageMs(attemptsIncludingCurrent);
  const clampEase = (ease: number) =>
    Math.min(MAXIMUM_EASE, Math.max(MINIMUM_EASE, ease));
  const retryIn = (minutes: number, easeFactor: number): CardScheduling => ({
    easeFactor,
    intervalDays: 0,
    nextReviewTimestamp: context.now + minutes * MILLISECONDS_PER_MINUTE,
    averageTimeMs,
  });

  if (!attempt.isSuccess)
    return retryIn(1, clampEase(previous.easeFactor - 0.3));

  const speedRatio = attempt.durationMs / context.referenceTimeMs;
  const easeDelta = Math.min(0.15, Math.max(-0.25, (1 - speedRatio) * 0.3));
  const easeFactor = clampEase(previous.easeFactor + easeDelta);

  if (speedRatio > 2) return retryIn(3, easeFactor);
  if (speedRatio > 1.3) return retryIn(10, easeFactor);

  const growth = speedRatio > 1 ? 1.2 : easeFactor;
  const uncappedInterval =
    previous.intervalDays === 0 ? 1 : previous.intervalDays * growth;
  const daysLeft = remainingDaysUntilDeadline(
    context.now,
    context.targetDateTimestamp,
  );
  const deadlineCap = Math.max(1, Math.floor(daysLeft / 3));
  const markerCap = context.isMustPractice
    ? MUST_PRACTICE_MAXIMUM_INTERVAL_DAYS
    : deadlineCap;
  const intervalDays = Math.min(uncappedInterval, deadlineCap, markerCap);

  return {
    easeFactor,
    intervalDays,
    nextReviewTimestamp: context.now + intervalDays * MILLISECONDS_PER_DAY,
    averageTimeMs,
  };
}

/**
 * Uses the state at the start of the day so the quota does not move while the user trains.
 * required = (outstanding learning reviews + mature cards already due) / remaining days,
 * capped by how many reviews fit in the daily time budget.
 */
export function calculateDailyReviewQuota(
  cards: readonly TrainingCard[],
  now: number,
  targetDateTimestamp: number,
  dailyTimeBudgetMinutes: number,
  fallbackCardTimeMs: number,
): DailyQuota {
  const dayStart = startOfLocalDay(now);
  const remainingDays = remainingDaysUntilDeadline(now, targetDateTimestamp);
  let outstandingReviews = 0;
  let completedToday = 0;

  for (const card of cards) {
    const drills = card.attempts.filter(isDrillAttempt);
    const earlier = drills.filter((a) => a.timestamp < dayStart);
    completedToday += drills.length - earlier.length;
    const successes = earlier.filter((a) => a.isSuccess).length;
    if (successes < LEARNING_REVIEWS_PER_CARD)
      outstandingReviews += LEARNING_REVIEWS_PER_CARD - successes;
    else if (
      card.scheduling.nextReviewTimestamp <
      dayStart + MILLISECONDS_PER_DAY
    )
      outstandingReviews += 1;
  }

  const averageCardTime = average(
    cards.map((c) => c.scheduling.averageTimeMs).filter((t) => t > 0),
  );
  const timePerReview =
    (averageCardTime || fallbackCardTimeMs) + HANDLING_OVERHEAD_MS;
  const budgetCapacity = Math.floor(
    (dailyTimeBudgetMinutes * MILLISECONDS_PER_MINUTE) / timePerReview,
  );
  const requiredPerDay = Math.ceil(outstandingReviews / remainingDays);

  return {
    completedToday,
    dailyQuota: Math.min(requiredPerDay, budgetCapacity),
    requiredPerDay,
    budgetCapacity,
    remainingDays,
  };
}

export function availableModes(card: TrainingCard): AttemptMode[] {
  if (card.category === "parity") return card.commutator ? ["parity"] : [];
  const modes: AttemptMode[] = [];
  if (card.word) modes.push("word");
  if (card.commutator) modes.push("commutator");
  return modes;
}

export function filterCards(
  cards: readonly TrainingCard[],
  filter: CardFilter,
  slowestCardCount: number = DEFAULT_SLOWEST_CARD_COUNT,
): TrainingCard[] {
  const matches = cards.filter((card) => {
    const pair = card.pair.toUpperCase();
    return (
      (!filter.startingLetter ||
        pair.startsWith(filter.startingLetter.toUpperCase())) &&
      (!filter.containedLetter ||
        pair.includes(filter.containedLetter.toUpperCase())) &&
      (!filter.exactPair || pair === filter.exactPair.toUpperCase()) &&
      (filter.category === "all" || card.category === filter.category)
    );
  });
  if (!filter.slowestOnly) return matches;
  return rankCardsByRecentAverage(matches)
    .slice(0, slowestCardCount)
    .map((ranked) => ranked.card);
}

export function buildQueueEntries(
  cards: readonly TrainingCard[],
  trainingMode: TrainingMode,
  mustPracticeWords: Readonly<Record<string, boolean>> = {},
): QueueEntry[] {
  const wordEntries = new Map<string, TrainingCard[]>();
  const entries: QueueEntry[] = [];

  for (const card of cards) {
    const modes = availableModes(card);
    const drillCount = card.attempts.filter(isDrillAttempt).length;
    const mode =
      trainingMode === "mixed"
        ? modes[drillCount % modes.length]
        : trainingMode;
    if (!mode || !modes.includes(mode)) continue;
    if (mode === "word")
      wordEntries.set(card.pair, [...(wordEntries.get(card.pair) ?? []), card]);
    else
      entries.push({
        card,
        mode,
        isMustPractice: card.isMustPractice === true,
      });
  }

  // A word is shared by the edge and corner card of a pair: queue it once, on the card holding its history.
  for (const [pair, candidates] of wordEntries) {
    const wordCount = (card: TrainingCard) =>
      card.attempts.filter((a) => a.mode === "word").length;
    const card = candidates.reduce((best, next) =>
      wordCount(next) > wordCount(best) ? next : best,
    );
    entries.push({
      card,
      mode: "word",
      isMustPractice: mustPracticeWords[pair] === true,
    });
  }
  return entries;
}

function lastPracticedAt(entry: QueueEntry): number {
  return (
    entry.card.attempts.findLast(
      (a) => isDrillAttempt(a) && a.mode === entry.mode,
    )?.timestamp ?? 0
  );
}

function leastRecentlyPracticed(
  entries: readonly QueueEntry[],
  random: () => number,
): QueueEntry | undefined {
  const oldest = Math.min(...entries.map(lastPracticedAt));
  const tied = entries.filter((entry) => lastPracticedAt(entry) === oldest);
  return tied[Math.floor(random() * tied.length)];
}

/**
 * The number of drill attempts recorded so far assigns each pick to a slot:
 * - every 8th pick is maintenance: the least recently practiced entry, however fast it is, so with n
 *   entries none waits much longer than 8n picks;
 * - every 4th pick is the least recently practiced "must practice" entry;
 * - all other picks go to due reviews (most overdue first), then unseen cards, then the soonest upcoming.
 */
export function selectNextEntry(
  entries: readonly QueueEntry[],
  now: number,
  previousCardId?: string,
  random: () => number = Math.random,
): QueueEntry | undefined {
  const candidates =
    entries.length > 1
      ? entries.filter((e) => e.card.id !== previousCardId)
      : [...entries];
  const pickNumber = entries.reduce(
    (sum, e) => sum + e.card.attempts.filter(isDrillAttempt).length,
    0,
  );

  if (pickNumber % MAINTENANCE_PERIOD === MAINTENANCE_PERIOD - 1)
    return leastRecentlyPracticed(candidates, random);

  const marked = candidates.filter((e) => e.isMustPractice);
  if (marked.length > 0 && pickNumber % MUST_PRACTICE_PERIOD === 1)
    return leastRecentlyPracticed(marked, random);

  const byNextReview = (a: QueueEntry, b: QueueEntry) =>
    a.card.scheduling.nextReviewTimestamp -
    b.card.scheduling.nextReviewTimestamp;
  const isSeen = (e: QueueEntry) => e.card.attempts.some(isDrillAttempt);

  const due = candidates.filter(
    (e) => isSeen(e) && e.card.scheduling.nextReviewTimestamp <= now,
  );
  if (due.length > 0) return due.sort(byNextReview)[0];

  const unseen = candidates.filter((e) => !isSeen(e));
  if (unseen.length > 0) return unseen[Math.floor(random() * unseen.length)];

  return [...candidates].sort(byNextReview)[0];
}
