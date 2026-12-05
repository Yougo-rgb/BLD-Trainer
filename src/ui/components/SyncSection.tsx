import { useEffect, useState } from "react";
import type {
  Resolution,
  RemoteHead,
  SyncDirection,
} from "../../application/SyncUseCase.ts";
import { mergeSnapshots } from "../../domain/sync/merge.ts";
import { countUnsyncedActivity } from "../../domain/sync/snapshot.ts";
import type { CloudBackend } from "../../infrastructure/cloud/RemoteStore.ts";
import { cloudBackends, sessionHolder, syncData } from "../cloud.ts";
import type { AppStore } from "../hooks/useAppStore.ts";
import { DecisionDialog, type Decision } from "./DecisionDialog.tsx";

export function SyncSection({ store }: { store: AppStore }) {
  const [session, setSession] = useState(sessionHolder.get);
  const [status, setStatus] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [decision, setDecision] = useState<Decision>();
  const { syncState, settings, updateSettings } = store;
  const unsynced = countUnsyncedActivity(
    store.database,
    syncState?.base?.database,
  );
  const available = cloudBackends.filter(
    (backend) => backend.auth.isConfigured,
  );

  useEffect(() => {
    available.forEach((backend) =>
      backend.auth.prepare().catch((e: Error) => setStatus(e.message)),
    );
  }, []);

  const run = async (task: () => Promise<void>) => {
    setIsBusy(true);
    setStatus("Working...");
    try {
      await task();
    } catch (failure) {
      setStatus(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setIsBusy(false);
    }
  };

  const signIn = (backend: CloudBackend) =>
    run(async () => {
      const next = { backend, session: await backend.auth.signIn() };
      // A sync base from another account would cause wrong deletions, so it is not carried over.
      const accountId = `${next.session.providerId}:${next.session.accountId}`;
      if (store.syncState?.accountId !== accountId)
        await store.saveSyncState({ accountId });
      sessionHolder.set(next);
      setSession(next);
      setStatus("");
    });

  const signOut = () =>
    run(async () => {
      if (session) await session.backend.auth.signOut(session.session);
      sessionHolder.set(undefined);
      setSession(undefined);
      setStatus("Signed out. Data on this device is unchanged.");
    });

  const finish = async (
    direction: SyncDirection,
    resolution: Resolution,
    remote: RemoteHead,
  ) => {
    const active = sessionHolder.get();
    if (!active || !store.syncState)
      throw new Error("The session expired. Sign in again.");
    const remoteStore = active.backend.createStore(active.session);
    const before = store.takeSnapshot();
    const outcome = await syncData.apply(
      direction,
      resolution,
      before,
      store.syncState,
      remote,
      remoteStore,
    );
    // Attempts recorded while the network request was running are merged into the result, not overwritten.
    await store.applySnapshot(
      mergeSnapshots(store.takeSnapshot(), outcome.local, before, "local")
        .merged,
    );
    await store.saveSyncState({
      ...store.syncState,
      base: outcome.base,
      ...(outcome.pushed ? { lastPushedAt: Date.now() } : {}),
    });
    setStatus(
      outcome.pushed ? "Exported to the cloud." : "Imported from the cloud.",
    );
  };

  const start = (direction: SyncDirection) =>
    run(async () => {
      const active = sessionHolder.get();
      if (!active) {
        setSession(undefined);
        throw new Error("The session expired. Sign in again.");
      }
      const remote = await syncData.fetchRemote(
        active.backend.createStore(active.session),
      );
      const plan = syncData.plan(
        direction,
        store.takeSnapshot(),
        store.syncState,
        remote,
      );

      if (plan.kind === "nothing-remote")
        return setStatus("There is no data in the cloud yet.");
      if (plan.kind === "up-to-date") {
        await store.saveSyncState({
          ...store.syncState!,
          base: remote.snapshot!,
          ...(direction === "push" ? { lastPushedAt: Date.now() } : {}),
        });
        return setStatus("This device and the cloud already match.");
      }
      if (plan.kind === "automatic")
        return finish(direction, { kind: "overwrite" }, remote);

      setStatus("");
      const choose = (resolution: Resolution) => {
        setDecision(undefined);
        void run(() => finish(direction, resolution, remote));
      };
      setDecision({
        title: "This device and the cloud differ",
        incomingName: "Cloud",
        conflicts: plan.conflicts,
        warnings: [
          ...(plan.removedHere > 0
            ? [
                `Merging applies deletions: ${plan.removedHere} records leave this device.`,
              ]
            : []),
          ...(plan.removedInCloud > 0 && direction === "push"
            ? [
                `Merging applies deletions: ${plan.removedInCloud} records leave the cloud.`,
              ]
            : []),
        ],
        overwriteLabel:
          direction === "push"
            ? "Overwrite cloud with this device"
            : "Replace this device with cloud",
        onMerge: (preferred) => choose({ kind: "merge", preferred }),
        onOverwrite: () => choose({ kind: "overwrite" }),
        onCancel: () => setDecision(undefined),
      });
    });

  const lastExport = syncState?.lastPushedAt
    ? new Date(syncState.lastPushedAt).toLocaleString("en-GB")
    : "never";

  return (
    <>
      <h2>Cloud sync (optional)</h2>
      {available.length === 0 && (
        <p className="hint">
          Not available: this build has no Google client ID. See the README.
        </p>
      )}
      {available.length > 0 && !session && (
        <div className="row">
          {available.map((backend) => (
            <button
              key={backend.auth.id}
              disabled={isBusy}
              onClick={() => signIn(backend)}
            >
              Sign in with {backend.auth.label}
            </button>
          ))}
        </div>
      )}
      {session && (
        <>
          <p>Signed in as {session.session.displayName}</p>
          <div className="row">
            <button
              className="primary"
              disabled={isBusy}
              onClick={() => start("push")}
            >
              Export to cloud
            </button>
            <button disabled={isBusy} onClick={() => start("pull")}>
              Import from cloud
            </button>
            <button disabled={isBusy} onClick={signOut}>
              Sign out
            </button>
          </div>
        </>
      )}
      {available.length > 0 && (
        <>
          <p className="hint">
            Last cloud export from this device: {lastExport}. Unsynced attempts
            and solves: {unsynced}.
          </p>
          <label>
            Remind me to export after
            <select
              value={settings.syncReminderThreshold ?? "never"}
              onChange={(e) =>
                updateSettings({
                  syncReminderThreshold:
                    e.target.value === "never" ? null : Number(e.target.value),
                })
              }
            >
              {[
                ...new Set([
                  10,
                  25,
                  50,
                  100,
                  250,
                  500,
                  settings.syncReminderThreshold ?? 50,
                ]),
              ]
                .sort((a, b) => a - b)
                .map((count) => (
                  <option key={count} value={count}>
                    {count} new attempts or solves
                  </option>
                ))}
              <option value="never">Never</option>
            </select>
          </label>
        </>
      )}
      <p role="status">{status}</p>
      {decision && <DecisionDialog decision={decision} store={store} />}
    </>
  );
}
