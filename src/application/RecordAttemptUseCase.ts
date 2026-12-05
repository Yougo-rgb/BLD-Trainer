import type {
  AttemptRecord,
  CardDatabase,
  UserSettings,
} from "../domain/models.ts";
import {
  calculateReferenceTimeMs,
  scheduleNextReview,
} from "../domain/scheduler.ts";

export class RecordAttemptUseCase {
  execute(
    database: CardDatabase,
    cardId: string,
    attempt: AttemptRecord,
    settings: UserSettings,
  ): CardDatabase {
    const card = database.cards[cardId];
    if (!card) return database;

    const attempts = [...card.attempts, attempt];
    const scheduling = scheduleNextReview(card.scheduling, attempt, attempts, {
      now: attempt.timestamp,
      targetDateTimestamp: settings.targetDateTimestamp,
      isMustPractice:
        attempt.mode === "word"
          ? database.mustPracticeWords[card.pair] === true
          : card.isMustPractice === true,
      referenceTimeMs: calculateReferenceTimeMs(
        Object.values(database.cards),
        attempt.mode,
        settings.targetTimeMs[attempt.mode],
      ),
    });
    return {
      ...database,
      cards: { ...database.cards, [cardId]: { ...card, attempts, scheduling } },
    };
  }
}
