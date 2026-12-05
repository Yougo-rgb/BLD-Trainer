// Independent geometric cube model used to check the demo algorithms and the domain conventions.
export type Vector = [number, number, number];
export interface Facelet {
  home: string;
  position: Vector;
  normal: Vector;
}

const NORMALS: Record<string, Vector> = {
  R: [1, 0, 0],
  L: [-1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
};
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const faceOf = (n: Vector) =>
  Object.keys(NORMALS).find((f) => dot(NORMALS[f]!, n) === 1)!;

/** Name of the sticker at a location: its own face first, then the other faces of the piece. */
export function locationName(position: Vector, normal: Vector): string {
  const own = faceOf(normal);
  return (
    own +
    Object.keys(NORMALS)
      .filter((f) => f !== own && dot(NORMALS[f]!, position) === 1)
      .join("")
  );
}

export function solvedCube(): Facelet[] {
  const cube: Facelet[] = [];
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1])
        for (const normal of Object.values(NORMALS)) {
          const position: Vector = [x, y, z];
          if (dot(position, normal) === 1)
            cube.push({
              home: locationName(position, normal),
              position,
              normal,
            });
        }
  return cube;
}

// Quarter turn clockwise as seen from the +axis direction.
function turn(v: Vector, axis: Vector): Vector {
  const along = dot(v, axis);
  const cross: Vector = [
    axis[1] * v[2] - axis[2] * v[1],
    axis[2] * v[0] - axis[0] * v[2],
    axis[0] * v[1] - axis[1] * v[0],
  ];
  return [0, 1, 2].map((i) => axis[i]! * along - cross[i]!) as Vector;
}

const MOVES: Record<string, [string, number[]]> = {
  R: ["R", [1]],
  L: ["L", [1]],
  U: ["U", [1]],
  D: ["D", [1]],
  F: ["F", [1]],
  B: ["B", [1]],
  M: ["L", [0]],
  E: ["D", [0]],
  S: ["F", [0]],
  r: ["R", [1, 0]],
  l: ["L", [1, 0]],
  u: ["U", [1, 0]],
  d: ["D", [1, 0]],
  f: ["F", [1, 0]],
  x: ["R", [1, 0, -1]],
  y: ["U", [1, 0, -1]],
  z: ["F", [1, 0, -1]],
};

export function applyMoves(cube: Facelet[], moves: string): Facelet[] {
  let result = cube;
  for (const move of moves.split(/\s+/).filter(Boolean)) {
    const definition = MOVES[move[0]!];
    if (!definition) throw new Error(`Unknown move ${move}`);
    const [face, layers] = definition;
    const axis = NORMALS[face]!;
    const times = move.includes("2") ? 2 : move.endsWith("'") ? 3 : 1;
    for (let i = 0; i < times; i++)
      result = result.map((s) =>
        layers.includes(dot(s.position, axis))
          ? {
              home: s.home,
              position: turn(s.position, axis),
              normal: turn(s.normal, axis),
            }
          : s,
      );
  }
  return result;
}

export function invertMoves(moves: string): string {
  return moves
    .split(/\s+/)
    .filter(Boolean)
    .reverse()
    .map((m) =>
      m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`,
    )
    .join(" ");
}

export function expandCommutator(text: string): string {
  const match = /^\[(.*)\]$/.exec(text.trim());
  if (!match) return text;
  const body = match[1]!;
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === "[") depth++;
    if (c === "]") depth--;
    if (depth === 0 && (c === ":" || c === ",")) {
      const a = expandCommutator(body.slice(0, i)),
        b = expandCommutator(body.slice(i + 1));
      return c === ":"
        ? `${a} ${b} ${invertMoves(a)}`
        : `${a} ${b} ${invertMoves(a)} ${invertMoves(b)}`;
    }
  }
  throw new Error(`Bad commutator ${text}`);
}

/** Maps each displaced sticker's current location to the location where it belongs. */
export function displacements(cube: Facelet[]): Map<string, string> {
  return new Map(
    cube
      .map((s) => [locationName(s.position, s.normal), s.home] as const)
      .filter(([a, b]) => a !== b),
  );
}
