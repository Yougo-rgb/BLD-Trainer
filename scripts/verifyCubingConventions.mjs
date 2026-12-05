// Checks the assumptions this project makes about the installed cubing.js release.
import assert from "node:assert/strict";
import { Alg } from "cubing/alg";
import { cube3x3x3 } from "cubing/puzzles";

const kpuzzle = await cube3x3x3.kpuzzle();
const state = kpuzzle
  .defaultPattern()
  .applyAlg(Alg.fromString("R")).patternData;

// Position order UFR UBR UBL UFL DFR DFL DBL DBR and UF UR UB UL DF DR DB DL FR FL BR BL.
assert.deepEqual(
  [...state.CORNERS.pieces],
  [4, 0, 2, 3, 7, 5, 6, 1],
  "corner position order differs",
);
assert.deepEqual(
  [...state.CORNERS.orientation],
  [2, 1, 0, 0, 1, 0, 0, 2],
  "corner twist convention differs",
);
assert.deepEqual(
  [...state.EDGES.pieces],
  [0, 8, 2, 3, 4, 10, 6, 7, 5, 9, 1, 11],
  "edge position order differs",
);

const front = kpuzzle
  .defaultPattern()
  .applyAlg(Alg.fromString("F")).patternData;
assert.deepEqual(
  [...front.EDGES.pieces],
  [9, 1, 2, 3, 8, 5, 6, 7, 0, 4, 10, 11],
  "edge order differs",
);
assert.deepEqual(
  [...front.EDGES.orientation],
  [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0],
  "edge flip convention differs",
);

console.log("cubing.js conventions match.");
