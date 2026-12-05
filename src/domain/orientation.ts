type Face = "U" | "D" | "R" | "L" | "F" | "B";
type Axis = "x" | "y" | "z";

/** Entry [X] is the face turned by "rotation X rotation'". */
const CONJUGATION: Record<Axis, Record<Face, Face>> = {
  x: { U: "F", F: "D", D: "B", B: "U", R: "R", L: "L" },
  y: { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D" },
  z: { U: "L", L: "D", D: "R", R: "U", F: "F", B: "B" },
};

export const CUBE_ORIENTATIONS: readonly string[] = [
  "",
  "x",
  "x2",
  "x'",
  "z",
  "z'",
].flatMap((tilt) =>
  ["", "y", "y2", "y'"].map((spin) => `${tilt} ${spin}`.trim()),
);

export function invertRotation(rotation: string): string {
  return rotation
    .split(/\s+/)
    .filter(Boolean)
    .reverse()
    .map((move) =>
      move.endsWith("2")
        ? move
        : move.endsWith("'")
          ? move.slice(0, -1)
          : `${move}'`,
    )
    .join(" ");
}

/**
 * Rewrites "rotation scramble rotation'" without rotations, so a state defined in the user's solving
 * orientation can be applied while holding the cube White top, Green front. Face turns only.
 */
export function relabelScrambleForOrientation(
  scramble: string,
  rotation: string,
): string {
  const rotationMoves = rotation.split(/\s+/).filter(Boolean).reverse();
  return scramble
    .split(/\s+/)
    .filter(Boolean)
    .map((move) => {
      let face = move[0] as Face;
      for (const rotationMove of rotationMoves) {
        const map = CONJUGATION[rotationMove[0] as Axis];
        const turns = rotationMove.endsWith("2")
          ? 2
          : rotationMove.endsWith("'")
            ? 3
            : 1;
        for (let i = 0; i < turns; i++) face = map[face];
      }
      return face + move.slice(1);
    })
    .join(" ");
}
