import { useState } from "react";
import {
  listCaseHistories,
  type CaseCategory,
} from "../../domain/caseHistory.ts";
import type { CardDatabase } from "../../domain/models.ts";
import { LineChart } from "./LineChart.tsx";

const CATEGORIES: [CaseCategory, string][] = [
  ["all", "All mixed"],
  ["word", "Words only"],
  ["edges", "Edges only"],
  ["corners", "Corners only"],
  ["parity", "Parity only"],
  ["scramble", "Scrambles"],
];

export function CaseGraph({ database }: { database: CardDatabase }) {
  const [category, setCategory] = useState<CaseCategory>("all");
  const [selectedKey, setSelectedKey] = useState("");
  const cases = listCaseHistories(database, category);
  const selected =
    cases.find((c) => c.key === selectedKey) ??
    cases.find((c) => c.attemptCount > 0) ??
    cases[0];

  return (
    <>
      <div className="selector-bar">
        <label>
          Category
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as CaseCategory);
              setSelectedKey("");
            }}
          >
            {CATEGORIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Case
          <select
            value={selected?.key ?? ""}
            disabled={!selected}
            onChange={(e) => setSelectedKey(e.target.value)}
          >
            {!selected && <option value="">No cases in this category</option>}
            {cases.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label} ({c.attemptCount})
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">The number after each case is its attempt count.</p>
      {selected && (
        <>
          <p className="mono">
            Successful: {selected.successCount} / {selected.attemptCount}
          </p>
          <LineChart
            title={`${selected.label}: seconds per successful attempt`}
            series={selected.series.map((s) => ({
              name: s.name,
              points: s.points.map((p) => ({
                x: p.order,
                valueMs: p.durationMs,
              })),
            }))}
            formatX={(x) => `#${x}`}
          />
        </>
      )}
    </>
  );
}
