import { test } from "node:test";
import assert from "node:assert/strict";
import { ExportDataUseCase } from "../src/application/ExportDataUseCase.ts";
import { SyncUseCase, type SyncState } from "../src/application/SyncUseCase.ts";
import {
  INITIAL_SCHEDULING,
  createEmptyDatabase,
  type TrainingCard,
  type UserSettings,
} from "../src/domain/models.ts";
import { mergeSnapshots } from "../src/domain/sync/merge.ts";
import { parseBackup } from "../src/domain/sync/parseBackup.ts";
import {
  areSnapshotsEqual,
  countUnsyncedActivity,
  type Snapshot,
} from "../src/domain/sync/snapshot.ts";
import type {
  RemoteSnapshotInfo,
  RemoteStore,
} from "../src/infrastructure/cloud/RemoteStore.ts";

const settings: UserSettings = {
  theme: "light",
  cubeOrientationRotation: "",
  targetDateTimestamp: 1,
  dailyTimeBudgetMinutes: 15,
  show3DCube: true,
  slowestCardCount: 20,
  rankingSize: 10,
  splitMode: "none",
  executionOrder: "edges-first",
  targetTimeMs: { word: 1, commutator: 1, parity: 1 },
  letterScheme: {
    edges: "ABCDEFGHIJKLMNOPQRSTUVWX",
    corners: "ABCDEFGHIJKLMNOPQRSTUVWX",
  },
  syncReminderThreshold: 50,
};
const attempt = (timestamp: number) => ({
  timestamp,
  durationMs: 1000,
  mode: "commutator" as const,
  isSuccess: true,
});
const card = (
  pair: string,
  times: number[],
  commutator = "R U",
): TrainingCard => ({
  id: `3x3x3:edges:${pair}`,
  puzzle: "3x3x3",
  category: "edges",
  pair,
  commutator,
  attempts: times.map(attempt),
  scheduling: { ...INITIAL_SCHEDULING },
});
const snapshot = (...cards: TrainingCard[]): Snapshot => ({
  database: {
    ...createEmptyDatabase(),
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
  },
  settings,
  rawImports: { wordsRaw: "", commutatorsRaw: "", parityRaw: "" },
});
const times = (s: Snapshot, pair: string) =>
  s.database.cards[`3x3x3:edges:${pair}`]?.attempts.map((a) => a.timestamp);

test("merge combines history from both devices and respects deletions made since the base", () => {
  const base = snapshot(card("AB", [1, 2]), card("CD", [1]), card("EF", [1]));
  const laptop = snapshot(card("AB", [1, 3]), card("EF", [1]));
  const phone = snapshot(
    card("AB", [1, 2, 4]),
    card("CD", [1]),
    card("EF", [1, 5]),
  );
  const { merged, conflicts } = mergeSnapshots(laptop, phone, base, "local");
  assert.deepEqual(times(merged, "AB"), [1, 3, 4]);
  assert.equal(times(merged, "CD"), undefined);
  assert.deepEqual(times(merged, "EF"), [1, 5]);
  assert.equal(conflicts.length, 0);
  assert.deepEqual(
    times(mergeSnapshots(laptop, phone, undefined, "local").merged, "AB"),
    [1, 2, 3, 4],
  );
});

test("a card deleted on one side survives if the other side practiced it", () => {
  const base = snapshot(card("AB", [1]));
  const merged = mergeSnapshots(
    snapshot(),
    snapshot(card("AB", [1, 2])),
    base,
    "local",
  ).merged;
  assert.deepEqual(times(merged, "AB"), [1, 2]);
});

test("only values changed on both sides conflict", () => {
  const base = snapshot(card("AB", [], "R"), card("CD", [], "R"));
  const local = snapshot(card("AB", [], "U"), card("CD", [], "R"));
  const remote = snapshot(card("AB", [], "F"), card("CD", [], "D"));
  for (const [side, expected] of [
    ["local", "U"],
    ["remote", "F"],
  ] as const) {
    const { merged, conflicts } = mergeSnapshots(local, remote, base, side);
    assert.equal(conflicts.length, 1);
    assert.equal(merged.database.cards["3x3x3:edges:AB"]!.commutator, expected);
    assert.equal(merged.database.cards["3x3x3:edges:CD"]!.commutator, "D");
  }
});

test("exports round-trip and damaged files are rejected", () => {
  const original = snapshot(card("AB", [1]));
  const text = new ExportDataUseCase().serializeBackup(
    original.database,
    settings,
    original.rawImports,
    0,
  );
  assert.ok(areSnapshotsEqual(parseBackup(text, settings), original));
  assert.throws(() => parseBackup("{", settings));
  assert.throws(() =>
    parseBackup(text.replace('"timestamp":1', '"timestamp":"x"'), settings),
  );
  assert.throws(() =>
    parseBackup(
      text.replace('"wordsByPair":{', '"wordsByPair":{"__proto__":"x"'),
      settings,
    ),
  );
});

function memoryStore() {
  const files: (RemoteSnapshotInfo & { content: string })[] = [];
  let clock = 0;
  const store: RemoteStore = {
    list: async () => files.map(({ content: _content, ...info }) => info),
    download: async (id) => files.find((f) => f.fileId === id)!.content,
    upload: async (snapshotId, parentIds, content) => {
      files.push({
        fileId: snapshotId,
        snapshotId,
        parentIds,
        content,
        createdAt: ++clock,
      });
    },
    remove: async (id) =>
      void files.splice(
        files.findIndex((f) => f.fileId === id),
        1,
      ),
  };
  return { store, files };
}

test("two devices that practiced without syncing end up with every attempt", async () => {
  const exporter = new ExportDataUseCase();
  const sync = new SyncUseCase(
    async (text) => parseBackup(text, settings),
    (s) => exporter.serializeBackup(s.database, s.settings, s.rawImports, 0),
  );
  const { store, files } = memoryStore();
  const push = async (local: Snapshot, state: SyncState) => {
    const remote = await sync.fetchRemote(store);
    const plan = sync.plan("push", local, state, remote);
    const resolution =
      plan.kind === "decision"
        ? ({ kind: "merge", preferred: "local" } as const)
        : ({ kind: "overwrite" } as const);
    return {
      plan: plan.kind,
      outcome: await sync.apply(
        "push",
        resolution,
        local,
        state,
        remote,
        store,
      ),
    };
  };

  const start = snapshot(card("AB", [1]));
  const first = await push(start, { accountId: "a" });
  assert.equal(first.plan, "automatic");
  const laptop = await push(snapshot(card("AB", [1, 2])), {
    accountId: "a",
    base: first.outcome.base,
  });
  assert.equal(laptop.plan, "automatic");
  const phoneData = snapshot(card("AB", [1, 3]));
  assert.equal(
    countUnsyncedActivity(phoneData.database, first.outcome.base.database),
    1,
  );
  const phone = await push(phoneData, {
    accountId: "a",
    base: first.outcome.base,
  });
  assert.equal(phone.plan, "decision");
  assert.deepEqual(times(phone.outcome.local, "AB"), [1, 2, 3]);

  // Simultaneous uploads leave two heads, which are combined on the next read.
  await store.upload(
    "fork",
    [],
    exporter.serializeBackup(
      snapshot(card("AB", [9])).database,
      settings,
      start.rawImports,
      0,
    ),
  );
  assert.deepEqual(
    times((await sync.fetchRemote(store)).snapshot!, "AB"),
    [1, 2, 3, 9],
  );

  for (let i = 0; i < 20; i++)
    await push(snapshot(card("AB", [1, 100 + i])), { accountId: "a" });
  assert.ok(files.length <= 11, String(files.length));
});
