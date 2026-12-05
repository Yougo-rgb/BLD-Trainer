import { Alg } from "cubing/alg";
import { puzzles } from "cubing/puzzles";
import type { PuzzleType } from "../domain/models.ts";

/** Returns undefined when valid. Parsing checks syntax; applying to the puzzle rejects unknown moves. */
export async function findAlgorithmError(
  algorithm: string,
  puzzle: PuzzleType,
): Promise<string | undefined> {
  try {
    const parsed = Alg.fromString(algorithm);
    const kpuzzle = await puzzles[puzzle]!.kpuzzle();
    kpuzzle.defaultPattern().applyAlg(parsed);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function invertAlgorithm(algorithm: string): string {
  return Alg.fromString(algorithm).invert().toString();
}
