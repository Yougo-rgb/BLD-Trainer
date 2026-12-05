import {
  INITIAL_SCHEDULING,
  buildCardId,
  type CardCategory,
  type CardDatabase,
  type PuzzleType,
  type RawImportBackup,
  type TrainingCard,
} from "../domain/models.ts";
import {
  parseCommutatorsFile,
  parseParityFile,
  parseWordsFile,
} from "../infrastructure/importers/importers.ts";
import type { ImportError } from "../infrastructure/importers/parseDelimited.ts";

export type ImportKind = "words" | "commutators" | "parity";

export interface ImportReport {
  kind: ImportKind;
  importedCount: number;
  errors: ImportError[];
}

export interface ImportResult {
  database: CardDatabase;
  backup: RawImportBackup;
  report: ImportReport;
}

export type AlgorithmValidator = (
  algorithm: string,
  puzzle: PuzzleType,
) => Promise<string | undefined>;

const BACKUP_FIELD: Record<ImportKind, keyof RawImportBackup> = {
  words: "wordsRaw",
  commutators: "commutatorsRaw",
  parity: "parityRaw",
};

export class ImportDataUseCase {
  private readonly findAlgorithmError: AlgorithmValidator;

  constructor(findAlgorithmError: AlgorithmValidator) {
    this.findAlgorithmError = findAlgorithmError;
  }

  async execute(
    kind: ImportKind,
    content: string,
    current: { database: CardDatabase; backup: RawImportBackup },
    puzzle: PuzzleType = "3x3x3",
  ): Promise<ImportResult> {
    const cards = { ...current.database.cards };
    const wordsByPair = { ...current.database.wordsByPair };
    const errors: ImportError[] = [];
    let importedCount = 0;

    const upsert = (
      category: CardCategory,
      pair: string,
      changes: Partial<TrainingCard>,
    ) => {
      const id = buildCardId(puzzle, category, pair);
      const existing = cards[id] ?? {
        id,
        puzzle,
        category,
        pair,
        attempts: [],
        scheduling: { ...INITIAL_SCHEDULING },
      };
      cards[id] = { ...existing, ...changes };
    };
    // A words-only import cannot know the category, so it parks the word on an "edges" card.
    const removeUnusedWordPlaceholder = (pair: string) => {
      const id = buildCardId(puzzle, "edges", pair);
      const card = cards[id];
      if (card && !card.commutator && card.attempts.length === 0)
        delete cards[id];
    };
    const wordFor = (pair: string) =>
      wordsByPair[pair] ? { word: wordsByPair[pair] } : {};

    const importAlgorithm = async (
      line: number,
      algorithm: string,
      save: () => void,
    ) => {
      const problem = await this.findAlgorithmError(algorithm, puzzle);
      if (problem)
        errors.push({
          line,
          message: `Invalid algorithm "${algorithm}": ${problem}`,
        });
      else {
        save();
        importedCount++;
      }
    };

    if (kind === "words") {
      const parsed = parseWordsFile(content);
      errors.push(...parsed.errors);
      for (const { pair, word } of parsed.rows) {
        wordsByPair[pair] = word;
        const matching = Object.values(cards).filter(
          (c) =>
            c.puzzle === puzzle && c.pair === pair && c.category !== "parity",
        );
        if (matching.length === 0) upsert("edges", pair, { word });
        else for (const card of matching) upsert(card.category, pair, { word });
        importedCount++;
      }
    } else if (kind === "commutators") {
      const parsed = parseCommutatorsFile(content);
      errors.push(...parsed.errors);
      for (const { line, pair, commutator, category, buffer } of parsed.rows) {
        await importAlgorithm(line, commutator, () => {
          if (category !== "edges") removeUnusedWordPlaceholder(pair);
          upsert(category, pair, {
            commutator,
            ...(buffer ? { buffer } : {}),
            ...(category === "parity" ? {} : wordFor(pair)),
          });
        });
      }
    } else {
      const parsed = parseParityFile(content);
      errors.push(...parsed.errors);
      for (const { line, name, algorithm } of parsed.rows) {
        await importAlgorithm(line, algorithm, () =>
          upsert("parity", name, { commutator: algorithm }),
        );
      }
    }

    return {
      database: { ...current.database, cards, wordsByPair },
      backup: { ...current.backup, [BACKUP_FIELD[kind]]: content },
      report: {
        kind,
        importedCount,
        errors: errors.sort((a, b) => a.line - b.line),
      },
    };
  }
}
