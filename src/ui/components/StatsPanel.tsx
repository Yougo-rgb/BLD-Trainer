import { useState } from "react";
import type {
  AttemptMode,
  AttemptSource,
  CardDatabase,
} from "../../domain/models.ts";
import type { AppStore } from "../hooks/useAppStore.ts";
import { CountInput } from "./CountInput.tsx";
import {
  attemptPoints,
  averagePerDay,
  calculateDeckProgress,
  rankCardsByRecentAverage,
  solvePoints,
  type RankedCard,
  type TimePoint,
} from "../../domain/statistics.ts";
import { remainingDaysUntilDeadline } from "../../domain/time.ts";
import { formatSeconds, toDateInputValue } from "../format.ts";
import { CaseGraph } from "./CaseGraph.tsx";
import { LineChart, type ChartSeries } from "./LineChart.tsx";

function Leaderboard({ title, rows }: { title: string; rows: RankedCard[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <table>
        <thead>
          <tr>
            <th>Pair</th>
            <th>Category</th>
            <th>Recent average (s)</th>
            <th>Successful drills</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ card, recentAverageMs, successCount, attemptCount }) => (
            <tr key={card.id}>
              <td>{card.pair}</td>
              <td>{card.category}</td>
              <td className="mono">{formatSeconds(recentAverageMs)}</td>
              <td className="mono">
                {successCount} / {attemptCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function dailySeries(name: string, points: TimePoint[]): ChartSeries {
  return {
    name,
    points: averagePerDay(points).map((p) => ({
      x: p.timestamp,
      valueMs: p.valueMs,
    })),
  };
}

// TODO: add date range selection, rolling averages (ao5, ao12) and success rate over time.
function GlobalGraphs({ database }: { database: CardDatabase }) {
  const [source, setSource] = useState<AttemptSource | "all">("all");
  const cards = Object.values(database.cards);
  const byCategory = (category: string) =>
    cards.filter((c) => c.category === category);
  const fullSolves = database.solves.filter((s) => s.scrambleMode === "full");

  return (
    <>
      <label>
        Commutator timings from
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as AttemptSource | "all")}
        >
          <option value="all">Drills and solve splits</option>
          <option value="drill">Drills only</option>
          <option value="solve">Solve splits only</option>
        </select>
      </label>
      <p className="hint">
        Each point is the average of one day, in seconds. DNF attempts are
        excluded.
      </p>
      <div className="graphs">
        <LineChart
          title="All words"
          series={[dailySeries("Words", attemptPoints(cards, "word"))]}
          formatX={toDateInputValue}
        />
        <LineChart
          title="All edges"
          series={[
            dailySeries(
              "Edges",
              attemptPoints(byCategory("edges"), "commutator", source),
            ),
          ]}
          formatX={toDateInputValue}
        />
        <LineChart
          title="All corners"
          series={[
            dailySeries(
              "Corners",
              attemptPoints(byCategory("corners"), "commutator", source),
            ),
          ]}
          formatX={toDateInputValue}
        />
        <LineChart
          title="Full scrambles"
          series={[
            dailySeries("Total", solvePoints(fullSolves, "totalMs")),
            dailySeries("Memo", solvePoints(fullSolves, "memoMs")),
            dailySeries("Execution", solvePoints(fullSolves, "executionMs")),
          ]}
          formatX={toDateInputValue}
        />
      </div>
    </>
  );
}

function Rankings({ store }: { store: AppStore }) {
  const { database, settings, updateSettings } = store;
  const size = settings.rankingSize;
  const [mode, setMode] = useState<AttemptMode>("commutator");
  const ranked = rankCardsByRecentAverage(Object.values(database.cards), mode);
  return (
    <>
      <CountInput
        label="Cases per table"
        value={size}
        onCommit={(rankingSize) => updateSettings({ rankingSize })}
      />
      <label>
        Times shown for
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as AttemptMode)}
        >
          <option value="word">Words</option>
          <option value="commutator">Commutators</option>
          <option value="parity">Parity</option>
        </select>
      </label>
      <div className="leaderboards">
        <Leaderboard title={`${size} slowest`} rows={ranked.slice(0, size)} />
        <Leaderboard
          title={`${size} fastest`}
          rows={ranked.slice(-size).reverse()}
        />
      </div>
    </>
  );
}

const VIEWS = [
  ["global", "Progression"],
  ["case", "Single case"],
  ["rankings", "Rankings"],
] as const;

export function StatsPanel({ store }: { store: AppStore }) {
  const { database, settings } = store;
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("global");
  const progress = calculateDeckProgress(
    Object.values(database.cards),
    settings.targetTimeMs,
  );
  const daysLeft = remainingDaysUntilDeadline(
    Date.now(),
    settings.targetDateTimestamp,
  );

  return (
    <section className="form scrollable stats">
      <p>
        Completion: {progress.seen} / {progress.total} (
        {progress.completionPercentage}%). Mastery: {progress.mastered} /{" "}
        {progress.total} ({progress.masteryPercentage}%). Days until deadline:{" "}
        {daysLeft}.
      </p>
      <progress max={100} value={progress.masteryPercentage} />
      <div className="segmented">
        {VIEWS.map(([value, label]) => (
          <button
            key={value}
            className={view === value ? "active" : ""}
            onClick={() => setView(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "global" && <GlobalGraphs database={database} />}
      {view === "case" && <CaseGraph database={database} />}
      {view === "rankings" && <Rankings store={store} />}
    </section>
  );
}
