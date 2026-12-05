import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyMoves,
  displacements,
  expandCommutator,
  invertMoves,
  locationName,
  solvedCube,
  type Facelet,
} from "./stickerCube.ts";
import {
  generateSingleCycleScramble,
  stateFromTargets,
  type CubeState,
  type ScrambleMode,
  type TargetPair,
} from "../src/domain/scrambleGenerator.ts";
import {
  CORNER_POSITIONS,
  EDGE_POSITIONS,
  SPEFFZ_SCHEME,
  letterForSticker,
  parseStickerName,
  stickerForLetter,
  type PieceType,
  type Sticker,
} from "../src/domain/letterScheme.ts";
import {
  CUBE_ORIENTATIONS,
  invertRotation,
  relabelScrambleForOrientation,
} from "../src/domain/orientation.ts";
import {
  calculateDailyReviewQuota,
  scheduleNextReview,
} from "../src/domain/scheduler.ts";
import { INITIAL_SCHEDULING, type TrainingCard } from "../src/domain/models.ts";
import { MILLISECONDS_PER_DAY } from "../src/domain/time.ts";

const signature = (cube: Facelet[]) =>
  cube
    .map((s) => `${locationName(s.position, s.normal)}=${s.home}`)
    .sort()
    .join();

function permutationParity(pieces: number[]): number {
  let inversions = 0;
  pieces.forEach((a, i) =>
    pieces.slice(i + 1).forEach((b) => {
      if (a > b) inversions++;
    }),
  );
  return inversions % 2;
}

function solveByShooting(
  state: CubeState,
  type: PieceType,
  targets: Sticker[],
) {
  const n = type === "edges" ? 2 : 3;
  const pieces = [...state[type].pieces];
  const twist = [...state[type].orientation];
  for (const target of targets) {
    const piece = pieces[0]!,
      o = twist[0]!;
    pieces[0] = pieces[target.position]!;
    twist[0] = (twist[target.position]! + target.orientation) % n;
    pieces[target.position] = piece;
    twist[target.position] = (o - target.orientation + n) % n;
  }
  assert.deepEqual(
    pieces,
    pieces.map((_, i) => i),
  );
  assert.deepEqual(
    twist,
    twist.map(() => 0),
  );
}

test("single-cycle scrambles are legal, solvable by their targets and never break the cycle", () => {
  const cases: [ScrambleMode, boolean, number, number][] = [
    ["full", false, 10, 6],
    ["full", true, 11, 7],
    ["edges", false, 10, 0],
    ["corners", false, 0, 6],
  ];
  for (let i = 0; i < 2000; i++) {
    const [mode, parity, edgeCount, cornerCount] = cases[i % cases.length]!;
    const { state, edgeTargets, cornerTargets } = generateSingleCycleScramble({
      mode,
      includeParity: parity,
      targetPairs: [],
    });
    for (const [type, targets, expected] of [
      ["edges", edgeTargets, edgeCount],
      ["corners", cornerTargets, cornerCount],
    ] as const) {
      assert.equal(targets.length, expected);
      assert.equal(new Set(targets.map((t) => t.position)).size, expected);
      assert.ok(targets.every((t) => t.position !== 0));
      assert.equal(
        state[type].orientation.reduce((a, b) => a + b, 0) %
          (type === "edges" ? 2 : 3),
        0,
      );
      solveByShooting(state, type, targets);
    }
    assert.equal(
      permutationParity(state.edges.pieces),
      permutationParity(state.corners.pieces),
    );
    assert.equal(permutationParity(state.edges.pieces), parity ? 1 : 0);
  }
});

test("targeted pairs appear on a memo-pair boundary", () => {
  const pair = (pieceType: PieceType, label: string): TargetPair => ({
    pieceType,
    label,
    stickers: [
      stickerForLetter(label[0]!, pieceType, SPEFFZ_SCHEME),
      stickerForLetter(label[1]!, pieceType, SPEFFZ_SCHEME),
    ],
  });
  const pairs = [
    pair("edges", "MD"),
    pair("edges", "PQ"),
    pair("corners", "BP"),
  ];
  for (let i = 0; i < 500; i++) {
    const result = generateSingleCycleScramble({
      mode: "full",
      includeParity: i % 2 === 0,
      targetPairs: pairs,
    });
    for (const wanted of pairs) {
      const targets =
        wanted.pieceType === "edges"
          ? result.edgeTargets
          : result.cornerTargets;
      const letters = targets
        .map((t) => letterForSticker(t, wanted.pieceType, SPEFFZ_SCHEME))
        .join("");
      assert.ok(
        letters.match(/../g)!.includes(wanted.label),
        `${wanted.label} missing from ${letters}`,
      );
    }
  }
  assert.throws(() =>
    generateSingleCycleScramble({
      mode: "full",
      includeParity: false,
      targetPairs: [pair("edges", "CA")],
    }),
  );
});

test("sticker naming matches the geometric model", () => {
  for (const [type, names] of [
    ["edges", EDGE_POSITIONS],
    ["corners", CORNER_POSITIONS],
  ] as const)
    names.forEach((name, position) =>
      assert.deepEqual(parseStickerName(name, type), {
        position,
        orientation: 0,
      }),
    );
});

test("rotation relabelling equals conjugating by the rotation, for all 24 orientations", () => {
  assert.equal(
    new Set(
      CUBE_ORIENTATIONS.map((r) => signature(applyMoves(solvedCube(), r))),
    ).size,
    24,
  );
  const scramble = "R U2 F' L D B2 R' U F2 D'";
  for (const rotation of CUBE_ORIENTATIONS) {
    const expected = applyMoves(
      solvedCube(),
      `${rotation} ${scramble} ${invertRotation(rotation)}`,
    );
    assert.equal(
      signature(
        applyMoves(
          solvedCube(),
          relabelScrambleForOrientation(scramble, rotation),
        ),
      ),
      signature(expected),
    );
  }
});

test("every demo commutator solves exactly the three-cycle named by its pair", () => {
  const rows = readFileSync(
    new URL("../src/demo/commutators.csv", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\r?\n/)
    .slice(1);
  for (const row of rows) {
    const match = /^(\w+),"?(.*?)"?,(edges|corners),\w+\s*$/.exec(row);
    if (!match) continue;
    const [, pair, algorithm, category] = match;
    const type = category as PieceType;
    const moves = invertMoves(expandCommutator(algorithm!));
    const raw = displacements(applyMoves(solvedCube(), moves));
    const found = new Map(
      [...raw].map(([from, to]) => {
        const a = parseStickerName(from, type);
        return [
          `${a.position}:${a.orientation}`,
          parseStickerName(to, type),
        ] as const;
      }),
    );
    assert.equal(raw.size, type === "edges" ? 6 : 9, row);
    const first = found.get("0:0")!;
    const second = found.get(`${first.position}:${first.orientation}`)!;
    assert.equal(
      letterForSticker(first, type, SPEFFZ_SCHEME) +
        letterForSticker(second, type, SPEFFZ_SCHEME),
      pair,
      row,
    );
    assert.deepEqual(
      found.get(`${second.position}:${second.orientation}`),
      { position: 0, orientation: 0 },
      row,
    );
  }
});

test("slower answers lower ease more and return sooner; intervals respect the deadline", () => {
  const context = {
    now: 0,
    targetDateTimestamp: 30 * MILLISECONDS_PER_DAY,
    referenceTimeMs: 4000,
  };
  const run = (durationMs: number, isSuccess = true, intervalDays = 0) => {
    const attempt = {
      timestamp: 0,
      durationMs,
      mode: "commutator" as const,
      isSuccess,
    };
    return scheduleNextReview(
      { ...INITIAL_SCHEDULING, intervalDays },
      attempt,
      [attempt],
      context,
    );
  };
  const [fast, medium, slow, failed] = [
    run(2000),
    run(6000),
    run(10000),
    run(2000, false),
  ];
  assert.ok(
    fast.easeFactor > medium.easeFactor && medium.easeFactor > slow.easeFactor,
  );
  assert.ok(failed.nextReviewTimestamp < slow.nextReviewTimestamp);
  assert.ok(slow.nextReviewTimestamp < medium.nextReviewTimestamp);
  assert.ok(medium.nextReviewTimestamp < fast.nextReviewTimestamp);
  assert.equal(run(2000, true, 100).intervalDays, 10);
});

test("daily quota spreads outstanding reviews and is capped by the time budget", () => {
  const cards: TrainingCard[] = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    puzzle: "3x3x3",
    category: "edges",
    pair: "AB",
    attempts: [],
    scheduling: { ...INITIAL_SCHEDULING },
  }));
  const now = new Date(2026, 0, 1, 12).getTime();
  const target = new Date(2026, 0, 10).getTime();
  assert.equal(
    calculateDailyReviewQuota(cards, now, target, 60, 4000).dailyQuota,
    30,
  );
  assert.equal(
    calculateDailyReviewQuota(cards, now, target, 1, 4000).dailyQuota,
    8,
  );
});

function stateFromGeometry(cube: Facelet[]): CubeState {
  const read = (type: PieceType) => {
    const n = type === "edges" ? 2 : 3;
    const pieces: number[] = [];
    const orientation: number[] = [];
    for (const sticker of cube) {
      const location = locationName(sticker.position, sticker.normal);
      if (location.length !== n) continue;
      const at = parseStickerName(location, type);
      const home = parseStickerName(sticker.home, type);
      pieces[at.position] = home.position;
      orientation[at.position] = (home.orientation - at.orientation + n) % n;
    }
    return { pieces, orientation };
  };
  return { edges: read("edges"), corners: read("corners") };
}

test("piece numbering and twist convention match the values asserted against cubing.js", () => {
  const right = stateFromGeometry(applyMoves(solvedCube(), "R"));
  assert.deepEqual(right.corners, {
    pieces: [4, 0, 2, 3, 7, 5, 6, 1],
    orientation: [2, 1, 0, 0, 1, 0, 0, 2],
  });
  assert.deepEqual(right.edges.pieces, [0, 8, 2, 3, 4, 10, 6, 7, 5, 9, 1, 11]);
  const front = stateFromGeometry(applyMoves(solvedCube(), "F"));
  assert.deepEqual(front.edges, {
    pieces: [9, 1, 2, 3, 8, 5, 6, 7, 0, 4, 10, 11],
    orientation: [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0],
  });
});

test("states built from targets equal the physical states of the demo commutators", () => {
  const rows = readFileSync(
    new URL("../src/demo/commutators.csv", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\r?\n/)
    .slice(1);
  for (const row of rows) {
    const match = /^(\w+),"?(.*?)"?,(edges|corners),\w+\s*$/.exec(row);
    if (!match) continue;
    const [, pair, algorithm, category] = match;
    const type = category as PieceType;
    const targets = [...pair!].map((letter) =>
      stickerForLetter(letter, type, SPEFFZ_SCHEME),
    );
    const physical = stateFromGeometry(
      applyMoves(solvedCube(), invertMoves(expandCommutator(algorithm!))),
    );
    assert.deepEqual(stateFromTargets(type, targets), physical[type], row);
  }
});
