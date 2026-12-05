import { useState } from "react";
import { keepDeviceSettings, mergeSnapshots } from "../../domain/sync/merge.ts";
import type { Snapshot } from "../../domain/sync/snapshot.ts";
import { parseSnapshot } from "../cloud.ts";
import type { AppStore } from "../hooks/useAppStore.ts";
import { DecisionDialog, type Decision } from "./DecisionDialog.tsx";

export function RestoreSection({ store }: { store: AppStore }) {
  const [status, setStatus] = useState("");
  const [decision, setDecision] = useState<Decision>();

  const report = (failure: unknown) =>
    setStatus(failure instanceof Error ? failure.message : String(failure));

  const apply = async (snapshot: Snapshot, message: string) => {
    setDecision(undefined);
    try {
      await store.applySnapshot(snapshot);
      setStatus(message);
    } catch (failure) {
      report(failure);
    }
  };

  const replace = async (incoming: Snapshot) => {
    await store.forgetSyncBase();
    await apply(incoming, "Backup restored.");
  };

  const open = async (file: File) => {
    setStatus("Reading...");
    try {
      const incoming = await parseSnapshot(await file.text());
      const local = store.takeSnapshot();
      // An empty app has nothing to protect, so the file is restored directly.
      if (
        Object.keys(local.database.cards).length === 0 &&
        local.database.solves.length === 0
      ) {
        return replace(incoming);
      }
      setStatus("");
      setDecision({
        title: "Import backup file",
        incomingName: "File",
        conflicts: mergeSnapshots(local, incoming, undefined, "local")
          .conflicts,
        warnings: [],
        overwriteLabel: "Replace this device with the file",
        onMerge: (preferred) =>
          void apply(
            mergeSnapshots(store.takeSnapshot(), incoming, undefined, preferred)
              .merged,
            "Backup merged.",
          ),
        onOverwrite: () =>
          void replace(keepDeviceSettings(incoming, local)).catch(report),
        onCancel: () => setDecision(undefined),
      });
    } catch (failure) {
      report(failure);
    }
  };

  return (
    <fieldset>
      <legend>Restore</legend>
      <p className="hint">Choose a JSON file made with "Export everything".</p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (file) await open(file);
          input.value = "";
        }}
      />
      <span role="status">{status}</span>
      {decision && <DecisionDialog decision={decision} store={store} />}
    </fieldset>
  );
}
