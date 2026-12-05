import { ExportDataUseCase } from "../application/ExportDataUseCase.ts";
import { RestoreBackupUseCase } from "../application/RestoreBackupUseCase.ts";
import { SyncUseCase } from "../application/SyncUseCase.ts";
import type { Snapshot } from "../domain/sync/snapshot.ts";
import { findAlgorithmError } from "../infrastructure/algorithms.ts";
import type { AuthSession } from "../infrastructure/auth/AuthProvider.ts";
import { createGoogleDriveBackend } from "../infrastructure/cloud/googleDrive.ts";
import type { CloudBackend } from "../infrastructure/cloud/RemoteStore.ts";
import { createDefaultSettings } from "../infrastructure/storage.ts";

export const exportData = new ExportDataUseCase();
export const restoreBackup = new RestoreBackupUseCase(findAlgorithmError);

export const parseSnapshot = (content: string) =>
  restoreBackup.parse(content, createDefaultSettings(Date.now()));

export const syncData = new SyncUseCase(parseSnapshot, (snapshot: Snapshot) =>
  exportData.serializeBackup(
    snapshot.database,
    snapshot.settings,
    snapshot.rawImports,
    Date.now(),
  ),
);

// A WCA backend is added to this list; the sync panel renders whatever is registered here.
export const cloudBackends: CloudBackend[] = [
  createGoogleDriveBackend(import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ""),
];

// Access tokens are kept in memory only, so a reload requires signing in again.
let activeSession: { backend: CloudBackend; session: AuthSession } | undefined;

export const sessionHolder = {
  get: () =>
    activeSession && activeSession.session.expiresAt > Date.now()
      ? activeSession
      : undefined,
  set: (value: typeof activeSession) => {
    activeSession = value;
  },
};
