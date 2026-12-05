import { useEffect, useRef, useState } from "react";
import type {
  AttemptMode,
  TrainingCard,
  TrainingMode,
} from "../../domain/models.ts";
import type { QueueEntry, DailyQuota } from "../../domain/scheduler.ts";
import {
  KeyboardInputSource,
  TouchInputSource,
  type TimerInputEvent,
} from "../../infrastructure/timerInput.ts";
import { editCard, type AppStore } from "../hooks/useAppStore.ts";
import { useTimer } from "../hooks/useTimer.ts";
import { formatSeconds } from "../format.ts";
import { CubeViewer } from "./CubeViewer.tsx";

interface TrainingPanelProps {
  store: AppStore;
  mode: TrainingMode;
  onModeChange: (mode: TrainingMode) => void;
  nextEntry: QueueEntry | undefined;
  queueSize: number;
  quota: DailyQuota;
  onAttemptFinished: (cardId: string) => void;
  onBusyChange: (isBusy: boolean) => void;
}

type Phase = "ready" | "running" | "review";

const MODES: [TrainingMode, string][] = [
  ["word", "Words"],
  ["commutator", "Commutators"],
  ["parity", "Parity"],
  ["mixed", "Mixed"],
];

const PROMPTS: Record<AttemptMode, string> = {
  word: "Recall the word",
  commutator: "Recall the commutator",
  parity: "Recall the parity algorithm",
};

function answerFor(card: TrainingCard, mode: AttemptMode): string {
  return (mode === "word" ? card.word : card.commutator) ?? "";
}

export function TrainingPanel(props: TrainingPanelProps) {
  const { store, mode, nextEntry, quota } = props;
  const { settings, record, updateSettings } = store;
  const [phase, setPhase] = useState<Phase>("ready");
  const [activeEntry, setActiveEntry] = useState<QueueEntry>();
  const [markedFailed, setMarkedFailed] = useState(false);
  const timer = useTimer();
  const area = useRef<HTMLDivElement>(null);
  const entry = phase === "ready" ? nextEntry : activeEntry;

  const { onBusyChange } = props;
  useEffect(() => {
    onBusyChange(phase !== "ready");
    return () => onBusyChange(false);
  }, [phase, onBusyChange]);

  const markerTarget = entry?.mode === "word" ? "word" : "algorithm";
  const liveCard = entry && store.database.cards[entry.card.id];
  const isMustPractice =
    markerTarget === "word"
      ? store.database.mustPracticeWords[entry?.card.pair ?? ""] === true
      : liveCard?.isMustPractice === true;
  const toggleMustPractice = () => {
    if (phase === "ready" || !activeEntry) return;
    store.updateDatabase((db) =>
      editCard.toggleMustPractice(db, activeEntry.card.id, markerTarget),
    );
  };

  const finish = (isSuccess: boolean) => {
    if (phase !== "review" || !activeEntry) return;
    record(activeEntry.card.id, {
      timestamp: Date.now(),
      durationMs: Math.round(timer.elapsedMs),
      mode: activeEntry.mode,
      isSuccess,
    });
    props.onAttemptFinished(activeEntry.card.id);
    discard();
  };

  const discard = () => {
    setPhase("ready");
    setMarkedFailed(false);
    timer.reset();
  };

  const stop = (timestamp: number, failed: boolean) => {
    timer.stop(timestamp);
    setMarkedFailed(failed);
    setPhase("review");
  };

  const handleTimerEvent = ({ kind, timestamp }: TimerInputEvent) => {
    if (phase === "ready" && kind !== "stop" && nextEntry) {
      setActiveEntry(nextEntry);
      timer.start(timestamp);
      setPhase("running");
    } else if (phase === "running" && kind !== "start") {
      stop(timestamp, false);
    } else if (phase === "review" && kind === "toggle") {
      finish(!markedFailed);
    }
  };

  const markFailed = () =>
    phase === "running" ? stop(performance.now(), true) : finish(false);
  const toggleCube = () => updateSettings({ show3DCube: !settings.show3DCube });

  const handlers = useRef({
    handleTimerEvent,
    markFailed,
    discard,
    toggleCube,
    toggleMustPractice,
  });
  handlers.current = {
    handleTimerEvent,
    markFailed,
    discard,
    toggleCube,
    toggleMustPractice,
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
      if (event.code === "KeyC") handlers.current.toggleCube();
      if (event.code === "KeyM") handlers.current.toggleMustPractice();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  const answer = entry ? answerFor(entry.card, entry.mode) : "";

  return (
    <section className="training">
      <div className="toolbar">
        <div className="segmented">
          {MODES.map(([value, label]) => (
            <button
              key={value}
              className={value === mode ? "active" : ""}
              disabled={phase !== "ready"}
              onClick={() => props.onModeChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <button onClick={toggleCube} aria-pressed={settings.show3DCube}>
          3D Cube: {settings.show3DCube ? "ON" : "OFF"}
        </button>
      </div>

      <div className="status-line">
        <span>
          {quota.completedToday} / {quota.dailyQuota} cards today
        </span>
        <span>Queue: {props.queueSize}</span>
        <span>Days left: {quota.remainingDays}</span>
      </div>
      {quota.requiredPerDay > quota.budgetCapacity && (
        <div className="warning">
          The deadline needs about {quota.requiredPerDay} cards per day; your
          time budget fits {quota.budgetCapacity}.
        </div>
      )}

      <div className="training-area" ref={area}>
        {!entry ? (
          <p>
            No cards match this mode and filter. Load demo data or import files
            in the Library tab.
          </p>
        ) : (
          <>
            {phase === "ready" ? (
              <div className="pair">Ready</div>
            ) : (
              <>
                <div className="hint">
                  {PROMPTS[entry.mode]} ({entry.card.category})
                </div>
                <div className="pair">{entry.card.pair}</div>
                <button
                  className={isMustPractice ? "active" : ""}
                  aria-pressed={isMustPractice}
                  onClick={toggleMustPractice}
                >
                  Must practice (M)
                </button>
              </>
            )}
            <div className="timer">{formatSeconds(timer.elapsedMs)}</div>
            <div className="answer">{phase === "review" ? answer : ""}</div>
            {phase === "review" && markedFailed && (
              <div className="warning">Marked as failed</div>
            )}
            <div className="hint">
              {phase === "ready" && "Press Space or tap to reveal the card"}
              {phase === "running" &&
                "Space or tap to stop. D: failed. Esc: discard."}
              {phase === "review" &&
                `Space or tap: save as ${markedFailed ? "failed" : "success"}. D: failed. Esc: discard.`}
            </div>
          </>
        )}
        {settings.show3DCube && entry?.card.commutator && phase !== "ready" && (
          <CubeViewer
            puzzle={entry.card.puzzle}
            algorithm={entry.card.commutator}
            orientationRotation={settings.cubeOrientationRotation}
            showSolution={phase === "review"}
          />
        )}
      </div>

      <div className="actions">
        <button
          disabled={phase !== "review" || markedFailed}
          onClick={() => finish(true)}
        >
          Success
        </button>
        <button disabled={phase === "ready"} onClick={markFailed}>
          DNF / Forgotten
        </button>
        <button disabled={phase === "ready"} onClick={discard}>
          Discard
        </button>
      </div>
    </section>
  );
}
