import {
  isDrillAttempt,
  type CardDatabase,
  type SolveRecord,
  type TrainingCard,
} from "./models.ts";

export type CaseCategory =
  "all" | "word" | "edges" | "corners" | "parity" | "scramble";

export interface CasePoint {
  order: number;
  durationMs: number;
}

export interface CaseSeries {
  name: string;
  points: CasePoint[];
}

export interface CaseHistory {
  key: string;
  label: string;
  successCount: number;
  attemptCount: number;
  series: CaseSeries[];
}

export type ActivityType = "E" | "C" | "W" | "P" | "S";

export interface ActivityEntry {
  key: string;
  caseName: string;
  type: ActivityType;
  timestamp: number;
  durationMs: number;
  isSuccess: boolean;
}

interface Timing {
  series: string;
  timestamp: number;
  durationMs: number;
  isSuccess: boolean;
}

const POINT_LIMIT = 300;

const SCRAMBLE_CASES: [string, string, (solve: SolveRecord) => boolean][] = [
  [
    "full",
    "Full 3BLD, no parity",
    (s) => s.scrambleMode === "full" && !s.includeParity,
  ],
  [
    "full-parity",
    "Full 3BLD, parity",
    (s) => s.scrambleMode === "full" && s.includeParity,
  ],
  ["edges", "Edges only", (s) => s.scrambleMode === "edges"],
  ["corners", "Corners only", (s) => s.scrambleMode === "corners"],
];

/** Points are ordered by attempt rather than date so that one busy session stays readable. */
function buildHistory(
  key: string,
  label: string,
  seriesNames: string[],
  timings: Timing[],
): CaseHistory {
  const successes = timings
    .filter((t) => t.isSuccess)
    .sort((a, b) => a.timestamp - b.timestamp);
  const attemptKeys = (list: Timing[]) =>
    new Set(list.map((t) => t.timestamp)).size;
  const plotted = successes.slice(-POINT_LIMIT);
  const orderOf = new Map(
    [...new Set(plotted.map((t) => t.timestamp))].map((timestamp, i) => [
      timestamp,
      i + 1,
    ]),
  );
  return {
    key,
    label,
    successCount: attemptKeys(successes),
    attemptCount: attemptKeys(timings),
    series: seriesNames.map((name) => ({
      name,
      points: plotted
        .filter((t) => t.series === name)
        .map((t) => ({
          order: orderOf.get(t.timestamp)!,
          durationMs: t.durationMs,
        })),
    })),
  };
}

function wordTimings(cards: readonly TrainingCard[], series: string): Timing[] {
  return cards.flatMap((c) =>
    c.attempts.filter((a) => a.mode === "word").map((a) => ({ ...a, series })),
  );
}

function algorithmTimings(
  card: TrainingCard,
  drillName: string,
  solveName: string,
): Timing[] {
  return card.attempts
    .filter((a) => a.mode !== "word")
    .map((a) => ({ ...a, series: isDrillAttempt(a) ? drillName : solveName }));
}

function scrambleHistories(solves: readonly SolveRecord[]): CaseHistory[] {
  return SCRAMBLE_CASES.map(([key, label, matches]) => {
    const timings = solves.filter(matches).flatMap((solve) =>
      (
        [
          ["Total", solve.totalMs],
          ["Memo", solve.memoMs],
          ["Execution", solve.executionMs],
        ] as const
      ).flatMap(([series, durationMs]) =>
        durationMs === undefined
          ? []
          : [
              {
                series,
                durationMs,
                timestamp: solve.timestamp,
                isSuccess: solve.isSuccess,
              },
            ],
      ),
    );
    return buildHistory(key, label, ["Total", "Memo", "Execution"], timings);
  });
}

export function listCaseHistories(
  database: CardDatabase,
  category: CaseCategory,
): CaseHistory[] {
  if (category === "scramble") return scrambleHistories(database.solves);

  const cards = Object.values(database.cards).sort((a, b) =>
    a.pair.localeCompare(b.pair),
  );
  const letterCards = cards.filter((c) => c.category !== "parity");
  const pairs = [...new Set(letterCards.map((c) => c.pair))];
  const cardsOfPair = (pair: string) =>
    letterCards.filter((c) => c.pair === pair);
  const withWord = (pair: string) =>
    database.wordsByPair[pair]
      ? `${pair} - ${database.wordsByPair[pair]}`
      : pair;
  const parity = cards
    .filter((c) => c.category === "parity")
    .map((c) =>
      buildHistory(
        c.id,
        c.pair,
        ["Parity"],
        algorithmTimings(c, "Parity", "Parity"),
      ),
    );

  if (category === "parity") return parity;
  if (category === "word") {
    return pairs
      .filter(
        (pair) =>
          database.wordsByPair[pair] ||
          wordTimings(cardsOfPair(pair), "Word").length > 0,
      )
      .map((pair) =>
        buildHistory(
          pair,
          withWord(pair),
          ["Word"],
          wordTimings(cardsOfPair(pair), "Word"),
        ),
      );
  }
  if (category === "all") {
    const letterCases = pairs.map((pair) => {
      const own = cardsOfPair(pair);
      const comms = (kind: string, name: string) =>
        own
          .filter((c) => c.category === kind)
          .flatMap((c) => algorithmTimings(c, name, name));
      return buildHistory(
        pair,
        withWord(pair),
        ["Word", "Edge comm", "Corner comm"],
        [
          ...wordTimings(own, "Word"),
          ...comms("edges", "Edge comm"),
          ...comms("corners", "Corner comm"),
        ],
      );
    });
    return [...letterCases, ...parity];
  }
  return cards
    .filter(
      (c) =>
        c.category === category &&
        (c.commutator || c.attempts.some((a) => a.mode !== "word")),
    )
    .map((c) =>
      buildHistory(
        c.id,
        c.pair,
        ["Drill", "Solve split"],
        algorithmTimings(c, "Drill", "Solve split"),
      ),
    );
}

/** Newest first. Solve splits are left out because the solve they belong to is listed. */
export function listRecentActivity(
  database: CardDatabase,
  limit: number,
): ActivityEntry[] {
  const drills: ActivityEntry[] = Object.values(database.cards).flatMap(
    (card) =>
      card.attempts.filter(isDrillAttempt).map((a, index) => ({
        key: `${card.id}:${index}`,
        caseName: card.pair,
        type:
          a.mode === "word"
            ? "W"
            : a.mode === "parity"
              ? "P"
              : card.category === "corners"
                ? "C"
                : "E",
        timestamp: a.timestamp,
        durationMs: a.durationMs,
        isSuccess: a.isSuccess,
      })),
  );
  const solves: ActivityEntry[] = database.solves.map((s) => ({
    key: s.id,
    caseName: `${s.scrambleMode}${s.includeParity ? " parity" : ""}`,
    type: "S",
    timestamp: s.timestamp,
    durationMs: s.totalMs,
    isSuccess: s.isSuccess,
  }));
  return [...drills, ...solves]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, limit);
}
