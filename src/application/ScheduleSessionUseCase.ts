import type {
  CardDatabase,
  CardFilter,
  TrainingMode,
  UserSettings,
} from "../domain/models.ts";
import {
  buildQueueEntries,
  calculateDailyReviewQuota,
  filterCards,
  selectNextEntry,
  type DailyQuota,
  type QueueEntry,
} from "../domain/scheduler.ts";

export interface SessionPlan {
  next: QueueEntry | undefined;
  queueSize: number;
  quota: DailyQuota;
}

export class ScheduleSessionUseCase {
  execute(
    database: CardDatabase,
    settings: UserSettings,
    mode: TrainingMode,
    filter: CardFilter,
    now: number,
    previousCardId?: string,
  ): SessionPlan {
    const allCards = Object.values(database.cards);
    const filtered = filterCards(allCards, filter, settings.slowestCardCount);
    const entries = buildQueueEntries(
      filtered,
      mode,
      database.mustPracticeWords,
    );
    return {
      next: selectNextEntry(entries, now, previousCardId),
      queueSize: entries.length,
      quota: calculateDailyReviewQuota(
        allCards,
        now,
        settings.targetDateTimestamp,
        settings.dailyTimeBudgetMinutes,
        settings.targetTimeMs.commutator,
      ),
    };
  }
}
