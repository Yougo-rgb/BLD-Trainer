import { useState } from "react";
import { listRecentActivity } from "../../domain/caseHistory.ts";
import type { CardDatabase } from "../../domain/models.ts";
import type { QueueEntry } from "../../domain/scheduler.ts";
import { formatSeconds } from "../format.ts";

const RECENT_LIMIT = 50;

const TYPE_LETTERS = { edges: "E", corners: "C", parity: "P" } as Record<
  string,
  string
>;

export function ActivityBox({
  database,
  activeEntries,
}: {
  database: CardDatabase;
  activeEntries: QueueEntry[];
}) {
  const [view, setView] = useState<"active" | "recent">("active");
  const recent =
    view === "recent" ? listRecentActivity(database, RECENT_LIMIT) : [];
  const active = [...activeEntries].sort((a, b) =>
    a.card.pair.localeCompare(b.card.pair),
  );

  return (
    <div className="activity">
      <div className="segmented">
        <button
          className={view === "active" ? "active" : ""}
          onClick={() => setView("active")}
        >
          Active cases ({active.length})
        </button>
        <button
          className={view === "recent" ? "active" : ""}
          onClick={() => setView("recent")}
        >
          Recent attempts
        </button>
      </div>
      <ul className="activity-list mono">
        {view === "active" &&
          active.map(({ card, mode, isMustPractice }) => (
            <li key={`${card.id}:${mode}`}>
              <span>{card.pair}</span>
              <span>{mode === "word" ? "W" : TYPE_LETTERS[card.category]}</span>
              <span>{isMustPractice ? "must" : ""}</span>
            </li>
          ))}
        {recent.map((entry) => (
          <li key={entry.key}>
            <span>{entry.caseName}</span>
            <span>{entry.type}</span>
            <span className={entry.isSuccess ? "" : "warning"}>
              {formatSeconds(entry.durationMs)} {entry.isSuccess ? "OK" : "DNF"}
            </span>
          </li>
        ))}
        {(view === "active" ? active.length : recent.length) === 0 && (
          <li>Nothing to show</li>
        )}
      </ul>
      <p className="hint">
        E edge, C corner, W word, P parity
        {view === "recent" ? ", S scramble solve" : ""}
      </p>
    </div>
  );
}
