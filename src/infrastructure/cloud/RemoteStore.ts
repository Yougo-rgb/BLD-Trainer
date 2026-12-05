import type { AuthProvider, AuthSession } from "../auth/AuthProvider.ts";

export interface RemoteSnapshotInfo {
  fileId: string;
  snapshotId: string;
  parentIds: string[];
  createdAt: number;
}

/** Append-only snapshot storage: existing snapshots are never overwritten. */
export interface RemoteStore {
  list(): Promise<RemoteSnapshotInfo[]>;
  download(fileId: string): Promise<string>;
  upload(
    snapshotId: string,
    parentIds: string[],
    content: string,
  ): Promise<void>;
  remove(fileId: string): Promise<void>;
}

export interface CloudBackend {
  auth: AuthProvider;
  createStore(session: AuthSession): RemoteStore;
}
