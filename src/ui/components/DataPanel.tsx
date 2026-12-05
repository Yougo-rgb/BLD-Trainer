import { useState } from "react";
import type { CardCategory, TrainingCard } from "../../domain/models.ts";
import { recentAverageMs } from "../../domain/statistics.ts";
import { formatSeconds } from "../format.ts";
import { editCard, type AppStore } from "../hooks/useAppStore.ts";

const CATEGORIES: CardCategory[] = ["edges", "corners", "parity"];
const ATTEMPTS_PER_PAGE = 20;
const SOLVES_SHOWN = 200;

function CardEditor({
  store,
  card,
  onClose,
}: {
  store: AppStore;
  card: TrainingCard;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({
    word: card.word ?? "",
    commutator: card.commutator ?? "",
    buffer: card.buffer ?? "",
  });
  const [status, setStatus] = useState("");
  const [visibleCount, setVisibleCount] = useState(ATTEMPTS_PER_PAGE);
  const isParity = card.category === "parity";

  const save = async () => {
    const problem = await editCard.validate(draft);
    if (problem) return setStatus(`Invalid algorithm: ${problem}`);
    store.updateDatabase((db) => editCard.update(db, card.id, draft));
    setStatus("Saved");
  };

  const attempts = card.attempts
    .map((attempt, index) => ({ attempt, index }))
    .reverse();

  return (
    <fieldset className="editor">
      <legend>
        {card.pair} ({card.category})
      </legend>
      {!isParity && (
        <label>
          Word
          <input
            value={draft.word}
            onChange={(e) => setDraft({ ...draft, word: e.target.value })}
          />
        </label>
      )}
      <label>
        {isParity ? "Algorithm" : "Commutator"}
        <input
          className="mono"
          value={draft.commutator}
          onChange={(e) => setDraft({ ...draft, commutator: e.target.value })}
        />
      </label>
      {!isParity && (
        <label>
          Buffer
          <input
            value={draft.buffer}
            onChange={(e) => setDraft({ ...draft, buffer: e.target.value })}
          />
        </label>
      )}
      <div className="row">
        <button className="primary" onClick={save}>
          Save
        </button>
        <button onClick={onClose}>Close</button>
        <button
          onClick={() => {
            if (!window.confirm(`Delete ${card.pair} and its history?`)) return;
            store.updateDatabase((db) => editCard.remove(db, card.id));
            onClose();
          }}
        >
          Delete card
        </button>
        <span role="status">{status}</span>
      </div>
      <p className="hint">Attempts: {card.attempts.length}</p>
      <ul className="attempts mono">
        {attempts.slice(0, visibleCount).map(({ attempt, index }) => (
          <li key={index}>
            <span>
              {new Date(attempt.timestamp).toLocaleString("en-GB")} |{" "}
              {attempt.mode} | {attempt.source ?? "drill"} |{" "}
              {formatSeconds(attempt.durationMs)}
              {attempt.isSuccess ? "" : " DNF"}
            </span>
            <button
              onClick={() =>
                store.updateDatabase((db) =>
                  editCard.removeAttempt(db, card.id, index),
                )
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {attempts.length > visibleCount && (
        <button
          onClick={() => setVisibleCount(visibleCount + ATTEMPTS_PER_PAGE)}
        >
          Show more
        </button>
      )}
    </fieldset>
  );
}

function CardTable({ store }: { store: AppStore }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CardCategory | "all">("all");
  const [selectedId, setSelectedId] = useState("");
  const [newPair, setNewPair] = useState("");
  const [newCategory, setNewCategory] = useState<CardCategory>("edges");
  const { database } = store;
  const query = search.toLowerCase();

  const cards = Object.values(database.cards)
    .filter((c) => category === "all" || c.category === category)
    .filter(
      (c) =>
        !query ||
        [c.pair, c.word ?? "", c.commutator ?? ""].some((v) =>
          v.toLowerCase().includes(query),
        ),
    )
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) || a.pair.localeCompare(b.pair),
    );
  const selected = database.cards[selectedId];

  const marker = (
    card: TrainingCard,
    target: "word" | "algorithm",
    label: string,
  ) => {
    const isMarked =
      target === "word"
        ? database.mustPracticeWords[card.pair] === true
        : card.isMustPractice === true;
    return (
      <button
        className={isMarked ? "active" : ""}
        aria-pressed={isMarked}
        title="Must practice (easy to forget)"
        onClick={() =>
          store.updateDatabase((db) =>
            editCard.toggleMustPractice(db, card.id, target),
          )
        }
      >
        {label}
      </button>
    );
  };

  return (
    <>
      <div className="row">
        <input
          placeholder="Search pair, word, algorithm"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as CardCategory | "all")}
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="row">
        <input
          placeholder="New pair or parity name"
          value={newPair}
          onChange={(e) => setNewPair(e.target.value)}
        />
        <select
          aria-label="New card category"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value as CardCategory)}
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          disabled={!newPair.trim()}
          onClick={() => {
            store.updateDatabase((db) =>
              editCard.create(db, newCategory, newPair),
            );
            const pair =
              newCategory === "parity"
                ? newPair.trim()
                : newPair.trim().toUpperCase();
            setSelectedId(`3x3x3:${newCategory}:${pair}`);
            setNewPair("");
          }}
        >
          Add card
        </button>
      </div>
      {selected && (
        <CardEditor
          key={selected.id}
          store={store}
          card={selected}
          onClose={() => setSelectedId("")}
        />
      )}
      <p className="hint">
        {cards.length} cards. W marks the word, A marks the algorithm as "must
        practice".
      </p>
      {/* TODO: virtualise this table for 4BLD/5BLD sized decks. */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pair</th>
              <th>Category</th>
              <th>Word</th>
              <th>Algorithm</th>
              <th>Average (s)</th>
              <th>Must practice</th>
              <th>Edit</th>
            </tr>
          </thead>
          <tbody>
            {cards.map((card) => (
              <tr key={card.id}>
                <td>{card.pair}</td>
                <td>{card.category}</td>
                <td>{card.word}</td>
                <td className="mono">{card.commutator}</td>
                <td className="mono">
                  {recentAverageMs(card.attempts)
                    ? formatSeconds(recentAverageMs(card.attempts))
                    : ""}
                </td>
                <td className="nowrap">
                  {card.category !== "parity" &&
                    card.word &&
                    marker(card, "word", "W")}
                  {card.commutator && marker(card, "algorithm", "A")}
                </td>
                <td>
                  <button onClick={() => setSelectedId(card.id)}>Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function SolveTable({ store }: { store: AppStore }) {
  const solves = [...store.database.solves].reverse();
  return (
    <>
      <p className="hint">
        {solves.length} solves; the latest {SOLVES_SHOWN} are listed. Deleting a
        solve also removes its commutator splits.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Total</th>
              <th>Memo</th>
              <th>Execution</th>
              <th>Scramble</th>
              <th>Delete</th>
            </tr>
          </thead>
          <tbody>
            {solves.slice(0, SOLVES_SHOWN).map((solve) => (
              <tr key={solve.id}>
                <td>{new Date(solve.timestamp).toLocaleString("en-GB")}</td>
                <td>
                  {solve.scrambleMode}
                  {solve.includeParity ? " parity" : ""}
                </td>
                <td className="mono">
                  {formatSeconds(solve.totalMs)}
                  {solve.isSuccess ? "" : " DNF"}
                </td>
                <td className="mono">
                  {solve.memoMs === undefined
                    ? ""
                    : formatSeconds(solve.memoMs)}
                </td>
                <td className="mono">
                  {solve.executionMs === undefined
                    ? ""
                    : formatSeconds(solve.executionMs)}
                </td>
                <td className="mono">{solve.scramble}</td>
                <td>
                  <button
                    onClick={() =>
                      window.confirm("Delete this solve?") &&
                      store.deleteSolve(solve.id)
                    }
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function DataPanel({ store }: { store: AppStore }) {
  const [view, setView] = useState<"cards" | "solves">("cards");
  return (
    <section className="form scrollable">
      <div className="segmented">
        <button
          className={view === "cards" ? "active" : ""}
          onClick={() => setView("cards")}
        >
          Cards
        </button>
        <button
          className={view === "solves" ? "active" : ""}
          onClick={() => setView("solves")}
        >
          Solves
        </button>
      </div>
      {view === "cards" ? (
        <CardTable store={store} />
      ) : (
        <SolveTable store={store} />
      )}
    </section>
  );
}
