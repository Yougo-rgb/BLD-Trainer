import type { ReactNode } from "react";
import { EMPTY_FILTER, type CardFilter } from "../../domain/models.ts";

interface FilterPanelProps {
  filter: CardFilter;
  onChange: (filter: CardFilter) => void;
  matchCount: number;
  slowestCardCount: number;
  children: ReactNode;
}

export function FilterPanel({
  filter,
  onChange,
  matchCount,
  slowestCardCount,
  children,
}: FilterPanelProps) {
  const update = (changes: Partial<CardFilter>) =>
    onChange({ ...filter, ...changes });

  return (
    <section className="form filters">
      <h2>Filters</h2>
      <label>
        Starting letter
        <input
          maxLength={1}
          value={filter.startingLetter}
          onChange={(e) => update({ startingLetter: e.target.value })}
        />
      </label>
      <label>
        Contains letter
        <input
          maxLength={1}
          value={filter.containedLetter}
          onChange={(e) => update({ containedLetter: e.target.value })}
        />
      </label>
      <label>
        Exact pair or name
        <input
          value={filter.exactPair}
          onChange={(e) => update({ exactPair: e.target.value })}
        />
      </label>
      <label>
        Category
        <select
          value={filter.category}
          onChange={(e) =>
            update({ category: e.target.value as CardFilter["category"] })
          }
        >
          <option value="all">All</option>
          <option value="edges">Edges</option>
          <option value="corners">Corners</option>
          <option value="parity">Parity</option>
        </select>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={filter.slowestOnly}
          onChange={(e) => update({ slowestOnly: e.target.checked })}
        />
        Slowest cards only ({slowestCardCount})
      </label>
      <p className="hint">Matching cards: {matchCount}</p>
      <button onClick={() => onChange(EMPTY_FILTER)}>Clear filters</button>
      {children}
    </section>
  );
}
