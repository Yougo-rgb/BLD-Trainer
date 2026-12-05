import { useState } from "react";
import {
  isValidLetterString,
  type PieceType,
} from "../../domain/letterScheme.ts";
import type { AttemptMode } from "../../domain/models.ts";
import { CUBE_ORIENTATIONS } from "../../domain/orientation.ts";
import type { AppStore } from "../hooks/useAppStore.ts";
import { fromDateInputValue, toDateInputValue } from "../format.ts";
import { usePwa } from "../pwa.ts";
import { CountInput } from "./CountInput.tsx";
import { SyncSection } from "./SyncSection.tsx";

const TARGET_LABELS: [AttemptMode, string][] = [
  ["word", "Word target (seconds)"],
  ["commutator", "Commutator target (seconds)"],
  ["parity", "Parity target (seconds)"],
];

function SchemeInput({
  store,
  pieceType,
  label,
}: {
  store: AppStore;
  pieceType: PieceType;
  label: string;
}) {
  const [draft, setDraft] = useState(store.settings.letterScheme[pieceType]);
  return (
    <label>
      {label}
      <input
        className="mono"
        maxLength={24}
        value={draft}
        onChange={(event) => {
          const value = event.target.value.toUpperCase();
          setDraft(value);
          if (isValidLetterString(value)) {
            store.updateSettings({
              letterScheme: {
                ...store.settings.letterScheme,
                [pieceType]: value,
              },
            });
          }
        }}
      />
      {!isValidLetterString(draft) && (
        <span className="warning">
          Needs 24 different characters; not saved.
        </span>
      )}
    </label>
  );
}

export function SettingsPanel({ store }: { store: AppStore }) {
  const { settings, updateSettings } = store;
  const { canInstall, install } = usePwa();
  return (
    <section className="form scrollable">
      <h2>Settings</h2>
      <label>
        Target completion date
        <input
          type="date"
          value={toDateInputValue(settings.targetDateTimestamp)}
          onChange={(e) => {
            const timestamp = fromDateInputValue(e.target.value);
            if (timestamp) updateSettings({ targetDateTimestamp: timestamp });
          }}
        />
      </label>
      <label>
        Daily time budget (minutes)
        <input
          type="number"
          min={1}
          value={settings.dailyTimeBudgetMinutes}
          onChange={(e) =>
            updateSettings({
              dailyTimeBudgetMinutes: Math.max(1, Number(e.target.value)),
            })
          }
        />
      </label>
      <CountInput
        label='Cards in "Slowest cards only"'
        value={settings.slowestCardCount}
        onCommit={(slowestCardCount) => updateSettings({ slowestCardCount })}
      />
      {TARGET_LABELS.map(([mode, label]) => (
        <label key={mode}>
          {label}
          <input
            type="number"
            min={0.5}
            step={0.5}
            value={settings.targetTimeMs[mode] / 1000}
            onChange={(e) =>
              updateSettings({
                targetTimeMs: {
                  ...settings.targetTimeMs,
                  [mode]: Math.max(500, Number(e.target.value) * 1000),
                },
              })
            }
          />
        </label>
      ))}
      <label>
        Cube orientation (rotation from White top, Green front)
        <select
          value={settings.cubeOrientationRotation}
          onChange={(e) =>
            updateSettings({ cubeOrientationRotation: e.target.value })
          }
        >
          {CUBE_ORIENTATIONS.map((rotation) => (
            <option key={rotation} value={rotation}>
              {rotation || "None"}
            </option>
          ))}
        </select>
      </label>
      <SchemeInput
        store={store}
        pieceType="edges"
        label="Edge letter scheme (Speffz sticker order)"
      />
      <SchemeInput
        store={store}
        pieceType="corners"
        label="Corner letter scheme (Speffz sticker order)"
      />
      <SyncSection store={store} />
      <h2>Install</h2>
      {canInstall && <button onClick={install}>Install app</button>}
      <p className="hint">
        Install from this button or the browser menu. On iPhone and iPad, use
        Share, then Add to Home Screen.
      </p>
    </section>
  );
}
