import { useEffect, useRef, useState } from "react";
import {
  GenerateScrambleUseCase,
  type GeneratedScramble,
} from "../../application/GenerateScrambleUseCase.ts";
import type { SplitMode, UserSettings } from "../../domain/models.ts";
import type { ScrambleMode } from "../../domain/scrambleGenerator.ts";
import {
  expectedMarkCount,
  planExecutionSteps,
  summarizeSplits,
  type PlannedStep,
} from "../../domain/solve.ts";
import { cubingScrambleSolver } from "../../infrastructure/cubeSolver.ts";
import {
  KeyboardInputSource,
  TouchInputSource,
  type TimerInputEvent,
} from "../../infrastructure/timerInput.ts";
import { formatSeconds } from "../format.ts";
import type { AppStore } from "../hooks/useAppStore.ts";
import { useTimer } from "../hooks/useTimer.ts";

const generateScramble = new GenerateScrambleUseCase(cubingScrambleSolver);
const MINIMUM_PRESS_GAP_MS = 200;

const MODES: [ScrambleMode, string][] = [
  ["full", "Full 3BLD"],
  ["edges", "Edges Only"],
  ["corners", "Corners Only"],
];

interface ScramblePanelProps {
  store: AppStore;
  scramble: GeneratedScramble | undefined;
  onScrambleChange: (scramble: GeneratedScramble | undefined) => void;
  onBusyChange: (isBusy: boolean) => void;
}

type Phase = "idle" | "running" | "review";

function runningLabel(
  splitMode: SplitMode,
  markCount: number,
  steps: readonly PlannedStep[],
): string {
  if (splitMode === "none") return "Solving";
  if (markCount === 0) return "Memorization";
  return splitMode === "memo-execution"
    ? "Execution"
    : `Commutator ${markCount} of ${steps.length}`;
}

export function ScramblePanel({
  store,
  scramble,
  onScrambleChange,
  onBusyChange,
}: ScramblePanelProps) {
  const { settings, updateSettings } = store;
  const [mode, setMode] = useState<ScrambleMode>(scramble?.mode ?? "full");
  const [includeParity, setIncludeParity] = useState(
    scramble?.includeParity ?? false,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [showMemo, setShowMemo] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [marks, setMarks] = useState<number[]>([]);
  const [markedFailed, setMarkedFailed] = useState(false);
  const startedAt = useRef(0);
  const timer = useTimer();
  const area = useRef<HTMLDivElement>(null);

  const steps = scramble
    ? planExecutionSteps(
        scramble.edgeLetters,
        scramble.cornerLetters,
        settings.executionOrder,
      )
    : [];
  const { splitMode } = settings;

  const targetable = Object.values(store.database.cards)
    .filter(
      (c) =>
        c.puzzle === "3x3x3" &&
        c.commutator &&
        (c.category === "edges" || c.category === "corners"),
    )
    .filter((c) => mode === "full" || c.category === mode)
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) || a.pair.localeCompare(b.pair),
    );
  const selected = targetable.filter((c) => selectedIds.includes(c.id));

  useEffect(() => {
    onBusyChange(phase !== "idle");
    return () => onBusyChange(false);
  }, [phase, onBusyChange]);

  const generate = async () => {
    setIsGenerating(true);
    setError("");
    setMessage("");
    onScrambleChange(undefined);
    setShowMemo(false);
    timer.reset();
    try {
      onScrambleChange(
        await generateScramble.execute(mode, includeParity, selected, settings),
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setIsGenerating(false);
    }
  };

  const discard = () => {
    setPhase("idle");
    setMarks([]);
    setMarkedFailed(false);
    timer.reset();
  };

  const finishTiming = (allMarks: number[], failed: boolean) => {
    timer.stop(allMarks[allMarks.length - 1]!);
    setMarks(allMarks);
    setMarkedFailed(failed);
    setPhase("review");
  };

  const save = (isSuccess: boolean) => {
    if (phase !== "review" || !scramble) return;
    const summary = summarizeSplits(splitMode, startedAt.current, marks, steps);
    const matched = store.saveSolve({
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      scramble: scramble.scramble,
      scrambleMode: scramble.mode,
      includeParity: scramble.includeParity,
      splitMode,
      isSuccess,
      ...summary,
    });
    const splitCount = summary.commutatorSplits.length;
    setMessage(
      `Solve saved: ${formatSeconds(summary.totalMs)}${isSuccess ? "" : " (DNF)"}.` +
        (splitCount > 0
          ? ` ${matched} of ${splitCount} splits added to commutator statistics.`
          : ""),
    );
    discard();
    onScrambleChange(undefined);
  };

  const handleTimerEvent = ({ kind, timestamp }: TimerInputEvent) => {
    if (phase === "idle" && kind !== "stop" && scramble) {
      startedAt.current = timestamp;
      setMarks([]);
      setShowMemo(false);
      timer.start(timestamp);
      setPhase("running");
    } else if (phase === "running" && kind !== "start") {
      if (
        timestamp - (marks[marks.length - 1] ?? startedAt.current) <
        MINIMUM_PRESS_GAP_MS
      )
        return;
      const next = [...marks, timestamp];
      if (next.length >= expectedMarkCount(splitMode, steps))
        finishTiming(next, false);
      else setMarks(next);
    } else if (phase === "review" && kind === "toggle") {
      save(!markedFailed);
    }
  };

  const markFailed = () => {
    if (phase === "running") finishTiming([...marks, performance.now()], true);
    else save(false);
  };
  const stopNow = (event?: { preventDefault(): void }) => {
    if (phase !== "running") return;
    event?.preventDefault();
    finishTiming([...marks, performance.now()], false);
  };
  const undoSplit = () => phase === "running" && setMarks(marks.slice(0, -1));

  const handlers = useRef({
    handleTimerEvent,
    markFailed,
    stopNow,
    undoSplit,
    discard,
  });
  handlers.current = {
    handleTimerEvent,
    markFailed,
    stopNow,
    undoSplit,
    discard,
  };

  useEffect(() => {
    const sources = [
      new KeyboardInputSource(),
      new TouchInputSource(area.current!),
    ];
    const unsubscribers = sources.map((source) =>
      source.subscribe((event) => handlers.current.handleTimerEvent(event)),
    );
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if ((event.target as Element).matches("input, textarea, select")) return;
      if (event.code === "KeyD") handlers.current.markFailed();
      if (event.code === "Escape") handlers.current.discard();
      if (event.code === "Backspace") handlers.current.undoSplit();
      if (event.code === "Enter") handlers.current.stopNow(event);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  const toggle = (id: string) =>
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  const summary =
    phase === "review"
      ? summarizeSplits(splitMode, startedAt.current, marks, steps)
      : undefined;
  const isIdle = phase === "idle";

  return (
    <section className="scramble">
      {isIdle && (
        <>
          <div className="toolbar">
            <div className="segmented">
              {MODES.map(([value, label]) => (
                <button
                  key={value}
                  className={value === mode ? "active" : ""}
                  onClick={() => setMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                disabled={mode !== "full"}
                checked={mode === "full" && includeParity}
                onChange={(e) => setIncludeParity(e.target.checked)}
              />
              Include Parity
            </label>
            <button
              className="primary"
              onClick={generate}
              disabled={isGenerating}
            >
              {isGenerating ? "Generating..." : "Generate"}
            </button>
          </div>
          <div className="toolbar">
            <select
              aria-label="Split mode"
              value={splitMode}
              onChange={(e) =>
                updateSettings({ splitMode: e.target.value as SplitMode })
              }
            >
              <option value="none">No splits</option>
              <option value="memo-execution">Memo / Execution</option>
              <option value="full">Full breakdown</option>
            </select>
            <select
              aria-label="Execution order"
              value={settings.executionOrder}
              onChange={(e) =>
                updateSettings({
                  executionOrder: e.target
                    .value as UserSettings["executionOrder"],
                })
              }
            >
              <option value="edges-first">Edges first</option>
              <option value="corners-first">Corners first</option>
            </select>
          </div>
        </>
      )}

      <div
        className={`scramble-area ${phase === "running" ? "timing" : ""}`}
        ref={area}
      >
        {phase !== "running" && (
          <div className="scramble-text">
            {scramble?.scramble ?? "No scramble yet"}
          </div>
        )}
        {isIdle && (
          <p className="hint">
            Scramble with White on top and Green in front. Buffers: UF (edges),
            UFR (corners).
          </p>
        )}
        {error && <div className="warning">{error}</div>}
        {message && <div>{message}</div>}
        {phase === "running" && (
          <div className="split-label">
            {runningLabel(splitMode, marks.length, steps)}
          </div>
        )}
        <div className="timer">{formatSeconds(timer.elapsedMs)}</div>
        <p className="hint">
          {isIdle && scramble && "Press Space or tap to start"}
          {phase === "running" &&
            "Space or tap: next. Enter: stop. Backspace: undo split. D: DNF. Esc: discard."}
          {phase === "review" &&
            `Space or tap: save as ${markedFailed ? "DNF" : "success"}. D: DNF. Esc: discard.`}
        </p>
        {summary?.memoMs !== undefined && (
          <div className="mono">
            Memo {formatSeconds(summary.memoMs)} / Execution{" "}
            {formatSeconds(summary.executionMs ?? 0)}
          </div>
        )}
        {summary && summary.commutatorSplits.length > 0 && (
          <ol className="splits mono">
            {summary.commutatorSplits.map((split, index) => (
              <li key={index}>
                {split.kind} {split.label}: {formatSeconds(split.durationMs)}
              </li>
            ))}
          </ol>
        )}
        {isIdle && scramble && (
          <button onClick={() => setShowMemo(!showMemo)}>
            {showMemo ? "Hide memo" : "Show memo"}
          </button>
        )}
        {isIdle && scramble && showMemo && (
          <dl className="memo">
            <dt>Edges</dt>
            <dd>{scramble.edgeMemo || "solved"}</dd>
            <dt>Corners</dt>
            <dd>{scramble.cornerMemo || "solved"}</dd>
          </dl>
        )}
      </div>

      {isIdle ? (
        <>
          <div className="toolbar">
            <span>Target pairs: {selected.length} selected</span>
            <button onClick={() => setSelectedIds([])}>Clear</button>
          </div>
          <div className="pair-grid">
            {targetable.map((card) => (
              <button
                key={card.id}
                className={selectedIds.includes(card.id) ? "active" : ""}
                onClick={() => toggle(card.id)}
              >
                {card.pair}{" "}
                <small>{card.category === "edges" ? "E" : "C"}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="actions">
          {phase === "running" ? (
            <button onClick={() => stopNow()}>Stop</button>
          ) : (
            <button disabled={markedFailed} onClick={() => save(true)}>
              Success
            </button>
          )}
          <button onClick={markFailed}>DNF</button>
          <button onClick={discard}>Discard</button>
        </div>
      )}
    </section>
  );
}
