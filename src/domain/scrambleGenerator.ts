import type { Sticker, PieceType } from "./letterScheme.ts";
import type { ScrambleMode } from "./models.ts";

export type { ScrambleMode };

export interface PieceState {
  pieces: number[];
  orientation: number[];
}

export interface CubeState {
  edges: PieceState;
  corners: PieceState;
}

export interface TargetPair {
  pieceType: PieceType;
  label: string;
  stickers: [Sticker, Sticker];
}

export interface ScrambleRequest {
  mode: ScrambleMode;
  includeParity: boolean;
  targetPairs: TargetPair[];
}

export interface SingleCycleScramble {
  state: CubeState;
  edgeTargets: Sticker[];
  cornerTargets: Sticker[];
}

type Random = () => number;

const BUFFER_POSITION = 0;
const PIECE_SPECS: Record<PieceType, { count: number; orientations: number }> =
  {
    edges: { count: 12, orientations: 2 },
    corners: { count: 8, orientations: 3 },
  };

function randomInteger(limit: number, random: Random): number {
  return Math.floor(random() * limit);
}

function shuffle<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInteger(i + 1, random);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function solvedPieceState(pieceType: PieceType): PieceState {
  const { count } = PIECE_SPECS[pieceType];
  return {
    pieces: Array.from({ length: count }, (_, i) => i),
    orientation: Array<number>(count).fill(0),
  };
}

/**
 * A single cycle through the buffer and n other pieces is solved with n targets and has the parity of n.
 * All 11 edges or 7 corners (odd n) therefore forces parity; an even permutation must leave exactly one
 * non-buffer piece solved (10 edge targets, 6 corner targets).
 */
function targetCount(pieceType: PieceType, hasParity: boolean): number {
  return PIECE_SPECS[pieceType].count - (hasParity ? 1 : 2);
}

function generateTargets(
  pieceType: PieceType,
  hasParity: boolean,
  pairs: readonly TargetPair[],
  random: Random,
): Sticker[] {
  const { count, orientations } = PIECE_SPECS[pieceType];
  const length = targetCount(pieceType, hasParity);
  const requiredStickers = pairs.flatMap((pair) => pair.stickers);
  const usedPositions = new Set<number>();

  for (const pair of pairs) {
    for (const sticker of pair.stickers) {
      if (sticker.position === BUFFER_POSITION)
        throw new Error(`Pair ${pair.label} targets the buffer piece`);
      if (usedPositions.has(sticker.position)) {
        throw new Error(
          `Pair ${pair.label} reuses a piece already used by the selected ${pieceType} pairs`,
        );
      }
      usedPositions.add(sticker.position);
    }
  }
  if (requiredStickers.length > length)
    throw new Error(`Too many ${pieceType} pairs for one cycle`);

  const freePositions = shuffle(
    Array.from({ length: count - 1 }, (_, i) => i + 1).filter(
      (position) => !usedPositions.has(position),
    ),
    random,
  ).slice(0, length - requiredStickers.length);
  const fillers = freePositions.map((position) => ({
    position,
    orientation: randomInteger(orientations, random),
  }));

  // Pairs are shuffled as indivisible blocks among the memo-pair slots so each stays on an odd/even boundary.
  const pairSlotCount = Math.floor(length / 2);
  const slots = shuffle(
    Array.from({ length: pairSlotCount }, (_, i) =>
      i < pairs.length ? pairs[i] : undefined,
    ),
    random,
  );
  let fillerIndex = 0;
  const targets = slots.flatMap(
    (pair) =>
      pair?.stickers ?? [fillers[fillerIndex++]!, fillers[fillerIndex++]!],
  );
  if (length % 2 === 1) targets.push(fillers[fillerIndex]!);
  return targets;
}

/**
 * Builds the state solved by shooting the buffer to targets[0], targets[1], ... in order.
 * The piece at cycle position i belongs at position i + 1, and its twist is the difference between the
 * two sticker indices. The last twist closes the cycle, so the orientation sum is always zero.
 */
export function stateFromTargets(
  pieceType: PieceType,
  targets: readonly Sticker[],
): PieceState {
  const { orientations } = PIECE_SPECS[pieceType];
  const state = solvedPieceState(pieceType);
  const cycle: Sticker[] = [
    { position: BUFFER_POSITION, orientation: 0 },
    ...targets,
  ];

  cycle.forEach((current, index) => {
    const next = cycle[(index + 1) % cycle.length]!;
    state.pieces[current.position] = next.position;
    state.orientation[current.position] =
      (next.orientation - current.orientation + orientations) % orientations;
  });
  return state;
}

// TODO: accept the buffer position as a parameter to support floating buffers.
export function generateSingleCycleScramble(
  request: ScrambleRequest,
  random: Random = Math.random,
): SingleCycleScramble {
  const hasParity = request.mode === "full" && request.includeParity;

  const buildTargets = (pieceType: PieceType): Sticker[] => {
    const pairs = request.targetPairs.filter(
      (pair) => pair.pieceType === pieceType,
    );
    const isScrambled = request.mode === "full" || request.mode === pieceType;
    if (!isScrambled) {
      if (pairs.length > 0)
        throw new Error(
          `Selected ${pieceType} pairs are not available in this scramble mode`,
        );
      return [];
    }
    return generateTargets(pieceType, hasParity, pairs, random);
  };

  const edgeTargets = buildTargets("edges");
  const cornerTargets = buildTargets("corners");

  return {
    edgeTargets,
    cornerTargets,
    state: {
      edges:
        edgeTargets.length > 0
          ? stateFromTargets("edges", edgeTargets)
          : solvedPieceState("edges"),
      corners:
        cornerTargets.length > 0
          ? stateFromTargets("corners", cornerTargets)
          : solvedPieceState("corners"),
    },
  };
}
