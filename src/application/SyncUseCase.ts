import {
  keepDeviceSettings,
  mergeSnapshots,
  type ConflictSide,
  type MergeConflict,
} from "../domain/sync/merge.ts";
import {
  areSnapshotsEqual,
  countRemovedRecords,
  isSnapshotEmpty,
  type Snapshot,
} from "../domain/sync/snapshot.ts";
import type {
  RemoteSnapshotInfo,
  RemoteStore,
} from "../infrastructure/cloud/RemoteStore.ts";

const RETAINED_SNAPSHOTS = 10;

export type SyncDirection = "push" | "pull";
export type Resolution =
  { kind: "merge"; preferred: ConflictSide } | { kind: "overwrite" };

export interface SyncState {
  accountId: string;
  /** Last snapshot this device and the cloud agreed on. */
  base?: Snapshot;
  lastPushedAt?: number;
}

export interface RemoteHead {
  snapshot: Snapshot | undefined;
  headIds: string[];
  files: RemoteSnapshotInfo[];
}

export type SyncPlan =
  | { kind: "up-to-date"; remote: RemoteHead }
  | { kind: "nothing-remote" }
  | { kind: "automatic"; remote: RemoteHead }
  | {
      kind: "decision";
      remote: RemoteHead;
      conflicts: MergeConflict[];
      removedHere: number;
      removedInCloud: number;
    };

export interface SyncOutcome {
  local: Snapshot;
  base: Snapshot;
  pushed: boolean;
}

export class SyncUseCase {
  private readonly parse: (content: string) => Promise<Snapshot>;
  private readonly serialize: (snapshot: Snapshot) => string;

  constructor(
    parse: (content: string) => Promise<Snapshot>,
    serialize: (snapshot: Snapshot) => string,
  ) {
    this.parse = parse;
    this.serialize = serialize;
  }

  /** Heads are snapshots no other snapshot descends from; two exist after simultaneous uploads. */
  async fetchRemote(store: RemoteStore): Promise<RemoteHead> {
    const files = (await store.list()).sort(
      (a, b) => a.createdAt - b.createdAt,
    );
    const superseded = new Set(files.flatMap((file) => file.parentIds));
    const heads = files.filter((file) => !superseded.has(file.snapshotId));
    let snapshot: Snapshot | undefined;
    for (const head of heads) {
      const next = await this.parse(await store.download(head.fileId));
      snapshot = snapshot
        ? mergeSnapshots(snapshot, next, undefined, "remote").merged
        : next;
    }
    return { snapshot, headIds: heads.map((head) => head.snapshotId), files };
  }

  plan(
    direction: SyncDirection,
    local: Snapshot,
    state: SyncState | undefined,
    remote: RemoteHead,
  ): SyncPlan {
    const cloud = remote.snapshot;
    if (!cloud)
      return direction === "push"
        ? { kind: "automatic", remote }
        : { kind: "nothing-remote" };
    if (areSnapshotsEqual(local, cloud)) return { kind: "up-to-date", remote };

    const base = state?.base;
    // The side being overwritten must not have changed since the last synchronisation.
    const isTargetUnchanged =
      base !== undefined &&
      areSnapshotsEqual(direction === "push" ? cloud : local, base);
    const removed =
      direction === "push"
        ? countRemovedRecords(cloud, local)
        : countRemovedRecords(local, cloud);
    const isSafe =
      (direction === "pull" && isSnapshotEmpty(local)) ||
      (isTargetUnchanged && removed === 0);
    if (isSafe) return { kind: "automatic", remote };

    const { merged, conflicts } = mergeSnapshots(local, cloud, base, "local");
    return {
      kind: "decision",
      remote,
      conflicts,
      removedHere: countRemovedRecords(local, merged),
      removedInCloud: countRemovedRecords(cloud, merged),
    };
  }

  /** Computed from the local data at the time of the call, so work done while deciding is kept. */
  async apply(
    direction: SyncDirection,
    resolution: Resolution,
    local: Snapshot,
    state: SyncState | undefined,
    remote: RemoteHead,
    store: RemoteStore,
  ): Promise<SyncOutcome> {
    const cloud = remote.snapshot;
    let result: Snapshot;
    if (resolution.kind === "merge" && cloud) {
      result = mergeSnapshots(
        local,
        cloud,
        state?.base,
        resolution.preferred,
      ).merged;
    } else {
      result =
        direction === "push" || !cloud
          ? local
          : keepDeviceSettings(cloud, local);
    }

    if (direction === "pull")
      return { local: result, base: cloud ?? result, pushed: false };

    const latest = await store.list();
    const known = new Set(remote.files.map((file) => file.snapshotId));
    if (latest.some((file) => !known.has(file.snapshotId))) {
      throw new Error(
        "The cloud data changed while you were deciding. Start the export again.",
      );
    }
    await store.upload(
      crypto.randomUUID(),
      remote.headIds,
      this.serialize(result),
    );
    await this.prune(store, remote);
    return { local: result, base: result, pushed: true };
  }

  /** Older snapshots serve as a safety net; only superseded ones beyond the retention count are removed. */
  private async prune(store: RemoteStore, before: RemoteHead): Promise<void> {
    const excess = before.files.slice(
      0,
      Math.max(0, before.files.length + 1 - RETAINED_SNAPSHOTS),
    );
    // A failed clean-up must not turn a successful upload into an error.
    await Promise.allSettled(excess.map((file) => store.remove(file.fileId)));
  }
}
