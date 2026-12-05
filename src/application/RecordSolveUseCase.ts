import {
  buildCardId,
  type AttemptRecord,
  type CardDatabase,
  type SolveRecord,
} from "../domain/models.ts";
import { recentAverageMs } from "../domain/statistics.ts";

const STANDARD_BUFFERS = { edges: "UF", corners: "UFR" } as const;

export interface RecordSolveResult {
  database: CardDatabase;
  matchedSplitCount: number;
}

export class RecordSolveUseCase {
  /**
   * Splits feed card statistics only for successful solves, because a DNF does not say which commutator
   * was wrong. They do not move the spaced repetition schedule.
   */
  execute(database: CardDatabase, solve: SolveRecord): RecordSolveResult {
    const cards = { ...database.cards };
    let matchedSplitCount = 0;

    // TODO: record parity splits once a parity case can be derived from the two leftover letters.
    for (const split of solve.isSuccess ? solve.commutatorSplits : []) {
      if (split.kind === "parity") continue;
      const card = cards[buildCardId("3x3x3", split.kind, split.label)];
      if (
        !card?.commutator ||
        (card.buffer && card.buffer !== STANDARD_BUFFERS[split.kind])
      )
        continue;

      const attempt: AttemptRecord = {
        timestamp: solve.timestamp,
        durationMs: split.durationMs,
        mode: "commutator",
        isSuccess: true,
        source: "solve",
        solveId: solve.id,
      };
      const attempts = [...card.attempts, attempt];
      cards[card.id] = {
        ...card,
        attempts,
        scheduling: {
          ...card.scheduling,
          averageTimeMs: recentAverageMs(attempts),
        },
      };
      matchedSplitCount++;
    }

    return {
      database: { ...database, cards, solves: [...database.solves, solve] },
      matchedSplitCount,
    };
  }

  delete(database: CardDatabase, solveId: string): CardDatabase {
    const cards = Object.fromEntries(
      Object.entries(database.cards).map(([id, card]) => {
        const attempts = card.attempts.filter((a) => a.solveId !== solveId);
        if (attempts.length === card.attempts.length) return [id, card];
        const scheduling = {
          ...card.scheduling,
          averageTimeMs: recentAverageMs(attempts),
        };
        return [id, { ...card, attempts, scheduling }];
      }),
    );
    return {
      ...database,
      cards,
      solves: database.solves.filter((solve) => solve.id !== solveId),
    };
  }
}
