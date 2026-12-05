import { test } from "node:test";
import assert from "node:assert/strict";
import { RecordSolveUseCase } from "../src/application/RecordSolveUseCase.ts";
import {
  INITIAL_SCHEDULING,
  createEmptyDatabase,
  type SolveRecord,
  type TrainingCard,
} from "../src/domain/models.ts";
import {
  buildQueueEntries,
  filterCards,
  selectNextEntry,
} from "../src/domain/scheduler.ts";
import {
  expectedMarkCount,
  planExecutionSteps,
  summarizeSplits,
} from "../src/domain/solve.ts";
import { EMPTY_FILTER } from "../src/domain/models.ts";
import {
  listCaseHistories,
  listRecentActivity,
} from "../src/domain/caseHistory.ts";
import { rankCardsByRecentAverage } from "../src/domain/statistics.ts";

const card = (
  pair: string,
  extra: Partial<TrainingCard> = {},
): TrainingCard => ({
  id: `3x3x3:edges:${pair}`,
  puzzle: "3x3x3",
  category: "edges",
  pair,
  commutator: "[M', U2]",
  attempts: [],
  scheduling: { ...INITIAL_SCHEDULING },
  ...extra,
});

function simulate(cards: TrainingCard[], picks: number) {
  const counts = new Map<string, number>();
  let previous: string | undefined;
  for (let now = 1; now <= picks; now++) {
    const entry = selectNextEntry(
      buildQueueEntries(cards, "commutator"),
      now,
      previous,
    )!;
    previous = entry.card.id;
    counts.set(entry.card.pair, (counts.get(entry.card.pair) ?? 0) + 1);
    entry.card.attempts.push({
      timestamp: now,
      durationMs: 1000,
      mode: "commutator",
      isSuccess: true,
    });
    // "SL" is permanently due; every other card is pushed far into the future.
    entry.card.scheduling.nextReviewTimestamp = entry.card.pair.startsWith("S")
      ? 0
      : 1e12;
  }
  return counts;
}

test("mastered and unseen cards are still picked when slow cards are always due", () => {
  const cards = ["SA", "SB", "FA", "FB", "FC"].map((pair) => card(pair));
  const counts = simulate(cards, 400);
  for (const pair of ["FA", "FB", "FC"])
    assert.ok((counts.get(pair) ?? 0) >= 8, `${pair}: ${counts.get(pair)}`);
});

test("a must-practice card appears far more often than an unmarked fast card", () => {
  const cards = ["SA", "SB", "FA", "FB", "FC"].map((pair) =>
    card(pair, { isMustPractice: pair === "FA" }),
  );
  const counts = simulate(cards, 400);
  assert.ok(counts.get("FA")! >= 100);
  assert.ok(counts.get("FA")! > 3 * counts.get("FB")!);
});

test("slowest filter honours the configured count", () => {
  const cards = ["AA", "BB", "CC"].map((pair, i) =>
    card(pair, {
      attempts: [
        {
          timestamp: 1,
          durationMs: 1000 * (i + 1),
          mode: "commutator",
          isSuccess: true,
        },
      ],
    }),
  );
  assert.deepEqual(
    filterCards(cards, { ...EMPTY_FILTER, slowestOnly: true }, 2).map(
      (c) => c.pair,
    ),
    ["CC", "BB"],
  );
});

test("execution steps and splits, with parity, early stop and undone marks", () => {
  const steps = planExecutionSteps("ABCDE", "FGH", "edges-first");
  assert.deepEqual(
    steps.map((s) => `${s.kind}:${s.label}`),
    ["edges:AB", "edges:CD", "parity:EH", "corners:FG"],
  );
  assert.equal(expectedMarkCount("full", steps), 5);
  const full = summarizeSplits("full", 0, [10, 12, 15, 19, 24], steps);
  assert.equal(full.memoMs, 10);
  assert.equal(full.executionMs, 14);
  assert.deepEqual(
    full.commutatorSplits.map((s) => s.durationMs),
    [2, 3, 4, 5],
  );
  assert.deepEqual(
    summarizeSplits("full", 0, [10, 12, 20], steps).commutatorSplits.map(
      (s) => s.durationMs,
    ),
    [2],
  );
  assert.deepEqual(summarizeSplits("none", 0, [30], steps), {
    totalMs: 30,
    commutatorSplits: [],
  });
});

test("successful solve splits feed commutator cards and are removed with the solve", () => {
  const database = {
    ...createEmptyDatabase(),
    cards: { "3x3x3:edges:AB": card("AB") },
  };
  const solve: SolveRecord = {
    id: "s1",
    timestamp: 5,
    scramble: "R",
    scrambleMode: "full",
    includeParity: false,
    splitMode: "full",
    totalMs: 9000,
    isSuccess: true,
    commutatorSplits: [
      { kind: "edges", label: "AB", durationMs: 1500 },
      { kind: "edges", label: "CD", durationMs: 1 },
    ],
  };
  const useCase = new RecordSolveUseCase();
  const saved = useCase.execute(database, solve);
  assert.equal(saved.matchedSplitCount, 1);
  assert.equal(
    saved.database.cards["3x3x3:edges:AB"]!.attempts[0]!.source,
    "solve",
  );
  assert.equal(
    saved.database.cards["3x3x3:edges:AB"]!.scheduling.nextReviewTimestamp,
    0,
  );
  assert.equal(
    useCase.execute(database, { ...solve, isSuccess: false }).matchedSplitCount,
    0,
  );
  const removed = useCase.delete(saved.database, "s1");
  assert.equal(removed.cards["3x3x3:edges:AB"]!.attempts.length, 0);
  assert.equal(removed.solves.length, 0);
});

test("case histories show commutator attempts in every category that contains them", () => {
  const attempt = (
    timestamp: number,
    mode: "word" | "commutator",
    isSuccess = true,
  ) => ({ timestamp, durationMs: 1000, mode, isSuccess });
  const database = {
    ...createEmptyDatabase(),
    wordsByPair: { AB: "Abbey" },
    cards: {
      "3x3x3:edges:AB": card("AB", {
        word: "Abbey",
        attempts: [
          attempt(1, "word"),
          attempt(2, "commutator"),
          attempt(3, "commutator", false),
        ],
      }),
    },
  };
  const [edge] = listCaseHistories(database, "edges");
  assert.deepEqual(
    [edge!.successCount, edge!.attemptCount, edge!.series[0]!.points.length],
    [1, 2, 1],
  );
  const [mixed] = listCaseHistories(database, "all");
  assert.deepEqual(
    mixed!.series.map((s) => s.points.length),
    [1, 1, 0],
  );
  assert.equal(listCaseHistories(database, "word")[0]!.attemptCount, 1);
  assert.deepEqual(
    listRecentActivity(database, 2).map((e) => `${e.type}:${e.isSuccess}`),
    ["E:false", "E:true"],
  );
  const [ranked] = rankCardsByRecentAverage(
    Object.values(database.cards),
    "commutator",
  );
  assert.deepEqual([ranked!.successCount, ranked!.attemptCount], [1, 2]);
});
