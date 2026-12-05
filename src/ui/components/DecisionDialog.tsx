import { useState } from "react";
import type { ConflictSide, MergeConflict } from "../../domain/sync/merge.ts";
import { downloadTextFile } from "../download.ts";
import { exportData } from "../cloud.ts";
import type { AppStore } from "../hooks/useAppStore.ts";

export interface Decision {
  title: string;
  incomingName: string;
  conflicts: MergeConflict[];
  warnings: string[];
  overwriteLabel: string;
  onMerge: (preferred: ConflictSide) => void;
  onOverwrite: () => void;
  onCancel: () => void;
}

export function DecisionDialog({
  decision,
  store,
}: {
  decision: Decision;
  store: AppStore;
}) {
  const [preferred, setPreferred] = useState<ConflictSide>("local");
  const { conflicts, incomingName } = decision;

  const saveSafetyCopy = () => {
    const { database, settings, rawImports } = store.takeSnapshot();
    const { fileName, content } = exportData.fullBackup(
      database,
      settings,
      rawImports,
      Date.now(),
    );
    downloadTextFile(fileName, content);
  };

  return (
    <div className="overlay">
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={decision.title}
      >
        <h2>{decision.title}</h2>
        <p>Merge keeps the attempts and solves from both sides.</p>
        {decision.warnings.map((warning) => (
          <p key={warning} className="warning">
            {warning}
          </p>
        ))}
        {conflicts.length > 0 && (
          <>
            <p>
              Values that differ: {conflicts.length}. Only one version of each
              can be kept. When merging, use:
            </p>
            <label className="checkbox">
              <input
                type="radio"
                name="side"
                checked={preferred === "local"}
                onChange={() => setPreferred("local")}
              />
              This device
            </label>
            <label className="checkbox">
              <input
                type="radio"
                name="side"
                checked={preferred === "remote"}
                onChange={() => setPreferred("remote")}
              />
              {incomingName}
            </label>
            <div className="table-wrap conflicts">
              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>This device</th>
                    <th>{incomingName}</th>
                  </tr>
                </thead>
                <tbody>
                  {conflicts.map((conflict) => (
                    <tr key={conflict.label}>
                      <td>{conflict.label}</td>
                      <td>{conflict.localValue}</td>
                      <td>{conflict.remoteValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="row">
          <button
            className="primary"
            onClick={() => decision.onMerge(preferred)}
          >
            Merge both
          </button>
          <button
            onClick={() =>
              window.confirm(`${decision.overwriteLabel}?`) &&
              decision.onOverwrite()
            }
          >
            {decision.overwriteLabel}
          </button>
          <button onClick={saveSafetyCopy}>
            Download this device's backup
          </button>
          <button onClick={decision.onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
