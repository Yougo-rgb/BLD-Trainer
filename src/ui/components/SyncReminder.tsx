import { useState } from "react";
import { countUnsyncedActivity } from "../../domain/sync/snapshot.ts";
import type { AppStore } from "../hooks/useAppStore.ts";

/** Shown only to users who have signed in before. "Later" waits for another full threshold of activity. */
export function SyncReminder({
  store,
  onOpen,
}: {
  store: AppStore;
  onOpen: () => void;
}) {
  const [dismissedAt, setDismissedAt] = useState(0);
  const { syncState, settings, database } = store;
  const threshold = settings.syncReminderThreshold;
  if (!syncState || threshold === null) return null;

  const unsynced = countUnsyncedActivity(database, syncState.base?.database);
  const snoozedUntil = dismissedAt > unsynced ? 0 : dismissedAt;
  if (unsynced < snoozedUntil + threshold) return null;
  const lastExport = syncState.lastPushedAt
    ? new Date(syncState.lastPushedAt).toLocaleString("en-GB")
    : "never";

  return (
    <div className="banner">
      {unsynced} unsynced attempts and solves. Last cloud export: {lastExport}.{" "}
      <button onClick={onOpen}>Open sync</button>{" "}
      <button onClick={() => setDismissedAt(unsynced)}>Later</button>
    </div>
  );
}
