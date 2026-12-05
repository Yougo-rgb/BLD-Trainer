import type {
  CommutatorSplit,
  SolveRecord,
  SplitMode,
  UserSettings,
} from "./models.ts";

export interface PlannedStep {
  kind: CommutatorSplit["kind"];
  label: string;
}

/**
 * Complete memo pairs become one commutator each. With parity both target lists have odd length, and the
 * two leftover targets are solved together by one parity algorithm.
 */
export function planExecutionSteps(
  edgeLetters: string,
  cornerLetters: string,
  executionOrder: UserSettings["executionOrder"],
): PlannedStep[] {
  const pairsOf = (letters: string, kind: "edges" | "corners"): PlannedStep[] =>
    (letters.match(/../g) ?? []).map((label) => ({ kind, label }));
  const edges = pairsOf(edgeLetters, "edges");
  const corners = pairsOf(cornerLetters, "corners");
  const leftover = [edgeLetters, cornerLetters]
    .map((l) => (l.length % 2 === 1 ? l.slice(-1) : ""))
    .join("");
  const parity: PlannedStep[] = leftover
    ? [{ kind: "parity", label: leftover }]
    : [];
  // TODO: let the user choose where parity is executed and reorder commutators before a solve.
  return executionOrder === "edges-first"
    ? [...edges, ...parity, ...corners]
    : [...corners, ...parity, ...edges];
}

export function expectedMarkCount(
  splitMode: SplitMode,
  steps: readonly PlannedStep[],
): number {
  if (splitMode === "none") return 1;
  return splitMode === "memo-execution" ? 2 : 1 + steps.length;
}

/**
 * marks are timestamps of every press after the start; the last one ends the solve. A solve stopped early
 * keeps only the commutator splits that were explicitly ended before the final press.
 */
export function summarizeSplits(
  splitMode: SplitMode,
  startedAt: number,
  marks: readonly number[],
  steps: readonly PlannedStep[],
): Pick<
  SolveRecord,
  "totalMs" | "memoMs" | "executionMs" | "commutatorSplits"
> {
  const end = marks[marks.length - 1] ?? startedAt;
  const totalMs = Math.round(end - startedAt);
  const memoEnd = marks[0];
  if (splitMode === "none" || memoEnd === undefined || marks.length < 2)
    return { totalMs, commutatorSplits: [] };

  const memoMs = Math.round(memoEnd - startedAt);
  const isComplete = marks.length === expectedMarkCount(splitMode, steps);
  const endedSteps =
    splitMode === "full"
      ? steps.slice(0, isComplete ? steps.length : marks.length - 2)
      : [];
  return {
    totalMs,
    memoMs,
    executionMs: totalMs - memoMs,
    commutatorSplits: endedSteps.map((step, index) => ({
      ...step,
      durationMs: Math.round(marks[index + 1]! - marks[index]!),
    })),
  };
}
