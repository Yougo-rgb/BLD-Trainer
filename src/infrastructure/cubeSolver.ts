import { Alg } from "cubing/alg";
import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3 } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import type { CubeState } from "../domain/scrambleGenerator.ts";

export interface ScrambleSolver {
  findScrambleForState(state: CubeState): Promise<string>;
}

export const cubingScrambleSolver: ScrambleSolver = {
  async findScrambleForState(state) {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const target = new KPattern(kpuzzle, {
      EDGES: state.edges,
      CORNERS: state.corners,
      CENTERS: solved.patternData["CENTERS"]!,
    });
    const scramble = (
      await experimentalSolve3x3x3IgnoringCenters(target)
    ).invert();

    const reached = solved.applyAlg(
      Alg.fromString(scramble.toString()),
    ).patternData;
    for (const orbit of ["EDGES", "CORNERS"] as const) {
      const expected = orbit === "EDGES" ? state.edges : state.corners;
      const matches =
        String(reached[orbit]!.pieces) === String(expected.pieces) &&
        String(reached[orbit]!.orientation) === String(expected.orientation);
      if (!matches)
        throw new Error("Solver output does not reproduce the requested state");
    }
    return scramble.toString();
  },
};
