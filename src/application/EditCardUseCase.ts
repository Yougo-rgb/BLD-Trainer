import {
  INITIAL_SCHEDULING,
  buildCardId,
  type CardCategory,
  type CardDatabase,
  type TrainingCard,
} from "../domain/models.ts";
import { recentAverageMs } from "../domain/statistics.ts";
import type { AlgorithmValidator } from "./ImportDataUseCase.ts";

export interface CardEdit {
  word: string;
  commutator: string;
  buffer: string;
}

export class EditCardUseCase {
  private readonly findAlgorithmError: AlgorithmValidator;

  constructor(findAlgorithmError: AlgorithmValidator) {
    this.findAlgorithmError = findAlgorithmError;
  }

  /** Returns a message instead of changes when the algorithm is invalid. */
  async validate(edit: CardEdit): Promise<string | undefined> {
    const algorithm = edit.commutator.trim();
    return algorithm ? this.findAlgorithmError(algorithm, "3x3x3") : undefined;
  }

  create(
    database: CardDatabase,
    category: CardCategory,
    rawPair: string,
  ): CardDatabase {
    const pair =
      category === "parity" ? rawPair.trim() : rawPair.trim().toUpperCase();
    const id = buildCardId("3x3x3", category, pair);
    if (!pair || database.cards[id]) return database;
    const word = category === "parity" ? undefined : database.wordsByPair[pair];
    const card: TrainingCard = {
      id,
      puzzle: "3x3x3",
      category,
      pair,
      attempts: [],
      scheduling: { ...INITIAL_SCHEDULING },
      ...(word ? { word } : {}),
    };
    return { ...database, cards: { ...database.cards, [id]: card } };
  }

  /** A word belongs to a letter pair, so changing it updates every non-parity card of that pair. */
  update(database: CardDatabase, cardId: string, edit: CardEdit): CardDatabase {
    const target = database.cards[cardId];
    if (!target) return database;
    const cards = { ...database.cards };
    const wordsByPair = { ...database.wordsByPair };
    const word = edit.word.trim();
    const { commutator: _commutator, buffer: _buffer, ...rest } = target;
    cards[cardId] = {
      ...rest,
      ...(edit.commutator.trim() ? { commutator: edit.commutator.trim() } : {}),
      ...(edit.buffer.trim()
        ? { buffer: edit.buffer.trim().toUpperCase() }
        : {}),
    };

    if (target.category !== "parity") {
      if (word) wordsByPair[target.pair] = word;
      else delete wordsByPair[target.pair];
      for (const card of Object.values(cards)) {
        if (
          card.puzzle !== target.puzzle ||
          card.pair !== target.pair ||
          card.category === "parity"
        )
          continue;
        const { word: _word, ...withoutWord } = card;
        cards[card.id] = word ? { ...withoutWord, word } : withoutWord;
      }
    }
    return { ...database, cards, wordsByPair };
  }

  remove(database: CardDatabase, cardId: string): CardDatabase {
    const { [cardId]: removed, ...cards } = database.cards;
    if (!removed) return database;
    const wordsByPair = { ...database.wordsByPair };
    const isPairStillUsed = Object.values(cards).some(
      (c) => c.pair === removed.pair && c.category !== "parity",
    );
    if (!isPairStillUsed) delete wordsByPair[removed.pair];
    return { ...database, cards, wordsByPair };
  }

  removeAttempt(
    database: CardDatabase,
    cardId: string,
    attemptIndex: number,
  ): CardDatabase {
    const card = database.cards[cardId];
    if (!card) return database;
    const attempts = card.attempts.filter((_, index) => index !== attemptIndex);
    // TODO: replay the remaining history to rebuild ease and interval, not only the average.
    const scheduling = {
      ...card.scheduling,
      averageTimeMs: recentAverageMs(attempts),
    };
    return {
      ...database,
      cards: { ...database.cards, [cardId]: { ...card, attempts, scheduling } },
    };
  }

  toggleMustPractice(
    database: CardDatabase,
    cardId: string,
    target: "word" | "algorithm",
  ): CardDatabase {
    const card = database.cards[cardId];
    if (!card) return database;
    const isMarked =
      target === "word"
        ? database.mustPracticeWords[card.pair] === true
        : card.isMustPractice === true;
    // A newly marked card becomes due now instead of waiting out its current interval.
    const scheduling = isMarked
      ? card.scheduling
      : { ...card.scheduling, nextReviewTimestamp: 0 };
    const cards = {
      ...database.cards,
      [cardId]: {
        ...card,
        scheduling,
        ...(target === "algorithm" ? { isMustPractice: !isMarked } : {}),
      },
    };
    const mustPracticeWords =
      target === "word"
        ? { ...database.mustPracticeWords, [card.pair]: !isMarked }
        : database.mustPracticeWords;
    return { ...database, cards, mustPracticeWords };
  }
}
